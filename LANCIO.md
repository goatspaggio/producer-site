# TAIMA — come mettere online il sito

Il sito è pronto e testato in locale. Questi sono i passi che restano. Alcuni richiedono i tuoi account, quindi li devi fare tu.

## 1. Cose da decidere (contenuti)

- [ ] **Prezzi e acconto.** L'acconto ora è un segnaposto da 50 € in `src/data/site.ts` (`DEPOSIT`).
- [ ] **Termini di vendita.** Completa i punti `[Da definire]` in `src/pages/termini.astro`: revisioni, consegna, licenze, recesso. Falli controllare da un professionista.
- [ ] **Privacy.** Inserisci in `src/pages/privacy.astro` nome e cognome del titolare e una email di contatto.
- [ ] **Fatturazione.** Vendere servizi in Italia richiede di emettere fattura o ricevuta. Chiedi a un commercialista.

## 2. Dominio

Compra un dominio, ad esempio `taima.it` o `prodbytaima.com`, e collegalo a Cloudflare (piano gratuito).

Poi compila il sito indicando il dominio:

```sh
PUBLIC_SITE_URL=https://iltuodominio.it npm run build
```

## 3. Stripe

1. Crea un account su stripe.com. All'inizio usa la **modalità test**.
2. Dashboard → Sviluppatori → Chiavi API: copia la chiave segreta `sk_test_…`.
3. Dashboard → Webhook → Aggiungi endpoint `https://iltuodominio.it/api/stripe-webhook` con gli eventi:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`

   Copia il segreto `whsec_…`.
4. Dashboard → Impostazioni → Notifiche email: attiva **"Pagamenti riusciti"**. Così ti arriva una mail a ogni acconto, e il brief completo lo trovi nei metadati del pagamento.
5. Carica i segreti su Cloudflare. Non vanno mai nel codice:

   ```sh
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   ```

6. Fai un pagamento di prova con la carta di test `4242 4242 4242 4242`. Se funziona, ripeti i passi 2–5 con le chiavi **live**.

## 4. Pubblicazione

```sh
npx wrangler login
PUBLIC_SITE_URL=https://iltuodominio.it npm run build
npx wrangler deploy
```

## 5. Sicurezza su Cloudflare (5 minuti)

- **Security → WAF → Rate limiting rule:** su `/api/checkout`, massimo 10 richieste ogni 10 minuti per IP, poi blocco. Il limite nel codice è solo una seconda rete.
- **SSL/TLS:** modalità *Full (strict)* e *Always Use HTTPS*.
- Dopo una settimana senza problemi, invia il dominio a hstspreload.org.

Controlli da fare dopo il deploy, tutti gratuiti:

- [ ] securityheaders.com → obiettivo **A+**
- [ ] developer.mozilla.org/observatory → obiettivo **A+**
- [ ] PageSpeed Insights (mobile) → obiettivo 95+ in tutte le categorie

## 6. Farsi trovare su Google

Il sito è tecnicamente pronto: SEO 100/100 in Lighthouse, dati strutturati, sitemap.

Primo **per la parola "producer" da sola** è irrealistico: compete con Wikipedia, i dizionari e le piattaforme globali. Gli obiettivi raggiungibili sono:

- primo per **"TAIMA producer"**;
- nelle prime posizioni per **"producer trap Parma"** e **"beat su commissione Parma"**.

Per arrivarci:

1. **Google Search Console:** aggiungi il dominio e invia `https://iltuodominio.it/sitemap-index.xml`.
2. **Profilo dell'attività su Google** (Google Business Profile), categoria "Studio di registrazione" o "Produttore musicale", zona servita Parma. È il fattore più forte per le ricerche locali.
3. **Recensioni vere** sul profilo Google, chieste agli artisti con cui lavori.
4. **Link coerenti:** stesso nome "TAIMA" e stesso link al sito nella bio Instagram, su YouTube, su Spotify e su BeatStars, se lo usi.
5. **YouTube:** carica i tuoi beat come "type beat" e metti in ogni descrizione il link a `/commissiona`.

## Materiale nuovo

Metti i nuovi beat (WAV) in `_materiali/beat/` e le foto in `_materiali/foto/`. Poi aggiungi il beat in `scripts/prepare-assets.mjs` (`BEAT_SLUGS`) e in `src/data/beats.ts`, e lancia `npm run assets`.

Sul sito i beat sono anteprime di 30 secondi, tranne quelli elencati in `FULL` nello stesso script: ora c'è solo MOMONEY, che apre il sito ed è online intero. Un beat intero online si può registrare e scaricare: mettici solo quelli che vuoi far girare.

Per le foto vale la regola di sempre: niente loghi o copertine di altri visibili sugli schermi.
