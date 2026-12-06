# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Marketing and commission site for **TAIMA**, a hip-hop/rap/trap producer and beatmaker in **Parma**, Italy (Instagram `@prodbytaima`, 5+ years of experience). Site copy is in Italian; the owner writes in Italian. The funnel is Home → `/commissiona` (Brief Builder) → Stripe deposit → `/grazie`.

Content rules (from the owner):
- Brand story is real. The studio was built alone, starting from a garage. The name comes from a session where the person at the mic asked for the "timer", meaning the metronome; it got mangled "timer → taimer → taima".
- Credits: emerging local artists, unknown to the public. Stay vague ("artisti emergenti della scena emiliana") and never name or invent artists.
- All beats are 100% TAIMA's own.
- Prices and packages are not decided. `DEPOSIT` in `src/data/site.ts` is a placeholder (50 €), and the legal pages carry visible `[Da definire]` markers.
- Never use AI-generated images, stock photos, fake testimonials or fake logos. Missing real content gets a clearly marked placeholder.

## Commands

```sh
npm run dev           # dev server (Cloudflare workerd runtime via the adapter)
npm run build         # static pages + Worker into dist/
npm run preview       # serve dist/ on :4321. It does NOT reload after a rebuild:
                      #   run `npx astro preview stop` first, then preview again
npm run check         # astro check (TypeScript)
npm run assets        # regenerate audio previews + photos from _materiali/ (needs ffmpeg; FFMPEG=path if not on PATH)
node scripts/og.mjs   # recapture public/og.jpg from the /og page (preview must be running)
npx wrangler deploy   # deploy dist/ to Cloudflare (after build)
```

ffmpeg was installed with winget at `%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*\*\bin\ffmpeg.exe`.

There is no test suite. The quality gates are external:
- Lighthouse mobile. Run it against a Brotli-serving copy of `dist/client`, because the preview server does not compress.
- The security-header and webhook checks listed in `LANCIO.md`.

## Architecture

- **Astro 7 + `@astrojs/cloudflare`.** Every page is prerendered except `/grazie` and `/api/*` (`export const prerender = false`).
  - `build.format: 'file'` and `inlineStylesheets: 'always'` mean no render-blocking CSS.
  - Images are optimised at build time (`imageService: 'compile'`).
- **CSP.** Astro `security.csp` emits a hashed `<meta>` CSP per page, so avoid inline `style=""` attributes and inline scripts. Setting styles from JS is fine.
  - `public/_headers` adds HSTS, frame-ancestors and the other security headers for static files.
  - `src/middleware.ts` adds the same headers to on-demand responses, because `_headers` does not apply to Worker responses.
- **Audio engine (`src/scripts/audio.ts`).** One `<audio>` element feeds a low-pass filter to the speakers and, in parallel, an analyser.
  - Kick detection is spectral flux below ~250 Hz. Absolute energy fails on mastered trap, where the 808 is always loud.
  - Each hit writes `--kick` (0..1) onto every `[data-kick]` element; CSS uses it for `font-stretch` (the Mona Sans `wdth` axis): the "sidechain" type.
  - With audio off, a silent 92 BPM metronome drives `--kick`.
  - The `/` arrangement section maps scroll progress to the filter cutoff.
  - Under `prefers-reduced-motion`, everything is static.
- **Shared runtime (`src/scripts/core.ts`).** Runs on every page:
  - Lenis smooth scroll wired to the GSAP ticker;
  - `[data-reveal]` reveals;
  - the header sound toggle;
  - header ink switching over `[data-header="light"]` sections. These triggers are created in a `setTimeout` so they are measured after the page's pinned ScrollTriggers.
- **Brief → payment.**
  - `src/data/brief.ts` holds the shared allow-lists (moods, uses, YouTube id parser), used by both the page and the API.
  - `/api/checkout`:
    - checks the Origin header, content type and body size;
    - applies a per-isolate rate limit;
    - validates input with a strict zod schema, including a honeypot;
    - prices server-side from `DEPOSIT` (the client never sends an amount);
    - stores the brief as Stripe metadata;
    - uses an idempotency key built from a hash of the body plus the current hour.
  - `/api/stripe-webhook` verifies the signature on the raw body (`constructEventAsync` + SubtleCrypto). There is no database: the brief lives on the Stripe payment.
  - Secrets: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` via `astro:env`. Set them with `wrangler secret put`; locally they go in `.dev.vars` (git-ignored).
- **SEO.**
  - `Base.astro` emits the canonical URL, Open Graph tags and a JSON-LD `@graph` (Person+MusicGroup, ProfessionalService areaServed Parma, WebSite). Pages add ItemList/FAQPage/AboutPage.
  - `robots.txt` is an endpoint. The sitemap comes from `@astrojs/sitemap`, which excludes `/grazie` and `/og`.
  - `PUBLIC_SITE_URL` must be set to the real domain at build time.

## Source materials

`_materiali/` is git-ignored (unreleased beats, original photos with GPS EXIF).
- `scripts/prepare-assets.mjs`:
  - picks the loudest 30 s of each WAV, writes an MP3 preview to `public/audio/` and RMS waveform peaks to `src/data/peaks.json`;
  - crops and darkens third-party content out of the photos into `src/assets/studio/`: a car-brand laptop wallpaper, other artists' covers and a third-party DAW tag;
  - strips EXIF.
- Beat copy and metadata: `src/data/beats.ts`.
- Design tokens: `src/styles/global.css`. Palette "Garage LED" sampled from the studio photos: asfalto `#0b0b0d`, gesso `#edeae3`, LED `#2410e6`, REC red `#ff3b21`. Fonts: Mona Sans Variable (wdth 75–125) and Martian Mono.
