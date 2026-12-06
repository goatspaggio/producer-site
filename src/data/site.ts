export const SITE = {
  name: 'TAIMA',
  role: 'Producer e beatmaker',
  city: 'Parma',
  region: 'Emilia-Romagna',
  instagram: 'prodbytaima',
  instagramUrl: 'https://www.instagram.com/prodbytaima/',
  instagramDm: 'https://ig.me/m/prodbytaima',
  yearsActive: '5+',
  description:
    'TAIMA è un producer e beatmaker di Parma: beat trap, rap e hip-hop su commissione, costruiti da zero sulla tua voce. Studio nato in un garage, 5+ anni con artisti emergenti emiliani.',
} as const;

/**
 * Commission deposit, charged through Stripe Checkout. Server-side source of truth:
 * the client never sends an amount.
 * DA DECIDERE: amount is a placeholder until TAIMA sets prices.
 */
export const DEPOSIT = {
  amountCents: 5000,
  currency: 'eur',
  label: 'Acconto commissione beat — TAIMA',
} as const;
