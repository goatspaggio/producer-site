// Turns the raw material in _materiali/ (git-ignored) into web assets:
//  - beats: picks the loudest 30 s window of each WAV, encodes a short MP3 preview
//    with ffmpeg and writes waveform peaks to src/data/peaks.json
//  - photos: crops/blurs third-party content out of the studio shots into src/assets/studio/
// Run: npm run assets   (needs ffmpeg on PATH, or FFMPEG=path/to/ffmpeg.exe)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const SRC_BEATS = join(ROOT, '_materiali/beat');
const SRC_PHOTOS = join(ROOT, '_materiali/foto');
const OUT_AUDIO = join(ROOT, 'public/audio');
const OUT_PHOTOS = join(ROOT, 'src/assets/studio');
const OUT_DATA = join(ROOT, 'src/data');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';

const PREVIEW_SECONDS = 30;
const PEAK_BARS = 160;
// Beats published whole instead of as a 30 s preview. MOMONEY opens the site and plays in full.
const FULL = new Set(['momoney']);

// file name in _materiali/beat -> slug used by the site (see src/data/beats.ts)
const BEAT_SLUGS = {
  'extendo.wav': 'extendo',
  'jumpin.wav': 'jumpin',
  'momoney.wav': 'momoney',
  'non sai.wav': 'non-sai',
  'rock 174 Em.wav': 'rock',
};

