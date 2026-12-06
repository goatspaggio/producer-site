// Runs on every page: smooth scroll, reveals, the header sound toggle and the kick engine.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import * as audio from './audio';

document.documentElement.classList.add('js');
gsap.registerPlugin(ScrollTrigger);

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export let lenis: Lenis | null = null;
if (!reduce) {
  lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 0.95 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  // in-page anchors go through Lenis so they glide instead of jumping
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href*="#"]');
    if (!a || a.origin !== location.origin || a.pathname !== location.pathname || !a.hash) return;
    const target = document.querySelector(a.hash);
    if (!target) return;
    e.preventDefault();
    lenis!.scrollTo(target as HTMLElement, { offset: -60, duration: 1.4 });
    history.replaceState(null, '', a.hash);
  });
}

// reveal on enter
const io = new IntersectionObserver(
  (entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
  }),
  { rootMargin: '0px 0px -12% 0px' },
);
document.querySelectorAll('[data-reveal]').forEach((n) => io.observe(n));

// header sound toggle
const toggle = document.querySelector<HTMLButtonElement>('[data-sound-toggle]');
const label = document.querySelector<HTMLElement>('[data-sound-label]');
toggle?.addEventListener('click', () => audio.toggle());
audio.onChange((s) => {
  toggle?.setAttribute('aria-pressed', String(s.playing));
  if (label) label.textContent = s.playing ? 'Audio on' : 'Audio off';
});

// header switches to dark ink over light sections. Created after the page scripts (setTimeout),
// so pinned sections above are already measured.
setTimeout(() => {
  const header = document.querySelector(".site-header");
  if (!header) return;
  document.querySelectorAll("[data-header=light]").forEach((el) => {
    ScrollTrigger.create({ trigger: el, start: "top 40px", end: "bottom 40px", toggleClass: { targets: header, className: "header--light" } });
  });
  ScrollTrigger.refresh();
}, 0);

audio.start();
