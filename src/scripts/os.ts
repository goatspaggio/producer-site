// TAIMA OS: the desktop's window manager.
// Every window is a real page (/beat, /chi-sono, /commissiona, ...): with JavaScript off, links simply
// navigate. With it on, a link to a window fetches that page, lifts its [data-win] element into the
// desktop and updates the address bar, so the music never stops between "pages".
import * as audio from './audio';

const os = document.querySelector<HTMLElement>('[data-os]')!;
const wins = document.querySelector<HTMLElement>('[data-wins]')!;
const tasks = document.querySelector<HTMLElement>('[data-tasks]');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;
/** A critically damped spring (no overshoot) as a CSS linear() easing, and how long it takes to settle.
 *  `response` is Apple's: roughly the seconds the spring takes to get there. */
function spring(response: number) {
  const w = (2 * Math.PI) / response;
  const settle = 6.6 / w; // 99.9% of the way
  const pts = Array.from({ length: 33 }, (_, i) => {
    const t = (i / 32) * settle;
    return (1 - (1 + w * t) * Math.exp(-w * t)).toFixed(4);
  });
  pts[32] = '1';
  return { easing: `linear(${pts.join(', ')})`, duration: Math.round(settle * 1000) };
}
const OPEN = spring(0.42);
const SHUT = spring(0.3);

const ROUTES = new Set(['/beat', '/chi-sono', '/commissiona', '/privacy', '/termini']);
const cache = new Map<string, Promise<string>>();
let z = 10;
let homeTitle = document.title;

const winOf = (key: string) => wins.querySelector<HTMLElement>(`[data-win="${key}"]`);
const keyOf = (path: string) => path.replace(/^\//, '');
const allWins = () => Array.from(wins.querySelectorAll<HTMLElement>('[data-win]'));

function fetchPage(path: string) {
  if (!cache.has(path)) {
    cache.set(path, fetch(path, { headers: { accept: 'text/html' }, credentials: 'same-origin' }).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.text();
    }));
    cache.get(path)!.catch(() => cache.delete(path));
  }
  return cache.get(path)!;
}

/* ------------------------------------------------------------------ stacking and the taskbar */
function front(win: HTMLElement) {
  win.style.zIndex = String(++z);
  allWins().forEach((w) => w.classList.toggle('is-front', w === win));
  renderTasks();
}

function topWin() {
  return allWins().sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))[0] ?? null;
}

function renderTasks() {
  const top = topWin();
  // the music opens up only while the Beat window is in front
  audio.setTone(top?.dataset.win === 'beat');
  if (!tasks) return;
  tasks.replaceChildren(...allWins().map((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'task';
    b.textContent = w.dataset.title ?? '';
    b.setAttribute('aria-pressed', String(w === top));
    b.addEventListener('click', () => { front(w); setUrl(w.dataset.href!); w.querySelector<HTMLElement>('[data-win-title]')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions); });
    return b;
  }));
  document.querySelectorAll<HTMLAnchorElement>('.icons a').forEach((a) => {
    a.classList.toggle('is-open', !!winOf(keyOf(new URL(a.href).pathname)));
  });
}

function setUrl(href: string, title?: string) {
  const url = new URL(href, location.origin);
  if (url.pathname !== '/' && !ROUTES.has(url.pathname)) return; // 404, grazie: not addressable windows
  if (url.pathname + url.search !== location.pathname + location.search) history.pushState({ win: url.pathname }, '', url);
  const win = winOf(keyOf(url.pathname));
  document.title = title ?? win?.dataset.pageTitle ?? homeTitle;
}

