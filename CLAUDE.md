# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Marketing and commission site for **TAIMA**, a hip-hop/rap/trap producer and beatmaker in **Parma**, Italy (Instagram `@prodbytaima`, 5+ years of experience). Site copy is in Italian; the owner writes in Italian. The site is an operating system: on `/` a closed 3D laptop opens on TAIMA OS, a desktop whose folders open windows (Beat, Chi sono, Commissiona). The funnel is Home → Beat → `/commissiona` (Brief Builder) → Stripe deposit → `/grazie`.

Content rules (from the owner):
- Brand story is real. The studio was built alone, starting from a garage. The name comes from a session where the person at the mic asked for the "timer", meaning the metronome; it got mangled "timer → taimer → taima".
- Credits: emerging local artists, unknown to the public. Stay vague ("artisti emergenti della scena emiliana") and never name or invent artists.
- All beats are 100% TAIMA's own. MOMONEY is published whole and opens the site; the others are 30 s previews.
- Prices and packages are not decided. `DEPOSIT` in `src/data/site.ts` is a placeholder (50 €), and the legal pages carry visible `[Da definire]` markers.
- Never use AI-generated images, stock photos, fake testimonials or fake logos. Missing real content gets a clearly marked placeholder.

- Design rules from the owner's redesign (Hallmark + a Steve Jobs review): no top nav, no REC/status dots, no red or orange anywhere (palette: asphalt black, plaster white, LED blue only), no mono uppercase labels, no middle-dot meta strings, no glass panels. The site must feel like a luxury service: the TAIMA name sits alone and centred on the desktop (no tagline); at rest it is still, and only under the pointer each letter swells and lights up in LED blue (`src/scripts/wordmark.ts`: one critically damped spring per letter, fine pointers only, never under the intro); desktop icons are large and plainly visible. The Hallmark stamp at the top of `global.css` records the decisions.

## Commands

```sh
npm run dev           # dev server (Cloudflare workerd runtime via the adapter)
npm run build         # static pages + Worker into dist/
npm run preview       # serve dist/ on :4321. It does NOT reload after a rebuild:
                      #   run `npx astro preview stop` first, then preview again
npm run check         # astro check (TypeScript)
npm run assets        # regenerate audio + photos from _materiali/ (needs ffmpeg; FFMPEG=path if not on PATH)
node scripts/og.mjs   # recapture public/og.jpg from the /og page (a server must be running), then rebuild
npx wrangler deploy   # deploy dist/ to Cloudflare (after build)
```

ffmpeg was installed with winget at `%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*\*\bin\ffmpeg.exe`.

There is no test suite. The quality gates are external:
- Lighthouse mobile. Run it against a Brotli-serving copy of `dist/client`, because the preview server does not compress. Headless Lighthouse renders WebGL in software, which is why the 3D scene must never load before the first interaction.
- The Hallmark linter (`sloplint.mjs`) on `src/styles/global.css`: 0 FAIL.
- The security-header and webhook checks listed in `LANCIO.md`.

## Architecture

- **Astro 7 + `@astrojs/cloudflare`.** Every page is prerendered except `/grazie` and `/api/*` (`export const prerender = false`).
  - `build.format: 'file'` and `inlineStylesheets: 'always'` mean no render-blocking CSS.
  - Images are optimised at build time (`imageService: 'compile'`).
- **TAIMA OS (`src/layouts/Base.astro`, `src/scripts/os.ts`).** Every page renders the same desktop: wallpaper (`src/assets/studio/wall.jpg`, the studio photo darkened and softened by `npm run assets`) with the TAIMA wordmark centred, desktop icons (SVG files in `public/icons/`), the taskbar (start menu as a native `popover`, player, volume, clock) and `<main data-wins>`.
  - Each window is a real page: `/beat`, `/chi-sono`, `/commissiona`, `/privacy`, `/termini` each render one `<Window>` (`src/components/Window.astro`). Without JavaScript, links navigate normally and the close link goes to `/`.
  - With JavaScript, `os.ts` intercepts links to those routes, fetches the page, imports its `[data-win]` element into the current desktop and `pushState`s the URL, so the music never stops. `popstate` reopens or closes windows. Esc closes the front window; windows drag by the title bar on fine pointers.
  - Because windows move between pages, **all styles live in `src/styles/global.css`**, never in component `<style>` blocks (a fetched window would arrive without them), and window scripts are initialised from `os.ts` (`brief.ts` exports `initBrief(root)`).
  - Window layouts use container queries (`.win__body` is the container). On phones windows become full-height sheets.
