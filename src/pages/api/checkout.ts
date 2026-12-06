import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { MOODS, USES, MAX_MOODS, MAX_REFS, YT_ID } from '../../data/brief';
import { beats } from '../../data/beats';
import { DEPOSIT } from '../../data/site';
import { stripe, json } from '../../lib/stripe';

export const prerender = false;

const MAX_BODY = 8 * 1024;
const text = (max: number) => z.string().trim().max(max).transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ''));

const Brief = z.object({
  sheetId: z.string().regex(/^T-[A-Z0-9]{2,6}$/),
  beatRef: z.union([z.literal(''), z.enum(beats.map((b) => b.slug) as [string, ...string[]])]),
  refs: z.array(z.string().regex(YT_ID)).max(MAX_REFS),
  moods: z.array(z.enum(MOODS)).max(MAX_MOODS),
  energy: z.number().int().min(0).max(10),
  light: z.number().int().min(0).max(10),
  story: text(400),
  bpm: z.number().int().min(40).max(220).nullable(),
  use: z.enum(USES),
  deadline: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
  artist: text(60).pipe(z.string().min(1)),
  email: z.string().trim().max(120).pipe(z.email()),
  instagram: z.string().trim().max(40).regex(/^[A-Za-z0-9._]*$/),
  notes: text(500),
  consent: z.literal(true),
  website: z.string().max(0), // honeypot must stay empty
}).strict();

// Best-effort per-isolate limiter. The real limit lives in a Cloudflare WAF rate-limiting rule (see SECURITY.md).
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now(), win = 10 * 60_000;
  const list = (hits.get(ip) ?? []).filter((t) => now - t < win);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 8;
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const POST: APIRoute = async ({ request, url, site, clientAddress }) => {
  const origin = (site && !site.hostname.includes('localhost') ? site : url).origin;
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Richiesta non valida.' }, 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Formato non valido.' }, 415);
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return json({ error: 'Brief troppo lungo.' }, 413);

  const ip = request.headers.get('cf-connecting-ip') ?? clientAddress ?? 'unknown';
  if (limited(ip)) return json({ error: 'Troppi tentativi, riprova tra qualche minuto.' }, 429, { 'retry-after': '600' });

  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: 'Brief troppo lungo.' }, 413);
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return json({ error: 'Formato non valido.' }, 400); }
  const parsed = Brief.safeParse(input);
  if (!parsed.success) return json({ error: 'Controlla i campi del brief.' }, 422);
  const b = parsed.data;

  const s = stripe();
  if (!s) return json({ error: 'Il pagamento online non è ancora attivo.' }, 503);

  // Stripe metadata: max 50 keys, 500 chars per value. The amount never comes from the client.
  const metadata: Record<string, string> = {
    brief: b.sheetId,
    artist: b.artist,
    instagram: b.instagram,
    beat_ref: b.beatRef,
    youtube: b.refs.map((id) => `https://youtu.be/${id}`).join(' '),
    moods: b.moods.join(', '),
    energy: String(b.energy),
    light: String(b.light),
    bpm: b.bpm ? String(b.bpm) : 'decide TAIMA',
    use: b.use,
    deadline: b.deadline,
    story: b.story.slice(0, 500),
    notes: b.notes.slice(0, 500),
  };

  try {
    const session = await s.checkout.sessions.create(
      {
        mode: 'payment',
        locale: 'it',
        submit_type: 'pay',
        customer_email: b.email,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: DEPOSIT.currency,
            unit_amount: DEPOSIT.amountCents,
            product_data: { name: DEPOSIT.label, description: `Brief ${b.sheetId} · ${b.artist}` },
          },
        }],
        metadata,
        payment_intent_data: { metadata, description: `Acconto beat — brief ${b.sheetId} — ${b.artist}` },
        success_url: `${origin}/grazie?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/commissiona?annullato=1`,
        expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      },
      // same brief resubmitted (double click, back button) -> same session, never two charges
      { idempotencyKey: `brief-${await sha256(raw)}-${Math.floor(Date.now() / 3_600_000)}` },
    );
    if (!session.url) throw new Error('no url');
    return json({ url: session.url });
  } catch (err) {
    console.error('checkout_failed', (err as { type?: string }).type ?? 'unknown');
    return json({ error: 'Pagamento non disponibile in questo momento.' }, 502);
  }
};

export const ALL: APIRoute = () => json({ error: 'Metodo non consentito.' }, 405, { allow: 'POST' });