/* ------------------------------------------------------------------ open / close */
async function open(href: string, from?: Element | null, push = true) {
  const url = new URL(href, location.origin);
  const key = keyOf(url.pathname);
  let win = winOf(key);
  if (win) {
    front(win);
    if (key === 'commissiona') prefillRef(win, url);
    if (push) setUrl(url.href);
    win.querySelector<HTMLElement>('[data-win-title]')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    return;
  }
  document.documentElement.classList.add('is-loading');
  let html: string;
  try {
    html = await fetchPage(url.pathname);
  } catch {
    location.assign(url.href); // fall back to a normal page load
    return;
  } finally {
    document.documentElement.classList.remove('is-loading');
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const fresh = doc.querySelector<HTMLElement>('[data-win]');
  if (!fresh) { location.assign(url.href); return; }
  fresh.dataset.pageTitle = doc.title;
  win = document.importNode(fresh, true);
  // cascade: each new window sits a step down and right of the ones already open
  const step = allWins().length * 28;
  if (step && fine) win.style.translate = `${step}px ${step}px`;
  wins.append(win);
  setup(win);
  front(win);
  if (push) setUrl(url.href, doc.title);
  animateOpen(win, from);
  win.querySelector<HTMLElement>('[data-win-title]')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
}

function prefillRef(win: HTMLElement, url: URL) {
  const ref = url.searchParams.get('ref');
  const radio = ref ? win.querySelector<HTMLInputElement>(`input[name="beatRef"][value="${CSS.escape(ref)}"]`) : null;
  if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
}

function originRect(from?: Element | null) {
  return (from as HTMLElement | null)?.getBoundingClientRect() ?? null;
}

function animateOpen(win: HTMLElement, from?: Element | null) {
  if (reduce) return;
  const r = originRect(from);
  const w = win.getBoundingClientRect();
  const dx = r ? r.left + r.width / 2 - (w.left + w.width / 2) : 0;
  const dy = r ? r.top + r.height / 2 - (w.top + w.height / 2) : 24;
  win.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${r ? 0.18 : 0.96})`, opacity: 0 },
    { opacity: 1, offset: 0.2 },
    { transform: 'none', opacity: 1 },
  ], OPEN);
}

async function close(win: HTMLElement, push = true) {
  const key = win.dataset.win!;
  const icon = document.querySelector(`.icons a[href="/${key}"]`);
  if (!reduce) {
    const r = originRect(icon);
    const w = win.getBoundingClientRect();
    const dx = r ? r.left + r.width / 2 - (w.left + w.width / 2) : 0;
    const dy = r ? r.top + r.height / 2 - (w.top + w.height / 2) : 16;
    await win.animate([
      { transform: 'none', opacity: 1 },
      { opacity: 1, offset: 0.6 },
      { transform: `translate(${dx}px, ${dy}px) scale(${r ? 0.18 : 0.97})`, opacity: 0 },
    ], { ...SHUT, fill: 'forwards' }).finished;
  }
  win.remove();
  const next = topWin();
  if (next) front(next); else renderTasks();
  if (push) setUrl(next?.dataset.href ?? '/');
  (next?.querySelector<HTMLElement>('[data-win-title]') ?? icon as HTMLElement | null)?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
}

/* ------------------------------------------------------------------ per-window wiring */
function setup(win: HTMLElement) {
  win.addEventListener('pointerdown', () => { if (!win.classList.contains('is-front')) { front(win); setUrl(win.dataset.href!); } });
  if (fine) drag(win);
  syncTracks();
  if (win.dataset.win === 'commissiona') import('./brief').then((m) => m.initBrief(win));
}

function drag(win: HTMLElement) {
  const bar = win.querySelector<HTMLElement>('[data-win-bar]');
  if (!bar) return;
  let sx = 0, sy = 0, ox = 0, oy = 0, id = -1;
  bar.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('a, button') || e.button !== 0) return;
    id = e.pointerId;
    bar.setPointerCapture(id);
    sx = e.clientX; sy = e.clientY;
    const t = getComputedStyle(win).translate.split(' ');
    ox = parseFloat(t[0]) || 0; oy = parseFloat(t[1]) || 0;
    win.classList.add('is-dragging');
  });
  bar.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const r = win.getBoundingClientRect();
    let x = ox + e.clientX - sx, y = oy + e.clientY - sy;
    // keep the title bar reachable
    const minY = oy - (r.top - 0), maxY = oy + (innerHeight - 120 - r.top);
    y = Math.min(maxY, Math.max(minY, y));
    x = Math.min(ox + innerWidth - 80 - r.left, Math.max(ox - r.right + 80, x));
    win.style.translate = `${x}px ${y}px`;
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    win.classList.remove('is-dragging');
  };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
}

/* ------------------------------------------------------------------ links, keys, history */
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
  if (!a || a.target || a.origin !== location.origin) return;
  const closeWin = a.closest<HTMLElement>('[data-win]');
  if (a.hasAttribute('data-win-close') && closeWin) {
    e.preventDefault();
    close(closeWin);
    return;
  }
  if (!ROUTES.has(a.pathname)) return;
  e.preventDefault();
  document.querySelector<HTMLElement>('#start')?.hidePopover?.();
  open(a.href, a.closest('.icons a') ?? a);
});

// warm the cache on intent, so the window opens without a wait
document.addEventListener('pointerover', (e) => {
  const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
  if (a && a.origin === location.origin && ROUTES.has(a.pathname)) fetchPage(a.pathname).catch(() => {});
});

addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('[data-intro]')) return;
  const target = e.target as Element;
  const win = target.closest<HTMLElement>('[data-win]') ?? topWin();
  if (win && !target.closest('input, textarea, select')) close(win);
});

addEventListener('popstate', () => {
  const path = location.pathname;
  if (ROUTES.has(path)) open(location.href, null, false);
  else allWins().forEach((w) => close(w, false));
  document.title = winOf(keyOf(path))?.dataset.pageTitle ?? homeTitle;
});

/* ------------------------------------------------------------------ taskbar: player, volume, clock */
// every beat row on screen shows the player's state, also rows in a window opened mid-song
function syncTracks() {
  const s = audio.getState();
  document.querySelectorAll<HTMLElement>('[data-track]').forEach((row) => {
    const on = s.playing && row.dataset.track === s.slug;
    row.classList.toggle('is-playing', on);
    const b = row.querySelector<HTMLButtonElement>('[data-track-play]');
    b?.setAttribute('aria-pressed', String(on));
    b?.setAttribute('aria-label', `${on ? 'Pausa' : 'Ascolta'} ${row.dataset.trackTitle ?? ''}`);
  });
}

function taskbar() {
  const playBtn = document.querySelector<HTMLButtonElement>('[data-play]');
  const now = document.querySelector<HTMLElement>('[data-now]');
  const vol = document.querySelector<HTMLInputElement>('[data-volume]');
  const mute = document.querySelector<HTMLButtonElement>('[data-mute]');
  const bar = document.querySelector<HTMLElement>('[data-progress]');
  let titles: Record<string, string> = {};
  try { titles = JSON.parse(document.querySelector<HTMLElement>('[data-titles]')?.dataset.titles ?? '{}'); } catch { /* keep slugs */ }
  // the slider is perceptual: gain = position². A linear one would crowd every usable level into its first few millimetres.
  const toGain = (v: number) => (v / 100) ** 2;
  const toPos = (g: number) => Math.sqrt(g) * 100;
  let lastVol = audio.getState().volume || 0.045;

  playBtn?.addEventListener('click', () => audio.toggle());
  vol?.addEventListener('input', () => { vol.style.setProperty('--v', `${vol.value}%`); audio.setVolume(toGain(Number(vol.value))); if (Number(vol.value) > 0) lastVol = toGain(Number(vol.value)); });
  mute?.addEventListener('click', () => {
    const v = audio.getState().volume;
    if (v > 0) { lastVol = v; audio.setVolume(0); } else audio.setVolume(lastVol || 0.045);
  });
  audio.onChange((s) => {
    playBtn?.setAttribute('aria-pressed', String(s.playing));
    playBtn?.setAttribute('aria-label', s.playing ? 'Pausa' : 'Riproduci');
    if (now) now.textContent = titles[s.slug] ?? s.slug;
    if (vol) { vol.value = toPos(s.volume).toFixed(1); vol.style.setProperty('--v', `${vol.value}%`); }
    mute?.setAttribute('aria-pressed', String(s.volume === 0));
    syncTracks();
  });
  // progress of the playing beat, in the taskbar and on its row
  const tick = () => {
    const s = audio.getState();
    const p = audio.progress();
    bar?.style.setProperty('--p', p.toFixed(4));
    document.querySelectorAll<HTMLElement>('[data-track]').forEach((row) => {
      const on = row.dataset.track === s.slug;
      const w = row.querySelector<HTMLElement>('[data-seek]');
      if (w?.classList.contains('is-scrubbing')) return; // the pointer leads while scrubbing
      row.style.setProperty('--p', on ? p.toFixed(4) : '0');
      w?.style.removeProperty('--p');
      const secs = on ? Math.round(p * Number(w?.dataset.duration || 0)) : 0;
      w?.setAttribute('aria-valuenow', String(secs));
      w?.setAttribute('aria-valuetext', fmt(secs));
    });
    if (s.playing) requestAnimationFrame(tick);
  };
  audio.onChange((s) => { if (s.playing) requestAnimationFrame(tick); });

  const clock = document.querySelector<HTMLTimeElement>('[data-clock]');
  const clockFmt = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });
  const set = () => { if (clock) { const d = new Date(); clock.textContent = clockFmt.format(d); clock.dateTime = d.toISOString(); } };
  set();
  setInterval(set, 15000);
}

// play buttons on beat rows, wherever the Beat window is
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('[data-track-play]');
  if (!b) return;
  const slug = b.closest<HTMLElement>('[data-track]')?.dataset.track;
  if (slug) audio.toggle(slug);
});
// Waveforms are scrubbers: hover shows where you would land, press and drag moves the beat with the
// pointer (1:1, from where you grabbed), arrow keys step 5 seconds. A beat that is not playing starts.
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const waveAt = (w: HTMLElement, x: number) => {
  const r = w.getBoundingClientRect();
  return Math.min(1, Math.max(0, (x - r.left) / r.width));
};
const slugOf = (w: HTMLElement) => w.closest<HTMLElement>('[data-track]')?.dataset.track;
function seekTrack(slug: string, t: number) {
  const s = audio.getState();
  if (s.slug !== slug || !s.playing) audio.play(slug).then(() => audio.seek(t));
  else audio.seek(t);
}
document.addEventListener('pointermove', (e) => {
  const w = (e.target as Element).closest?.<HTMLElement>('[data-seek]');
  if (!w) return;
  const t = waveAt(w, e.clientX);
  w.style.setProperty('--h', t.toFixed(4));
  const label = w.querySelector<HTMLElement>('[data-seek-time]');
  if (label) label.textContent = fmt(t * Number(w.dataset.duration || 0));
}, { passive: true });
document.addEventListener('pointerdown', (e) => {
  const w = (e.target as Element).closest<HTMLElement>('[data-seek]');
  const slug = w && slugOf(w);
  if (!w || !slug || e.button !== 0) return;
  e.preventDefault();
  w.setPointerCapture(e.pointerId);
  w.classList.add('is-scrubbing');
  seekTrack(slug, waveAt(w, e.clientX));
  let pending = 0;
  const move = (ev: PointerEvent) => {
    const t = waveAt(w, ev.clientX);
    w.style.setProperty('--h', t.toFixed(4));
    w.style.setProperty('--p', t.toFixed(4));
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => audio.seek(t)); // at most one seek per frame
  };
  const up = () => {
    w.classList.remove('is-scrubbing');
    w.removeEventListener('pointermove', move);
    w.removeEventListener('pointerup', up);
    w.removeEventListener('pointercancel', up);
  };
  w.addEventListener('pointermove', move);
  w.addEventListener('pointerup', up);
  w.addEventListener('pointercancel', up);
});
document.addEventListener('keydown', (e) => {
  const w = (e.target as Element).closest?.<HTMLElement>('[data-seek]');
  const slug = w && slugOf(w);
  if (!w || !slug) return;
  const dur = Number(w.dataset.duration || 0) || 1;
  const now = audio.getState().slug === slug ? audio.progress() : 0;
  const steps: Record<string, number> = { ArrowRight: 5 / dur, ArrowUp: 5 / dur, ArrowLeft: -5 / dur, ArrowDown: -5 / dur, Home: -1, End: 1 };
  if (!(e.key in steps)) return;
  e.preventDefault();
  seekTrack(slug, Math.min(0.999, Math.max(0, now + steps[e.key])));
});

export function bootOs() {
  homeTitle = location.pathname === '/' ? document.title : homeTitle;
  allWins().forEach((w) => { w.dataset.pageTitle = document.title; setup(w); front(w); });
  if (location.pathname !== '/') homeTitle = 'TAIMA — Producer trap e rap a Parma | Beat su commissione';
  history.replaceState({ win: location.pathname }, '');
  taskbar();
  renderTasks();
  os.classList.add('is-live');
}