- **The opening (`src/components/Intro.astro`, `src/scripts/intro.ts`, `src/scripts/laptop.ts`).** Home only.
  - A poster (`src/assets/intro-poster.jpg` and `-tall.jpg`, stills of the same scene) shows first. The Three.js scene loads on the first pointer/touch/wheel/key event (never on a timer: it would cost Lighthouse's TBT) and renders on demand only. Even the WebGL probe waits for that event: creating a context at load cost the home ~150 ms of blocking time.
  - There is no button. `laptop.ts` exposes `seek(p)`, p from 0 (lid shut) to 1 (camera square to the screen, the screen covering the view). Scrolling (wheel, trackpad, finger, or a mouse press-and-drag) moves p forward and back through a critically damped spring (response 0.55 s); scrolling back during the auto-open takes over from the current position and speed; a click or tap on the scene, Esc, or the visually hidden "Apri il laptop" link plays it to 1. The mouse over the laptop lifts the lid a few degrees.
  - The hand-off is a cut, not a DOM animation: `paint.ts` paints the HTML desktop (wallpaper with the same object-fit maths, and every `[data-paint]` element: images, and text with its computed font) into the screen texture at the viewport's scale, painted lazily when p first moves. At p = 1 the bloom, tone mapping (done in the grade pass for that reason), vignette and grain have faded to zero, so the last frame matches the page; the intro then fades in 260 ms and the taskbar rises (`.os.is-pre`).
  - MOMONEY starts with the first press on the intro (pointerdown, a lifted finger, a key). A wheel is not a user gesture for browsers, so a wheel-only visitor gets the music at their first press anywhere (`armRetry` in `audio.ts`).
  - Everything 3D is modelled in code (laptop, desk, foam normal map, LED strips, monitors). No downloaded models or textures.
  - Reduced motion or no WebGL: a click, or a little scrolling, fades straight to the desktop. No JavaScript: the link targets `#desktop`, which hides the intro.
  - Recapturing the posters after changing the scene: open `/?poster` (hides the button, holds the camera, renders at 2x with `preserveDrawingBuffer`), size the canvas to 1600x900 and 450x900, and save `canvas.toDataURL()` to `src/assets/intro-poster.jpg` / `intro-poster-tall.jpg`.
- **CSP.** Astro `security.csp` emits a hashed `<meta>` CSP per page, so avoid inline `style=""` attributes and inline scripts. Setting styles from JS is fine.
  - `public/_headers` adds HSTS, frame-ancestors and the other security headers for static files.
  - `src/middleware.ts` adds the same headers to on-demand responses, because `_headers` does not apply to Worker responses.
- **Audio engine (`src/scripts/audio.ts`).** One `<audio>` element → low-pass filter → presence gain → volume gain (taskbar volume, saved in `localStorage` under `taima:vol`, default 0.045; the slider is perceptual, gain = position²) → speakers.
  - MP3 URLs carry a content hash (`?v=` from `src/data/audio.json`, written by `prepare-assets`; `node scripts/prepare-assets.mjs versions` redoes only that), so `/audio/*` is cached immutable and a re-encoded beat reaches everyone at once. A cached 30 s preview of MOMONEY under the old URL is why it once sounded cut.
  - Waveforms in the Beat window are sliders (`[data-seek]`, handled in `os.ts`): hover shows the landing time, press and drag scrubs (one seek per frame), arrow keys step 5 s. Seeking needs a server that answers Range requests: Cloudflare does; a local test server must too.
  - The music is muffled (800 Hz) everywhere except while the Beat window is in front (`os.ts` calls `setTone` from `renderTasks`); the cut-off glides over 1.4 s both ways.
  - During the home opening `setIntro(p)` takes the cut-off from 300 to 800 Hz and the level from 30% to 100% as the lid lifts.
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
  - `Base.astro` emits the canonical URL, Open Graph tags and a JSON-LD `@graph` (Person+MusicGroup, ProfessionalService areaServed Parma, WebSite). `/beat` adds an ItemList, `/commissiona` a FAQPage, `/chi-sono` an AboutPage.
  - `robots.txt` is an endpoint. The sitemap comes from `@astrojs/sitemap`, which excludes `/grazie` and `/og`.
  - `PUBLIC_SITE_URL` must be set to the real domain at build time.

## Source materials

`_materiali/` is git-ignored (unreleased beats, original photos with GPS EXIF).
- `scripts/prepare-assets.mjs`:
  - encodes each WAV to MP3 in `public/audio/`: whole for slugs in `FULL` (MOMONEY), otherwise the loudest 30 s; writes RMS waveform peaks and durations to `src/data/peaks.json`;
  - crops and darkens third-party content out of the photos into `src/assets/studio/`: a car-brand laptop wallpaper, other artists' covers and a third-party DAW tag; then makes the desktop wallpaper `wall.jpg` (`node scripts/prepare-assets.mjs wallpaper` redoes only that);
  - strips EXIF.
- Beat copy and metadata: `src/data/beats.ts` (MOMONEY first).
- Design tokens: the top of `src/styles/global.css`. Palette "Garage LED" sampled from the studio photos: asfalto `#0b0b0d`, gesso `#edeae3`, LED `#2410e6`, LED tint `#a99dff`. Font: one family, Archivo Variable (`--font`), with a width axis: at `--wide` (125%) and light for the wordmark, window and section titles, at normal width for everything else. Canvas painting maps `font-stretch` to its keyword (`paint.ts`).
