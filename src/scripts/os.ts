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
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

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
    { opacity: 1, offset: 0.35 },
    { transform: 'none', opacity: 1 },
  ], { duration: 460, easing: EASE_OUT });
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
      { transform: `translate(${dx}px, ${dy}px) scale(${r ? 0.18 : 0.97})`, opacity: 0 },
    ], { duration: 220, easing: EASE_OUT, fill: 'forwards' }).finished;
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
  let lastVol = audio.getState().volume || 0.08;

  playBtn?.addEventListener('click', () => audio.toggle());
  vol?.addEventListener('input', () => { vol.style.setProperty('--v', `${vol.value}%`); audio.setVolume(Number(vol.value) / 100); if (Number(vol.value) > 0) lastVol = Number(vol.value) / 100; });
  mute?.addEventListener('click', () => {
    const v = audio.getState().volume;
    if (v > 0) { lastVol = v; audio.setVolume(0); } else audio.setVolume(lastVol || 0.08);
  });
  audio.onChange((s) => {
    playBtn?.setAttribute('aria-pressed', String(s.playing));
    playBtn?.setAttribute('aria-label', s.playing ? 'Pausa' : 'Riproduci');
    if (now) now.textContent = titles[s.slug] ?? s.slug;
    if (vol) { vol.value = String(Math.round(s.volume * 100)); vol.style.setProperty('--v', `${vol.value}%`); }
    mute?.setAttribute('aria-pressed', String(s.volume === 0));
    syncTracks();
  });
  // progress of the playing beat, in the taskbar and on its row
  const tick = () => {
    const s = audio.getState();
    const p = audio.progress();
    bar?.style.setProperty('--p', p.toFixed(4));
    document.querySelectorAll<HTMLElement>('[data-track]').forEach((row) => {
      row.style.setProperty('--p', row.dataset.track === s.slug ? p.toFixed(4) : '0');
    });
    if (s.playing) requestAnimationFrame(tick);
  };
  audio.onChange((s) => { if (s.playing) requestAnimationFrame(tick); });

  const clock = document.querySelector<HTMLTimeElement>('[data-clock]');
  const fmt = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });
  const set = () => { if (clock) { const d = new Date(); clock.textContent = fmt.format(d); clock.dateTime = d.toISOString(); } };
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
// click on a waveform to jump there
document.addEventListener('click', (e) => {
  const w = (e.target as Element).closest<HTMLElement>('[data-seek]');
  if (!w) return;
  const slug = w.closest<HTMLElement>('[data-track]')?.dataset.track;
  if (!slug) return;
  const r = w.getBoundingClientRect();
  const t = (e.clientX - r.left) / r.width;
  if (audio.getState().slug !== slug || !audio.getState().playing) audio.play(slug).then(() => audio.seek(t));
  else audio.seek(t);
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
