import { defineMiddleware } from 'astro:middleware';

// Static files get these from public/_headers. On-demand responses (/grazie, /api/*) are served by
// the Worker, where _headers does not apply, so they are set here too.
const SECURITY_HEADERS: Record<string, string> = {
  'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
};

export const onRequest = defineMiddleware(async (ctx, next) => {
  const res = await next();
  if (ctx.isPrerendered) return res;
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!res.headers.has(k)) res.headers.set(k, v);
  return res;
});
