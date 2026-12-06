import Stripe from 'stripe';
import { STRIPE_SECRET_KEY } from 'astro:env/server';

let client: Stripe | null = null;

/** Stripe client using fetch + SubtleCrypto, so it runs on Cloudflare Workers. Null when not configured. */
export function stripe(): Stripe | null {
  if (!STRIPE_SECRET_KEY) return null;
  client ??= new Stripe(STRIPE_SECRET_KEY, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2 });
  return client;
}

export const cryptoProvider = Stripe.createSubtleCryptoProvider();

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}
