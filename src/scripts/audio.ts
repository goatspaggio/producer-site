// The site's audio engine. One <audio> element → low-pass filter → presence → volume → speakers.
// The filter is the point: away from the Beat window the music sits muffled in the background, like a
// session heard through the studio door. Bringing the Beat window to the front opens it up, smoothly.

import versions from '../data/audio.json';

type State = { playing: boolean; slug: string; volume: number };
type Listener = (s: State) => void;

export const DEFAULT_SLUG = 'momoney';
const VOL_KEY = 'taima:vol'; // renamed when the default changed, so everyone starts from it again
/** First visit: quiet, so the beat never ambushes anyone. */
const DEFAULT_VOLUME = 0.045;
/** Cut-off frequencies, in Hz. */
const CLOSED = 300; // the laptop lid shut
const MUFFLED = 800; // the desktop: through the door
const OPEN = 20000; // the Beat window: full range
/** Seconds the filter takes to open or close. */
const TONE_TIME = 1.4;

const listeners = new Set<Listener>();
let el: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;
let filter: BiquadFilterNode | null = null;
let presence: GainNode | null = null;
let gain: GainNode | null = null;
let open = false;
let intro = 1; // 0..1 while the laptop opens on the home page
let retry: (() => void) | null = null;

const src = (slug: string) => {
  const v = (versions as Record<string, string>)[slug];
  return `/audio/${slug}.mp3${v ? `?v=${v}` : ''}`;
};

function storedVolume() {
  try {
    const raw = localStorage.getItem(VOL_KEY);
    const v = Number(raw);
    return raw !== null && v >= 0 && v <= 1 ? v : DEFAULT_VOLUME;
  } catch { return DEFAULT_VOLUME; }
}

let state: State = { playing: false, slug: DEFAULT_SLUG, volume: storedVolume() };

const level = () => 0.3 + 0.7 * intro;
const cutoff = () => (intro < 1 ? CLOSED * (MUFFLED / CLOSED) ** intro : open ? OPEN : MUFFLED);

function graph() {
  if (ctx) return;
  el = new Audio();
  el.loop = true;
  el.preload = 'auto';
  ctx = new AudioContext();
  const src = ctx.createMediaElementSource(el);
  filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.6; // no resonant bump at the cut-off
  filter.frequency.value = cutoff();
  presence = ctx.createGain();
  presence.gain.value = level();
  gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(filter).connect(presence).connect(gain).connect(ctx.destination);
  el.addEventListener('pause', () => set({ playing: false }));
  el.addEventListener('playing', () => set({ playing: true }));
}

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  document.documentElement.classList.toggle('audio-on', state.playing);
  listeners.forEach((l) => l(state));
}

/** Browsers refuse audio until the visitor clicks, taps or presses a key. If a play was refused,
 *  the next such gesture anywhere starts it (unless that gesture is on a play button itself). */
function armRetry(slug: string, fadeIn: number) {
  disarm();
  const events = ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const;
  const go = (e: Event) => {
    if ((e.target as Element | null)?.closest?.('[data-play], [data-track-play], [data-seek]')) return;
    disarm();
    play(slug, { fadeIn });
  };
  events.forEach((t) => addEventListener(t, go, { capture: true, passive: true }));
  retry = () => events.forEach((t) => removeEventListener(t, go, { capture: true }));
}
function disarm() { retry?.(); retry = null; }

/** Starts a beat. Safe to call without a gesture: if the browser refuses, it starts on the next one. */
export function play(slug: string = state.slug, { fadeIn = 0.25 } = {}) {
  graph();
  if (!el || !ctx || !gain) return Promise.resolve();
  disarm();
  if (!el.src || state.slug !== slug) el.src = src(slug);
  set({ slug });
  ctx.resume().catch(() => {}); // not awaited: without a gesture it never settles
  const t = ctx.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(state.volume, t + fadeIn);
  return el.play().catch((err: DOMException) => {
    set({ playing: false });
    if (err?.name === 'NotAllowedError') armRetry(slug, fadeIn);
  });
}

export function pause() {
  disarm();
  el?.pause();
}

export function toggle(slug?: string) {
  if (state.playing && (!slug || slug === state.slug)) pause();
  else play(slug);
}

export function setVolume(v: number) {
  const volume = Math.min(1, Math.max(0, v));
  if (gain && ctx) gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.03);
  try { localStorage.setItem(VOL_KEY, String(volume)); } catch { /* private mode */ }
  set({ volume });
}

/** Full range (the Beat window is in front) or muffled (everywhere else). Glides, never jumps. */
export function setTone(full: boolean) {
  if (full === open) return;
  open = full;
  if (!filter || !ctx || intro < 1) return;
  const f = filter.frequency, t = ctx.currentTime;
  f.cancelScheduledValues(t);
  f.setValueAtTime(Math.max(20, f.value), t);
  f.exponentialRampToValueAtTime(cutoff(), t + TONE_TIME);
}

/** The home opening: as the lid lifts (0..1) the sound gets louder and brighter. */
export function setIntro(p: number) {
  intro = Math.min(1, Math.max(0, p));
  if (!filter || !ctx || !presence) return;
  const t = ctx.currentTime;
  filter.frequency.setTargetAtTime(cutoff(), t, 0.06);
  presence.gain.setTargetAtTime(level(), t, 0.06);
}

export function onChange(l: Listener) {
  listeners.add(l);
  l(state);
  return () => listeners.delete(l);
}

export const getState = () => state;

/** Playback position of the current beat, 0..1. */
export const progress = () => (el && el.duration ? el.currentTime / el.duration : 0);

/** Seek within the current beat, 0..1. */
export function seek(t: number) {
  if (el && el.duration) el.currentTime = Math.min(0.999, Math.max(0, t)) * el.duration;
}