function readWav(file) {
  const b = readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${file}: not a WAV`);
  let o = 12, fmt, dataStart, dataLen;
  while (o < b.length - 8) {
    const id = b.toString('ascii', o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { channels: b.readUInt16LE(o + 10), rate: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') { dataStart = o + 8; dataLen = Math.min(size, b.length - dataStart); break; }
    o += 8 + size + (size % 2);
  }
  if (!fmt || fmt.bits !== 16) throw new Error(`${file}: expected 16-bit PCM`);
  const frames = dataLen / (fmt.channels * 2);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < fmt.channels; c++) s += b.readInt16LE(dataStart + (i * fmt.channels + c) * 2);
    mono[i] = s / fmt.channels / 32768;
  }
  return { rate: fmt.rate, mono, duration: frames / fmt.rate };
}

function loudestWindow({ rate, mono, duration }) {
  const hop = Math.floor(rate / 2); // 0.5 s blocks
  const blocks = [];
  for (let i = 0; i + hop <= mono.length; i += hop) {
    let sum = 0;
    for (let j = i; j < i + hop; j++) sum += mono[j] * mono[j];
    blocks.push(sum / hop);
  }
  const span = PREVIEW_SECONDS * 2;
  if (blocks.length <= span) return 0;
  let best = 0, bestVal = -1, acc = 0;
  for (let k = 0; k < blocks.length; k++) {
    acc += blocks[k];
    if (k >= span) acc -= blocks[k - span];
    if (k >= span - 1 && acc > bestVal) { bestVal = acc; best = k - span + 1; }
  }
  return Math.min(best / 2, Math.max(0, duration - PREVIEW_SECONDS));
}

function peaks({ rate, mono }, start, seconds = PREVIEW_SECONDS) {
  const from = Math.floor(start * rate), len = Math.floor(seconds * rate);
  const step = Math.floor(len / PEAK_BARS), out = [];
  for (let k = 0; k < PEAK_BARS; k++) {
    // RMS, not peak: mastered beats hit 0 dBFS everywhere, peaks would draw a flat bar
    let sum = 0, n = 0;
    for (let j = from + k * step; j < from + (k + 1) * step && j < mono.length; j++) { sum += mono[j] * mono[j]; n++; }
    out.push(Math.sqrt(sum / (n || 1)));
  }
  const max = Math.max(...out), min = Math.min(...out), range = max - min || 1;
  return out.map((v) => Math.round((0.12 + 0.88 * ((v - min) / range)) * 100) / 100);
}

async function beats() {
  mkdirSync(OUT_AUDIO, { recursive: true });
  const data = {};
  for (const [file, slug] of Object.entries(BEAT_SLUGS)) {
    const path = join(SRC_BEATS, file);
    if (!existsSync(path)) { console.warn(`skip ${file}: missing`); continue; }
    const wav = readWav(path);
    const full = FULL.has(slug);
    const start = full ? 0 : loudestWindow(wav);
    const seconds = full ? wav.duration : PREVIEW_SECONDS;
    execFileSync(FFMPEG, [
      '-y', '-loglevel', 'error', '-ss', start.toFixed(2), '-t', seconds.toFixed(2), '-i', path,
      '-af', full ? 'afade=t=in:d=0.02' : `afade=t=in:d=0.08,afade=t=out:st=${PREVIEW_SECONDS - 2}:d=2`,
      '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-map_metadata', '-1',
      join(OUT_AUDIO, `${slug}.mp3`),
    ]);
    data[slug] = { peaks: peaks(wav, start, seconds), duration: Math.round(seconds), full };
    console.log(`beat ${slug}: ${full ? 'full track' : `preview from ${start.toFixed(1)} s`} of ${wav.duration.toFixed(0)} s`);
  }
  mkdirSync(OUT_DATA, { recursive: true });
  writeFileSync(join(OUT_DATA, 'peaks.json'), JSON.stringify(data));
  audioVersions();
}

// A short content hash per MP3, used in the URL (/audio/momoney.mp3?v=…): a re-encoded beat reaches
// every visitor at once instead of waiting for the cached copy to expire.
function audioVersions() {
  const versions = {};
  for (const slug of Object.values(BEAT_SLUGS)) {
    const file = join(OUT_AUDIO, `${slug}.mp3`);
    if (existsSync(file)) versions[slug] = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10);
  }
  writeFileSync(join(OUT_DATA, 'audio.json'), JSON.stringify(versions));
  console.log('audio versions written');
}

// Crops are in original pixel coordinates (2268x4032 iPhone shots).
const PHOTOS = [
  // monitor + monitor speaker; the laptop with the car-brand wallpaper is cropped out on the left
  { file: 'IMG_0756.jpeg', out: 'daw.jpg', crop: { left: 563, top: 751, width: 1705, height: 1440 } },
  // audio interface, headphones, cables; screens (other artists' covers, a third-party tag) cropped out on top
  { file: 'IMG_2028.jpeg', out: 'desk.jpg', crop: { left: 0, top: 1680, width: 2268, height: 2352 } },
  // the whole room; laptop wallpaper blurred, logo cushion at the bottom cropped out
  { file: 'IMG_3105.jpeg', out: 'room.jpg', crop: { left: 0, top: 0, width: 2268, height: 3052 }, blur: { left: 640, top: 1790, width: 400, height: 250 } },
];

async function photos() {
  mkdirSync(OUT_PHOTOS, { recursive: true });
  for (const p of PHOTOS) {
    const src = join(SRC_PHOTOS, p.file);
    if (!existsSync(src)) { console.warn(`skip ${p.file}: missing`); continue; }
    let img = sharp(src).rotate();
    if (p.blur) {
      const patch = await sharp(src).rotate().extract(p.blur).blur(28).modulate({ brightness: 0.3 }).toBuffer();
      img = sharp(await img.composite([{ input: patch, left: p.blur.left, top: p.blur.top }]).toBuffer());
    }
    await img.extract(p.crop).jpeg({ quality: 90, mozjpeg: true }).toFile(join(OUT_PHOTOS, p.out));
    console.log(`photo ${p.out}`);
  }
  await wallpaper();
}

// The desktop wallpaper: the room, darkened and softened once here, so the page needs no CSS filter
// and the 3D laptop screen can draw exactly the same pixels.
async function wallpaper() {
  const room = join(OUT_PHOTOS, 'room.jpg');
  if (!existsSync(room)) return;
  await sharp(room).resize({ width: 1800 }).blur(3).modulate({ brightness: 0.4, saturation: 0.38 }).linear(0.92, 2)
    .jpeg({ quality: 86, mozjpeg: true }).toFile(join(OUT_PHOTOS, 'wall.jpg'));
  console.log('photo wall.jpg');
}

const which = process.argv[2];
if (!which || which === 'beats') await beats();
if (!which || which === 'photos') await photos();
if (which === 'wallpaper') await wallpaper();
if (which === 'versions') audioVersions();
