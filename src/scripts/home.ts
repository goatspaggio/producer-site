import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import * as audio from './audio';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<T>(s));

/* ------------------------------------------------------------ count-in */
const root = document.documentElement;
let introDelay = 0;
try {
  if (sessionStorage.getItem('taima:counted')) root.classList.add('seen');
  else { introDelay = reduce ? 0 : 1.25; sessionStorage.setItem('taima:counted', '1'); }
} catch { /* storage blocked: just play the count-in */ }

/* ------------------------------------------------------------ hero */
if (!reduce) {
  gsap.from('.hero__name > span', { yPercent: 105, scaleY: 1.7, duration: 1.1, ease: 'expo.out', stagger: 0.055, delay: introDelay });
  gsap.from(['.hero__sub', '.hero__meta', '.hero__foot'], { opacity: 0, y: 24, duration: 1, ease: 'expo.out', stagger: 0.08, delay: introDelay + 0.35 });
  gsap.to('.hero__bg', { yPercent: 18, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
}
const heroPlay = $('[data-hero-play]');
const heroLabel = $('[data-hero-play-label]');
heroPlay?.addEventListener('click', () => audio.toggle(audio.getState().slug ?? audio.DEFAULT_SLUG));

/* ------------------------------------------------------------ manifesto: words light up with scroll */
const words = $$('[data-manifesto] span');
if (words.length && !reduce) {
  ScrollTrigger.create({
    trigger: '[data-manifesto]',
    start: 'top 80%',
    end: 'bottom 45%',
    scrub: true,
    onUpdate: (st) => {
      const lit = Math.round(st.progress * words.length);
      words.forEach((w, i) => w.classList.toggle('on', i < lit));
    },
  });
}

/* ------------------------------------------------------------ arrangement: scroll = playhead, audio = filter sweep */
const arr = $('[data-arr]');
if (arr) {
  const track = $('.arr__track', arr)!;
  const clips = $$('.arr__clip', arr);
  const steps = $$('.arr__step', arr);
  const playhead = $('[data-playhead]', arr)!;
  const cutoffOut = $('[data-cutoff]', arr);
  clips.forEach((c) => {
    c.style.left = `${Number(c.dataset.start) * 100}%`;
    c.style.width = `${Number(c.dataset.len) * 100}%`;
  });

  if (reduce) {
    gsap.set(clips, { scaleX: 1 });
    gsap.set(steps, { opacity: 1, visibility: 'visible', position: 'static' });
    steps.forEach((s) => (s.style.gridArea = 'auto'));
  } else {
    let current = 0;
    const show = (i: number) => {
      if (i === current) return;
      gsap.to(steps[current], { autoAlpha: 0, y: -20, duration: 0.3, ease: 'power2.in', overwrite: true });
      gsap.fromTo(steps[i], { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'expo.out', delay: 0.12, overwrite: true });
      current = i;
    };
    const tl = gsap.timeline({ defaults: { ease: 'none' } });
    tl.fromTo(playhead, { x: 0 }, { x: () => track.clientWidth, duration: 1 }, 0);
    clips.forEach((c) => {
      tl.to(c, { scaleX: 1, duration: Number(c.dataset.len) }, Number(c.dataset.start));
    });
    ScrollTrigger.create({
      trigger: arr,
      pin: '.arr__pin',
      start: 'top top',
      end: '+=260%',
      scrub: 0.6,
      animation: tl,
      invalidateOnRefresh: true,
      onUpdate: (st) => {
        show(Math.min(steps.length - 1, Math.floor(st.progress * steps.length)));
        if (audio.getState().playing) {
          const t = 0.08 + st.progress * 0.92;
          audio.setCutoff(t);
          if (cutoffOut) {
            const f = 180 * Math.pow(20000 / 180, t);
            cutoffOut.textContent = f >= 1000 ? `${(f / 1000).toFixed(1)} kHz` : `${Math.round(f)} Hz`;
          }
        }
      },
      onLeave: () => audio.setCutoff(1),
      onLeaveBack: () => audio.setCutoff(1),
    });
  }
}

/* ------------------------------------------------------------ beats list */
const rows = $$('[data-beat]');
let progRaf = 0;
const tickProgress = () => {
  const s = audio.getState();
  const row = rows.find((r) => r.dataset.beat === s.slug);
  row?.style.setProperty('--p', audio.progress().toFixed(4));
  progRaf = s.playing ? requestAnimationFrame(tickProgress) : 0;
};
rows.forEach((row) => {
  $('[data-play]', row)?.addEventListener('click', () => audio.toggle(row.dataset.beat));
});
audio.onChange((s) => {
  rows.forEach((row) => {
    const on = s.playing && row.dataset.beat === s.slug;
    row.classList.toggle('is-playing', on);
    const btn = $('[data-play]', row);
    btn?.setAttribute('aria-pressed', String(on));
    const title = $('.beat__title', row)?.textContent ?? '';
    const lbl = $('[data-play-label]', row);
    if (lbl) lbl.textContent = on ? `Metti in pausa ${title}` : `Ascolta ${title}`;
  });
  if (heroLabel) heroLabel.textContent = s.playing ? 'Spegni lo studio' : 'Accendi lo studio';
  heroPlay?.setAttribute('aria-pressed', String(s.playing));
  if (s.playing && !progRaf) progRaf = requestAnimationFrame(tickProgress);
});

/* ------------------------------------------------------------ story: TIMER -> TAIMER -> TAIMA */
const story = $('[data-story]');
const word = $('[data-story-word]');
if (story && word && !reduce) {
  const seq = ['TIMER', 'TAIMER', 'TAIMA'];
  const glyphs = 'AEIMRTX#/';
  let idx = 0, scramble: gsap.core.Tween | null = null;
  const morph = (to: string) => {
    scramble?.kill();
    const from = word.textContent ?? '';
    const len = Math.max(from.length, to.length);
    const o = { p: 0 };
    scramble = gsap.to(o, {
      p: 1, duration: 0.5, ease: 'power2.out',
      onUpdate: () => {
        let out = '';
        for (let i = 0; i < len; i++) {
          const settle = i / len < o.p;
          out += settle ? (to[i] ?? '') : glyphs[(Math.random() * glyphs.length) | 0];
        }
        word.textContent = out;
      },
      onComplete: () => { word.textContent = to; word.classList.toggle('is-final', to === 'TAIMA'); },
    });
  };
  ScrollTrigger.create({
    trigger: story,
    pin: '.story__pin',
    start: 'top top',
    end: '+=140%',
    onUpdate: (st) => {
      const i = st.progress < 0.3 ? 0 : st.progress < 0.62 ? 1 : 2;
      if (i !== idx) { idx = i; morph(seq[i]); }
    },
  });
  gsap.fromTo(word, { fontStretch: '125%' }, {
    fontStretch: '78%', ease: 'none',
    scrollTrigger: { trigger: story, start: 'top top', end: '+=140%', scrub: true },
  });
} else if (word) {
  word.textContent = 'TAIMA';
}

/* ------------------------------------------------------------ studio parallax */
if (!reduce) {
  $$('[data-parallax]').forEach((img) => {
    gsap.fromTo(img, { yPercent: -7 }, {
      yPercent: 7, ease: 'none',
      scrollTrigger: { trigger: img.closest('figure'), start: 'top bottom', end: 'bottom top', scrub: true },
    });
  });
}

/* ------------------------------------------------------------ tap tempo */
const pad = $('[data-tap]');
const bpmOut = $('[data-tap-bpm]');
const tapOut = $('[data-tap-out]');
const go = $<HTMLAnchorElement>('[data-tap-go]');
let taps: number[] = [];
pad?.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
pad?.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) tap(); }
});
function tap() {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  taps = taps.slice(-9);
  if (!reduce) pad!.animate([{ transform: 'scale(0.965)', borderColor: '#9c8fff' }, { transform: 'scale(1)' }], { duration: 220, easing: 'cubic-bezier(.16,1,.3,1)' });
  if (taps.length < 4) {
    if (tapOut) tapOut.textContent = `Ancora ${4 - taps.length} colp${4 - taps.length === 1 ? 'o' : 'i'}`;
    return;
  }
  const gaps = taps.slice(1).map((t, i) => t - taps[i]);
  const bpm = Math.round(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
  if (bpm < 40 || bpm > 220) return;
  if (bpmOut) { bpmOut.textContent = String(bpm); bpmOut.classList.add("is-set"); }
  if (tapOut) tapOut.textContent = `${bpm} BPM · ${bpm < 90 ? 'lento, pesante' : bpm < 120 ? 'medio, rimbalza' : 'veloce'}`;
  if (go) go.href = `/commissiona?bpm=${bpm}`;
}
