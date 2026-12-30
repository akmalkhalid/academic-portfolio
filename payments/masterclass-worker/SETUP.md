# Selling Prompt Culinary Masterclass with Stripe

```
akmal.app/masterclass/  (GitHub Pages)
   │  "Buy the ebook"
   ▼
masterclass-pay Worker  (Cloudflare, holds the Stripe key)
   │  creates a Checkout Session
   ▼
Stripe Checkout  (Card, Google Pay, GrabPay, Apple Pay, Link)
   │  paid → back to akmal.app/masterclass/thanks/      │  webhook → Worker records the order
   ▼
"Download the PDF" → Worker checks the order → sends the PDF (max 10 downloads per purchase)
```

## What is set up (LIVE, 4 Dec 2026)

**Stripe live account `acct_1Ug2YK1Ov7GvMm30` (individual, no SSM)**
- Product *Prompt Culinary Masterclass (ebook)*: 88-page PDF, eISBN 978-629-94258-1-6, one-time **RM69.00**, new cover. Live Price ID `price_1UiloB1Ov7GvMm30Uo5TsGKl`.
- Payment methods: Cards, Apple Pay, Google Pay, GrabPay, Link. FPX was not offered.
- Receipts for successful payments and refunds are on. Phone number hidden on receipts.
- Restricted key `masterclass-worker-live`: Checkout Sessions = Write, Prices = Read.
- Webhook `we_1Uilqz1Ov7GvMm304xW4rhkr` *masterclass-pay worker (live)* → `https://masterclass-pay.akmal104041.workers.dev/webhook`, 5 events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `charge.refunded`, `charge.dispute.created`.
- **Open item:** Stripe shows *Payouts paused* until you upload a photo of your MyKad (Stripe → Home → the "Provide an identity document" task). Card payments will also pause if it stays open.

**Cloudflare (akmal104041@gmail.com, free plan)**
- Worker `masterclass-pay` with variable `PRICE_ID` = the live price, and secrets `STRIPE_SECRET_KEY` (live restricted key) and `STRIPE_WEBHOOK_SECRET` (live `whsec_`), all pasted by you.
- KV `masterclass-orders` (binding `ORDERS`): orders plus the new PDF under `file:pdf` (770,061 bytes, sha256 `35483f8182a8…`).
- Checked: `/price` returns `{"amount":6900,"currency":"myr","active":true}` from the live key.

The sandbox (`acct_1UfIw618Dv5RsFLX`, price `price_1UgEhQ18Dv5RsFLXXZ9hI0Vu`) still exists and was tested end to end on 27 Nov.

## 1. Put the website files live

Copy from the zip into your repo (`C:\Users\ADMIN\Documents\GitHub\academic-portfolio`):
- `public/masterclass/index.html` plus `cover.jpg`, `inside-1/2/3.jpg`, `og.png`: your updated page, now pointing at the live Worker
- `public/masterclass/thanks/index.html`: new thank-you/download page
- `payments/masterclass-worker/`: the backend source and tests, for safekeeping

Then make these text edits by hand (your repo has changed since the patch):
- `app/HomeClient.tsx`, Masterclass card: `BOOK · COMING SOON` → `EBOOK · NEW`, and `Get notified →` → `Get the ebook →`
- `app/layout.tsx`, footer Masterclass badge: `SOON` → `NEW`

Commit:

```bash
git add public/masterclass payments/masterclass-worker app/HomeClient.tsx app/layout.tsx
git commit -m "Launch Prompt Culinary Masterclass sales (Stripe live)

Landing page wired to the masterclass-pay Worker (live RM69 price,
refund-policy FAQ), new thank-you/download page, and the Worker source
(Checkout Sessions, verified webhook fulfillment, gated PDF download).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019b4NUrpSQMp6iPAVeUfYbM"
git push
```

## 2. Real-money check (after the MyKad is verified)

1. Open https://akmal.app/masterclass/. The button reads **Buy the ebook · RM 69**.
2. Buy it with your own card. You land on the thank-you page with your first name; **Download the PDF** gives the 88-page edition.
3. Stripe → Workbench → Webhooks → *masterclass-pay worker (live)*: the delivery shows 200.
4. Refund the payment in Stripe (fees are not returned). Reload the thank-you link: it says the order was refunded.

## 3. Refund policy

The landing page FAQ now says: sales are final, except a full refund within 14 days if the file won't open, you were charged twice, or you bought by mistake and haven't downloaded. Edit `public/masterclass/index.html` if you want different terms.

## 4. Replacing the PDF (new edition)

Upload the new PDF to KV key `file:pdf` (base64). Easiest: ask Claude to do it in your browser as before. From a terminal instead:

```powershell
cd payments\masterclass-worker
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\Prompt_Culinary_Masterclass.pdf")) | Set-Content pdf.b64 -NoNewline
npx wrangler kv key put --binding ORDERS "file:pdf" --path pdf.b64 --remote
del pdf.b64
```

Buyers who download again get the new edition.

## Two-book bundle (Masterclass + Built to Think)

The page hides the bundle until all of this is done, so the order matters:
1. Deploy `payments/builttothink-worker` first (it now accepts a paid bundle), then this Worker.
2. In Stripe (live), add a product "Prompt Culinary Masterclass + Built to Think (ebook bundle)" with a one-time MYR price.
3. Set the variable `BUNDLE_PRICE_ID` on the `masterclass-pay` Worker to that `price_...`. Check `/bundle` shows the amount.
4. Make a test purchase with a 100% off code: the thank-you page should offer both books.

The saving on the page is worked out from the live single prices, so it changes by itself when Built to Think goes to RM49.

## Visits and Buy clicks (free)

The page sends anonymous `view` and `sample` counts to `/hit`; the Worker adds `buy` and `buy-bundle`. They go to
Workers Analytics Engine (dataset `masterclass_stats`, binding `STATS`), which the free plan includes. Nothing is
counted until the binding exists. Query, for the last 30 days:
`SELECT blob1 AS event, SUM(_sample_interval) AS n FROM masterclass_stats WHERE timestamp > NOW() - INTERVAL '30' DAY GROUP BY event`

## Reader comments (free)

Send readers to https://akmal.app/masterclass/review/ (unlisted). Comments arrive by email through Web3Forms.
Use only those marked `may_publish: YES`, say so where `free_copy: YES`, and add them to `QUOTES` in `public/masterclass/index.html`.
For free copies, make a 100% off promotion code in Stripe limited to this product, with a redemption limit.

## Day-to-day

- **Change the price:** add a new Price in Stripe and set the Worker variable `PRICE_ID`. The page updates within 5 minutes.
- **Resend a buyer's link:** in Stripe, open the payment, find its Checkout Session `cs_…`, and send `https://akmal.app/masterclass/thanks/?session_id=cs_…`.
- **Logs:** Cloudflare → Worker → Observability.
- **Leaked key:** roll it in Stripe → API keys at once, then paste the new one into the Cloudflare secret.

## Developing locally (optional)

```powershell
cd payments\masterclass-worker
npm install
npm test          # 10 offline tests with a fake Stripe, KV and signed webhooks
npx wrangler deploy
```

The code has no runtime dependencies. It calls Stripe's REST API (version `2026-11-18.endive`) with `fetch` and checks webhook signatures with Web Crypto, so it also pastes straight into the Cloudflare dashboard editor.
