// Paints the HTML desktop into a canvas, for the laptop's screen in the opening.
// The texture covers the whole screen; the viewport is the part of it the camera shows at the end,
// so the canvas is the viewport grown by `sx` x `sy` around its centre. Painted: the background, the
// wallpaper (same image, same object-fit maths) and every [data-paint] element: images as images,
// text with its computed font, colour, letter spacing and shadow. At the end of the opening this
// picture fills the view exactly where the page draws the same things.

const MAX_TEX = 2560;

export async function paintDesktop(desktop: HTMLElement, sx: number, sy: number) {
  const vw = innerWidth, vh = innerHeight;
  const sw = vw * sx, sh = vh * sy;
  const mx = (sw - vw) / 2, my = (sh - vh) / 2;
  const k = Math.min(Math.max(1, devicePixelRatio || 1), MAX_TEX / sw, MAX_TEX / sh);

  const c = document.createElement('canvas');
  c.width = Math.round(sw * k);
  c.height = Math.round(sh * k);
  const g = c.getContext('2d')!;
  g.setTransform(k, 0, 0, k, mx * k, my * k); // from here on: viewport CSS pixels

  g.fillStyle = getComputedStyle(document.body).backgroundColor;
  g.fillRect(-mx, -my, sw, sh);

  const wall = desktop.querySelector<HTMLImageElement>('img[data-wall]');
  if (wall) {
    await ready(wall);
    const r = wall.getBoundingClientRect();
    const iw = wall.naturalWidth, ih = wall.naturalHeight;
    if (iw && ih) {
      const [px, py] = getComputedStyle(wall).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
      const scale = Math.max(r.width / iw, r.height / ih);
      const dw = iw * scale, dh = ih * scale;
      const ox = Number.isFinite(px) ? px : 0.5, oy = Number.isFinite(py) ? py : 0.5;
      g.drawImage(wall, r.left + (r.width - dw) * ox, r.top + (r.height - dh) * oy, dw, dh);
    }
  }

  const items = Array.from(desktop.querySelectorAll<HTMLElement>('[data-paint]'));
  await Promise.all(items.map((el) => (el instanceof HTMLImageElement ? ready(el) : fontReady(el))));
  for (const el of items) {
    if (el instanceof HTMLImageElement) {
      const r = el.getBoundingClientRect();
      if (r.width) g.drawImage(el, r.left, r.top, r.width, r.height);
    } else {
      text(g, el, k);
    }
  }
  return c;
}

function ready(img: HTMLImageElement) {
  return img.complete && img.naturalWidth ? Promise.resolve() : img.decode().catch(() => {});
}

// The font shorthand takes width only as a keyword: 125% is "expanded".
const STRETCH: [number, string][] = [[50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'],
  [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded'], [200, 'ultra-expanded']];
const stretchOf = (cs: CSSStyleDeclaration) => {
  const pct = parseFloat(cs.fontStretch) || 100;
  return STRETCH.reduce((a, b) => (Math.abs(b[0] - pct) < Math.abs(a[0] - pct) ? b : a))[1];
};
const fontOf = (cs: CSSStyleDeclaration) => `${cs.fontStyle} ${cs.fontWeight} ${stretchOf(cs)} ${cs.fontSize} ${cs.fontFamily}`;

function fontReady(el: HTMLElement) {
  return document.fonts.load(fontOf(getComputedStyle(el)), el.textContent ?? '').then(() => {}, () => {});
}

function text(g: CanvasRenderingContext2D, el: HTMLElement, k: number) {
  const content = el.textContent?.trim();
  if (!content) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  const r = range.getClientRects()[0];
  if (!r) return;
  const cs = getComputedStyle(el);
  g.save();
  g.font = fontOf(cs);
  const fx = g as CanvasRenderingContext2D & { fontStretch?: string };
  if ('fontStretch' in fx) fx.fontStretch = stretchOf(cs) as never;
  g.fillStyle = cs.color;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  const ctx = g as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
  // text-shadow: "rgba(0, 0, 0, 0.75) 0px 1px 8px". Canvas shadows ignore the transform: scale by hand.
  const sh = cs.textShadow.match(/(rgba?\([^)]*\)|#[\da-f]+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/i);
  if (sh) {
    g.shadowColor = sh[1];
    g.shadowOffsetX = parseFloat(sh[2]) * k;
    g.shadowOffsetY = parseFloat(sh[3]) * k;
    g.shadowBlur = parseFloat(sh[4]) * k;
  }
  // a text fragment's client rect is its content area: its top sits one font ascent above the baseline
  const ascent = g.measureText(content).fontBoundingBoxAscent;
  g.fillText(content, r.left, r.top + ascent);
  g.restore();
}
