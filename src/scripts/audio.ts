// The site's audio engine. One <audio> element, routed through a low-pass filter and an analyser.
// The analyser looks for kick drums (energy below ~150 Hz). Every hit is written as `--kick` (0..1)
// on every [data-kick] element: the "sidechain" that squeezes the type.
// With the audio off, a silent metronome ticks instead, because the name TAIMA comes from "timer".

type State = { playing: boolean; slug: string | null };
type Listener = (s: State) => void;

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const listeners = new Set<Listener>();
let el: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let filter: BiquadFilterNode | null = null;
let bins: Float32Array<ArrayBuffer> | null = null;
let prev: Float32Array<ArrayBuffer> | null = null;
let state: State = { playing: false, slug: null };
let targets: HTMLElement[] = [];
let env = 0, peak = 6, raf = 0, metroStart = performance.now();

export const DEFAULT_SLUG = 'extendo';
const METRONOME_BPM = 92;

function graph() {
  if (ctx) return;
  el = new Audio();
  el.loop = true;
  el.preload = 'none';
  ctx = new AudioContext();
  const src = ctx.createMediaElementSource(el);
  filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 20000;
  filter.Q.value = 6;
  analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0;
  bins = new Float32Array(analyser.frequencyBinCount);
  prev = new Float32Array(analyser.frequencyBinCount);
  // analyse before the filter so the kick still drives the type when the filter is closed
  src.connect(analyser);
  src.connect(filter).connect(ctx.destination);
  el.addEventListener('ended', () => set({ playing: false }));
  el.addEventListener('pause', () => set({ playing: false }));
  el.addEventListener('playing', () => set({ playing: true }));
}

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  document.documentElement.classList.toggle('audio-on', state.playing);
  listeners.forEach((l) => l(state));
}

function frame(now: number) {
  let level = 0;
  if (state.playing && analyser && bins && ctx) {
    // spectral flux of the low end: how many dB the bins below ~250 Hz jumped since the last frame.
    // Mastered trap keeps the 808 loud all the time, so absolute energy is useless; the attack is not.
    analyser.getFloatFrequencyData(bins);
    const hz = ctx.sampleRate / analyser.fftSize;
    const top = Math.max(3, Math.round(250 / hz));
    let flux = 0;
    for (let i = 1; i <= top; i++) {
      const d = bins[i] - prev![i];
      if (d > 0 && Number.isFinite(d)) flux += d;
      prev![i] = bins[i];
    }
    flux /= top;
    if (flux > 0) {
      peak = Math.max(peak * 0.995, flux, 6);
      const r = flux / peak;
      level = r < 0.3 ? 0 : Math.min(1, (r - 0.3) / 0.6);
    } else {
      level = 0; // same analysis window as the previous frame
    }
  } else if (!reduce) {
    const beat = 60000 / METRONOME_BPM;
    const phase = ((now - metroStart) % beat) / beat;
    level = Math.pow(1 - phase, 6) * 0.55;
  }
  env = level > env ? level : env * 0.86;
  const v = env.toFixed(3);
  for (const t of targets) t.style.setProperty('--kick', v);
  raf = requestAnimationFrame(frame);
}

export function bindKickTargets() {
  targets = Array.from(document.querySelectorAll<HTMLElement>('[data-kick]'));
}

export function start() {
  bindKickTargets();
  cancelAnimationFrame(raf);
  if (reduce) return;
  raf = requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelAnimationFrame(raf);
  else start();
});

export async function play(slug: string = state.slug ?? DEFAULT_SLUG) {
  graph();
  if (!el || !ctx) return;
  if (state.slug !== slug) {
    el.src = `/audio/${slug}.mp3`;
    peak = 6;
  }
  set({ slug });
  if (ctx.state === 'suspended') await ctx.resume();
  try {
    await el.play();
  } catch {
    set({ playing: false });
  }
}

export function pause() {
  el?.pause();
}

export function toggle(slug?: string) {
  if (state.playing && (!slug || slug === state.slug)) pause();
  else play(slug);
}

/** 0 = muffled (180 Hz), 1 = fully open. Exponential, like a real cutoff knob. */
export function setCutoff(t: number) {
  if (!filter || !ctx) return;
  const f = 180 * Math.pow(20000 / 180, Math.min(1, Math.max(0, t)));
  filter.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
}

export function onChange(l: Listener) {
  listeners.add(l);
  l(state);
  return () => listeners.delete(l);
}

export const getState = () => state;

/** Playback position of the current beat, 0..1. */
export const progress = () => (el && el.duration ? el.currentTime / el.duration : 0);
