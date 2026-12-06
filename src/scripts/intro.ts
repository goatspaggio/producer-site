// The home page opening. Scrolling (wheel, trackpad, a finger) opens the laptop a frame at a time,
// and scrolling back closes it; a click or a tap opens it all the way. MOMONEY starts with it, quiet
// and muffled, getting brighter as the lid lifts. At the end the camera is square to the screen, the
// screen covers the view and shows a painting of the desktop underneath: the page simply takes over.
// Browsers start audio only from a click, a tap or a key: a wheel alone cannot, so then the music
// starts at the visitor's first click (see audio.ts).
import * as audio from './audio';
import type { Scene } from './laptop';

const intro = document.querySelector<HTMLElement>('[data-intro]');
const os = document.querySelector<HTMLElement>('[data-os]');
const link = document.querySelector<HTMLAnchorElement>('[data-intro-open]');
const canvas = document.querySelector<HTMLCanvasElement>('[data-intro-gl]');

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Seconds a click takes to open the laptop from shut. */
const AUTO_TIME = 3.2;

function webgl() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

const inOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function runIntro() {
  if (!intro || !os) return;
  os.inert = true;
  intro.classList.add('is-ready');
  if (new URLSearchParams(location.search).has('poster')) intro.classList.add('is-poster');

  let scene: Scene | null = null;
  let target = 0, current = 0;
  let auto: { from: number; t: number; dur: number } | null = null;
  let raf = 0, last = 0, done = false, handing = false, music = false;

  // The poster (a still of this same scene) shows first. The live scene loads on the visitor's first
  // move, touch, key or wheel: nobody pays for WebGL before showing any intent, and the first paint
  // never waits for it.
  const firstSign = () => new Promise<void>((r) => {
    const events = ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel'] as const;
    const go = () => { events.forEach((e) => removeEventListener(e, go)); r(); };
    events.forEach((e) => addEventListener(e, go, { once: true, passive: true }));
  });
  let has3d = !reduce && !!canvas && webgl();
  if (has3d) {
    firstSign().then(() => import('./laptop'))
      .then(({ createScene }) => createScene(canvas!, os))
      .then((s) => { scene = s; s.seek(current); intro.classList.add('has-scene'); run(); })
      .catch(() => { has3d = false; if (target > 0.1 || auto) handOff(); });
  }

  function startMusic() {
    if (music) return;
    music = true;
    audio.setIntro(current);
    audio.play('momoney', { fadeIn: 2.5 });
  }

  function tick(now: number) {
    raf = 0;
    if (!scene) return; // the scene is still loading: hold, its arrival restarts the loop
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (auto) {
      auto.t = Math.min(1, auto.t + dt / auto.dur);
      target = current = auto.from + (1 - auto.from) * inOutCubic(auto.t);
    } else {
      // follow the scroll with a little weight, so it glides instead of stepping
      current += (target - current) * (1 - Math.exp(-dt * 5));
      if (Math.abs(target - current) < 0.0004) current = target;
    }
    scene.seek(current);
    audio.setIntro(current);
    intro!.classList.toggle('is-moving', current > 0.005);
    if (current >= 0.9995 && target === 1) { current = 1; scene.seek(1); handOff(); return; }
    if (auto || current !== target) raf = requestAnimationFrame(tick);
  }
  const run = () => { if (!raf && !done) { last = 0; raf = requestAnimationFrame(tick); } };

  function nudge(delta: number) {
    if (done || handing || auto) return;
    target = Math.min(1, Math.max(0, target + delta));
    if (!has3d) { if (target > 0.1) openAll(); return; } // no 3D: no frames to scrub through
    run();
  }

  function openAll(e?: Event) {
    e?.preventDefault();
    if (done || handing) return;
    startMusic(); // inside the gesture: the browser allows it
    if (!has3d) { handOff(); return; }
    if (auto) { auto.dur = Math.min(auto.dur, 0.6 / (1 - auto.from + 0.001)); return; } // a second click hurries it
    auto = { from: current, t: 0, dur: Math.max(0.6, AUTO_TIME * (1 - current)) };
    target = 1;
    run();
  }

  // the last frame matches the desktop underneath: fade the scene off it, and the page is there
  async function handOff() {
    if (handing) return;
    handing = true;
    const s = scene;
    await intro!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: s ? 260 : 420, easing: 'ease-out', fill: 'forwards' }).finished;
    finish();
  }

  function finish() {
    done = true;
    cancelAnimationFrame(raf);
    removeEventListener('wheel', onWheel);
    removeEventListener('keydown', onKey);
    scene?.dispose();
    intro!.remove();
    os!.inert = false;
    os!.classList.remove('is-pre');
    audio.setIntro(1);
    document.documentElement.classList.add('is-booted');
    os!.querySelector<HTMLElement>('.icons a')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  }

  // ------------------------------------------------------------------ input
  // wheel and trackpad: about two screens of scrolling open it all the way
  const onWheel = (e: WheelEvent) => {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    nudge((e.deltaY * unit) / (innerHeight * 2.2));
    startMusic(); // refused without a click: it then waits for one
  };
  addEventListener('wheel', onWheel, { passive: true });

  // a finger: drag up to open, down to close; a tap opens it all the way
  let touchY = 0, moved = 0;
  intro.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; moved = 0; }, { passive: true });
  intro.addEventListener('touchmove', (e) => {
    const y = e.touches[0].clientY;
    moved += Math.abs(touchY - y);
    nudge((touchY - y) / (innerHeight * 1.3));
    touchY = y;
  }, { passive: true });
  intro.addEventListener('touchend', () => { if (moved > 8) startMusic(); }, { passive: true });

  // a click or a tap on the scene, or the link (keyboard, no JavaScript): all the way
  canvas?.addEventListener('click', openAll);
  intro.querySelector('.intro__poster')?.addEventListener('click', openAll);
  link?.addEventListener('click', openAll);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') { startMusic(); nudge(0.12); }
    else if (e.key === 'ArrowUp' || e.key === 'PageUp') nudge(-0.12);
    else if (e.key === 'Escape') openAll(e);
  };
  addEventListener('keydown', onKey);
}
