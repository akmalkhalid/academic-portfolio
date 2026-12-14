# Built to Think payments: setup

1. `npm install`
2. `npx wrangler kv namespace create builttothink-orders` and put the printed id in wrangler.toml.
3. `npx wrangler deploy`
4. `node upload-books.mjs` (uploads PDF and EPUB as KV parts)
5. Secrets (Akmal pastes the values; never commit them):
   - `npx wrangler secret put STRIPE_SECRET_KEY` (restricted key builttothink-worker-live)
   - `npx wrangler secret put STRIPE_WEBHOOK_SECRET` (whsec_ from Stripe webhook "builttothink-pay worker (live)")
6. Check: https://builttothink-pay.akmal104041.workers.dev/price shows RM 39.
