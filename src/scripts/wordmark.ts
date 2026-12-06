// The name on the desktop answers the pointer. Each letter is a critically damped spring (no
// overshoot, slow response: it breathes, it never jumps) whose target is how close the pointer is:
// the nearest letters swell from hairline to medium weight and light up in LED blue, their
// neighbours a little, and as the pointer leaves they settle back. Springs re-target from where
// they are, so a pointer sweeping back and forth never restarts anything.
// Only on fine pointers that hover, and only once the desktop is the page (never under the intro,
// whose screen is a painting of the resting name). Reduced motion: the light, without the swell.

const RESPONSE = 0.7; // seconds, Apple's "response"
const W = (2 * Math.PI) / RESPONSE;
const LIGHT = 200, HEAVY = 520; // font-weight at rest and fully lit

export function initWordmark() {
  const mark = document.querySelector<HTMLElement>('[data-wordmark]');
  if (!mark || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const letters = Array.from(mark.querySelectorAll<HTMLElement>('span[data-paint]'));
  const x = letters.map(() => 0), v = letters.map(() => 0), goal = letters.map(() => 0);
  let centres: { cx: number; cy: number }[] = [];
  let reach = 1, raf = 0, last = 0;

  // measured at rest: the swell moves the letters a little, the field should not move with them
  const measure = () => {
    centres = letters.map((l) => {
      const r = l.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    reach = parseFloat(getComputedStyle(mark).fontSize) * 1.25;
  };

  const live = () => !document.querySelector('[data-intro]');

  function aim(px: number, py: number) {
    if (!centres.length) measure();
    letters.forEach((_, i) => {
      const dx = (px - centres[i].cx) / reach, dy = (py - centres[i].cy) / (reach * 0.9);
      const d2 = dx * dx + dy * dy;
      goal[i] = Math.exp(-d2 * 1.6); // a soft round field, strongest over the letter
    });
    run();
  }

  function frame(now: number) {
    raf = 0;
    const dt = Math.min(0.033, (now - (last || now)) / 1000 || 0.016);
    last = now;
    let moving = false;
    letters.forEach((l, i) => {
      // critically damped spring: x'' = w²(goal - x) - 2w x'
      v[i] += (W * W * (goal[i] - x[i]) - 2 * W * v[i]) * dt;
      x[i] += v[i] * dt;
      if (Math.abs(goal[i] - x[i]) < 0.001 && Math.abs(v[i]) < 0.001) { x[i] = goal[i]; v[i] = 0; } else moving = true;
      const g = Math.max(0, Math.min(1, x[i]));
      l.style.setProperty('--glow', g.toFixed(3));
      if (!reduce) l.style.fontWeight = String(Math.round(LIGHT + (HEAVY - LIGHT) * g));
    });
    if (moving) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const run = () => { if (!raf) raf = requestAnimationFrame(frame); };

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !live()) return;
    aim(e.clientX, e.clientY);
  }, { passive: true });
  // the pointer left the window: everything settles back
  document.documentElement.addEventListener('pointerleave', () => { goal.fill(0); run(); });
  addEventListener('blur', () => { goal.fill(0); run(); });
  addEventListener('resize', () => { centres = []; }, { passive: true });
  document.fonts?.ready.then(() => { centres = []; });
}
