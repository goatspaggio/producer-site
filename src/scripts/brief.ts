import { MAX_MOODS, MAX_REFS, youtubeId } from '../data/brief';
import { beats } from '../data/beats';
import { SITE } from '../data/site';

// Runs when the Commissiona window is on screen: on /commissiona itself, or when the window is opened
// from the desktop (src/scripts/os.ts). Every query is scoped to that window.
let scope: ParentNode = document;
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = scope) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = scope) => Array.from(r.querySelectorAll<T>(s));

export function initBrief(root: ParentNode) {
  scope = root;
  const form = $<HTMLFormElement>('[data-brief]')!;
  const status = $('[data-status]')!;
  const payBtn = $<HTMLButtonElement>('[data-pay]')!;
  const refs: string[] = [];
  const sheetId = `T-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  $('[data-sheet-id]')!.textContent = sheetId;

  /* ------------------------------------------------------------ prefill from links (?ref=slug, ?bpm=140, ?annullato=1) */
  const qs = new URLSearchParams(location.search);
  const pre = qs.get('ref');
  if (pre && beats.some((b) => b.slug === pre)) {
    const r = $<HTMLInputElement>(`input[name="beatRef"][value="${pre}"]`);
    if (r) r.checked = true;
  }
  const deadline = $<HTMLInputElement>('[data-deadline]');
  if (deadline) deadline.min = new Date().toISOString().slice(0, 10);

  /* ------------------------------------------------------------ youtube references */
  const ytInput = $<HTMLInputElement>('[data-yt-input]')!;
  const ytErr = $('[data-yt-err]')!;
  const ytList = $('[data-yt-list]')!;

  function renderRefs() {
    ytList.replaceChildren(...refs.map((id) => {
      const li = document.createElement('li');
      const thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'yt__thumb';
      thumb.setAttribute('aria-label', 'Riproduci il video di riferimento');
      const img = document.createElement('img');
      img.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
      img.alt = '';
      img.width = 320; img.height = 180; img.loading = 'lazy';
      thumb.append(img);
      // load the player only on click: no YouTube cookies or scripts until the user asks for it
      thumb.addEventListener('click', () => {
        const f = document.createElement('iframe');
        f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
        f.title = 'Video di riferimento';
        f.allow = 'autoplay; encrypted-media; picture-in-picture';
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        thumb.replaceWith(f);
      });
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'yt__rm';
      rm.textContent = '×';
      rm.setAttribute('aria-label', 'Rimuovi riferimento');
      rm.addEventListener('click', () => { refs.splice(refs.indexOf(id), 1); renderRefs(); update(); });
      li.append(thumb, rm);
      return li;
    }));
  }
  function addRef() {
    const id = youtubeId(ytInput.value);
    ytErr.textContent = '';
    if (!id) { ytErr.textContent = 'Non sembra un link YouTube valido.'; ytInput.setAttribute('aria-invalid', 'true'); return; }
    ytInput.removeAttribute('aria-invalid');
    if (refs.includes(id)) { ytErr.textContent = 'Questo l’hai già aggiunto.'; return; }
    if (refs.length >= MAX_REFS) { ytErr.textContent = `Massimo ${MAX_REFS} riferimenti.`; return; }
    refs.push(id);
    ytInput.value = '';
    renderRefs();
    update();
  }
  $('[data-yt-add]')!.addEventListener('click', addRef);
  ytInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addRef(); } });

  /* ------------------------------------------------------------ moods: max 3 */
  const moodBoxes = $$<HTMLInputElement>('input[name="mood"]');
  function limitMoods() {
    const n = moodBoxes.filter((b) => b.checked).length;
    moodBoxes.forEach((b) => (b.disabled = !b.checked && n >= MAX_MOODS));
  }

  /* ------------------------------------------------------------ tap tempo */
  const tapPad = $('[data-tap]')!;
  const tapBpm = $('[data-tap-bpm]')!;
  const tapOut = $('[data-tap-out]')!;
  const tapVal = $<HTMLInputElement>('[data-tap-value]')!;
  let taps: number[] = [];
  function setBpm(bpm: number | null) {
    tapVal.value = bpm ? String(bpm) : '';
    tapBpm.textContent = bpm ? String(bpm) : '—';
    tapOut.textContent = bpm ? `${bpm} BPM` : 'Decidi tu';
    update();
  }
  function tap() {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps = [...taps, now].slice(-9);
    tapPad.animate([{ transform: 'scale(0.95)' }, { transform: 'scale(1)' }], { duration: 200 });
    if (taps.length < 4) { tapOut.textContent = `Ancora ${4 - taps.length}…`; return; }
    const gaps = taps.slice(1).map((t, i) => t - taps[i]);
    const bpm = Math.round(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
    if (bpm >= 40 && bpm <= 220) setBpm(bpm);
  }
  tapPad.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
  tapPad.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(); } });
  $('[data-tap-reset]')!.addEventListener('click', () => { taps = []; setBpm(null); });
  const preBpm = Number(qs.get('bpm'));
  if (preBpm >= 40 && preBpm <= 220) setBpm(Math.round(preBpm));

  /* ------------------------------------------------------------ the brief */
  function read() {
    const fd = new FormData(form);
    const s = (k: string) => String(fd.get(k) ?? '').trim();
    return {
      beatRef: s('beatRef'),
      refs: [...refs],
      moods: fd.getAll('mood').map(String),
      energy: Number(fd.get('energy')),
      light: Number(fd.get('light')),
      story: s('story'),
      bpm: s('bpm') ? Number(s('bpm')) : null,
      use: s('use'),
      deadline: s('deadline'),
      artist: s('artist'),
      email: s('email'),
      instagram: s('instagram').replace(/^@/, ''),
      notes: s('notes'),
      consent: fd.get('consent') === 'on',
      website: s('website'),
    };
  }
  type Brief = ReturnType<typeof read>;

  function feel(b: Brief) {
    return `${b.energy <= 3 ? 'calmo' : b.energy <= 6 ? 'medio' : 'esplosivo'}, ${b.light <= 3 ? 'buio' : b.light <= 6 ? 'chiaroscuro' : 'luminoso'}`;
  }
  function refText(b: Brief) {
    const parts = [] as string[];
    const beat = beats.find((x) => x.slug === b.beatRef);
    if (beat) parts.push(`il mio beat «${beat.title}»`);
    if (b.refs.length) parts.push(`${b.refs.length} link YouTube`);
    return parts.join(' + ') || '—';
  }
  function dateIt(d: string) {
    return d ? new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Nessuna fretta';
  }

  function update() {
    const b = read();
    const set = (k: string, v: string) => { const el = $(`[data-sheet="${k}"]`); if (el) el.textContent = v; };
    $('[data-sheet-artist]')!.textContent = b.artist || 'Il tuo beat';
    set('ref', refText(b));
    set('mood', b.moods.join(', ') || '—');
    set('feel', feel(b));
    set('bpm', b.bpm ? `${b.bpm} BPM` : 'Decidi tu');
    set('use', b.use || '—');
    set('deadline', dateIt(b.deadline));
    set('story', b.story || '—');
  }
  form.addEventListener('input', () => { limitMoods(); update(); });
  form.addEventListener('change', update);
  limitMoods();
  update();

  function asText(b: Brief) {
    const lines = [
      `BRIEF ${sheetId} — per ${SITE.name}`,
      `Artista: ${b.artist || '—'}${b.instagram ? ` (@${b.instagram})` : ''}`,
      `Riferimento: ${refText(b)}`,
      ...b.refs.map((id) => `  https://youtu.be/${id}`),
      `Mood: ${b.moods.join(', ') || '—'}`,
      `Energia/luce: ${feel(b)}`,
      `Tempo: ${b.bpm ? `${b.bpm} BPM` : 'decidi tu'}`,
      `Uso: ${b.use}`,
      `Scadenza: ${dateIt(b.deadline)}`,
    ];
    if (b.story) lines.push(`In parole mie: ${b.story}`);
    if (b.notes) lines.push(`Note: ${b.notes}`);
    return lines.join('\n');
  }

  /* ------------------------------------------------------------ actions */
  function say(msg: string, error = false) {
    status.textContent = msg;
    status.classList.toggle('is-error', error);
  }
  $('[data-print]')!.addEventListener('click', () => window.print());
  $('[data-ig]')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(asText(read()));
      say('Brief copiato. Incollalo nella chat di Instagram che si apre.');
    } catch {
      say('Copia non riuscita: scarica il PDF e mandamelo su Instagram.', true);
    }
    window.open(SITE.instagramDm, '_blank', 'noopener');
  });

  function validate(b: Brief) {
    const bad: [string, string][] = [];
    if (!b.artist) bad.push(['artist', 'Scrivi il tuo nome d’arte.']);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(b.email)) bad.push(['email', 'Serve un’email valida per la ricevuta.']);
    if (!b.consent) bad.push(['consent', 'Accetta privacy e termini per procedere.']);
    if (!b.beatRef && !b.refs.length && !b.moods.length && !b.story) bad.push(['story', 'Dammi almeno un riferimento, un mood o due parole sul pezzo.']);
    $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
    bad.forEach(([name]) => form.elements.namedItem(name) && (form.elements.namedItem(name) as HTMLElement).setAttribute('aria-invalid', 'true'));
    return bad;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = read();
    const bad = validate(b);
    if (bad.length) {
      say(bad[0][1], true);
      (form.elements.namedItem(bad[0][0]) as HTMLElement | null)?.focus();
      return;
    }
    payBtn.disabled = true;
    say('Apro il pagamento sicuro…');
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...b, sheetId }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || 'Pagamento non disponibile in questo momento.');
      location.assign(data.url);
    } catch (err) {
      payBtn.disabled = false;
      say(`${(err as Error).message} Puoi sempre mandarmi il brief su Instagram.`, true);
    }
  });

  if (qs.get('annullato')) say('Pagamento annullato: il brief è ancora qui, puoi riprovare.');
}
