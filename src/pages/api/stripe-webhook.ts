import type { APIRoute } from 'astro';
import { STRIPE_WEBHOOK_SECRET } from 'astro:env/server';
import { stripe, cryptoProvider, json } from '../../lib/stripe';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const s = stripe();
  const sig = request.headers.get('stripe-signature');
  if (!s || !STRIPE_WEBHOOK_SECRET) return json({ error: 'not configured' }, 503);
  if (!sig) return json({ error: 'missing signature' }, 400);

  const body = await request.text(); // raw body: the signature is computed on the exact bytes
  let event;
  try {
    event = await s.webhooks.constructEventAsync(body, sig, STRIPE_WEBHOOK_SECRET, undefined, cryptoProvider);
  } catch {
    return json({ error: 'invalid signature' }, 400);
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object;
      if (session.payment_status === 'paid') {
        // The brief is stored on the Stripe payment (metadata) and visible in the dashboard.
        // Log only non-personal identifiers.
        console.log('deposit_paid', { session: session.id, brief: session.metadata?.brief, amount: session.amount_total });
      }
      break;
    }
    case 'checkout.session.async_payment_failed':
      console.warn('deposit_failed', { session: event.data.object.id });
      break;
  }
  return json({ received: true });
};
