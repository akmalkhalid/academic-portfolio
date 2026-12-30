// Prompt Culinary Masterclass — payment and delivery Worker (Cloudflare Workers)
//
// akmal.app is a static site on GitHub Pages, so it cannot hold a Stripe key.
// This Worker is the small backend that can. Its routes:
//
//   GET  /bundle     → the live price of the two-book bundle, or {active:false} while BUNDLE_PRICE_ID is not set
//   POST /checkout-bundle → same as /checkout, for the bundle (this book + Built to Think)
//   POST /hit        → anonymous page counts (view, sample) in Analytics Engine; no cookies, no personal data
//   GET  /price      → the live price from Stripe, so the landing page never shows a stale number
//   POST /checkout   → creates a Stripe Checkout Session and redirects (303) to Stripe's hosted page
//   POST /webhook    → Stripe tells us a payment succeeded; we record the order (fulfillment)
//   GET  /order      → the thank-you page asks "is this session paid yet?"
//   GET  /download   → sends the PDF (kept privately in KV, or R2 if bound), only for a paid session
//
// Secrets (set with `wrangler secret put`, never in this file or in git):
//   STRIPE_SECRET_KEY      restricted key (rk_...) — Checkout Sessions: Write, Prices: Read
//   STRIPE_WEBHOOK_SECRET  whsec_... for the /webhook endpoint
//   RESEND_API_KEY         optional; if set, buyers also get the download link by email
// Plain settings live in wrangler.toml [vars]: PRICE_ID, SITE_ORIGIN, PDF_KEY, MAX_DOWNLOADS, ...

// No npm dependencies: it talks to Stripe's REST API with fetch, so the whole file
// can be pasted into the Cloudflare dashboard editor or deployed with `wrangler deploy`.

const STRIPE_API_VERSION = '2026-11-18.endive';
const SIGNATURE_TOLERANCE_SECONDS = 300;

// Plain (non-secret) settings. A Worker variable with the same name overrides each one,
// so these can be changed in the Cloudflare dashboard or wrangler.toml without editing code.
const DEFAULTS = {
  SITE_ORIGIN: 'https://akmal.app',
  PRICE_ID: 'price_1UiloB1Ov7GvMm30Uo5TsGKl', // LIVE price, RM69 (Cloudflare variable PRICE_ID overrides this)
  BUNDLE_PRICE_ID: 'price_1UsCBc1Ov7GvMm303eoMraC5', // LIVE price, RM79 for Masterclass + Built to Think; empty = the page hides the bundle
  PDF_KEY: 'prompt-culinary-masterclass.pdf',
  PDF_FILENAME: 'Prompt_Culinary_Masterclass.pdf',
  MAX_DOWNLOADS: '10',
  EMAIL_FROM: 'Akmal <books@akmal.app>',
  EMAIL_REPLY_TO: 'akmal@ukm.edu.my',
};

const SESSION_ID_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
// Tags sessions in the Stripe Dashboard so this checkout flow can be told apart from others.
const INTEGRATION_ID = 'akmal-masterclass-ebook-qrvkzmtw';
const PRODUCT = 'masterclass-ebook';
// A bundle session is paid once and unlocks both books: the Built to Think Worker
// (same Stripe account) accepts this product name too. Keep the two in step.
const BUNDLE = 'akmal-ebook-bundle';
const HITS = new Set(['view', 'sample']);

/** Encode nested params the way Stripe expects: a[b][0][c]=d */
function formEncode(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') formEncode(v, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.join('&');
}

/**
 * Minimal Stripe client: one method per API call this Worker needs.
 * Retries network errors and 5xx/429 twice; idempotency keys make POST retries safe.
 */
export function stripeClient(env) {
  async function call(method, path, params) {
    const body = params && method === 'POST' ? formEncode(params) : undefined;
    const query = params && method === 'GET' ? '?' + formEncode(params) : '';
    const idem = method === 'POST' ? crypto.randomUUID() : undefined;
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
      let res;
      try {
        res = await fetch(`https://api.stripe.com${path}${query}`, {
          method,
          headers: {
            Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
            'Stripe-Version': STRIPE_API_VERSION,
            ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
            ...(idem ? { 'Idempotency-Key': idem } : {}),
          },
          body,
        });
      } catch (err) {
        lastErr = err;
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data;
      const err = new Error(data.error?.message || `Stripe ${res.status}`);
      err.statusCode = res.status;
      err.code = data.error?.code;
      err.type = data.error?.type;
      if (res.status >= 500 || res.status === 429) { lastErr = err; continue; }
      throw err;
    }
    throw lastErr;
  }
  return {
    prices: { retrieve: (id) => call('GET', `/v1/prices/${encodeURIComponent(id)}`) },
    checkout: {
      sessions: {
        create: (params) => call('POST', '/v1/checkout/sessions', params),
        retrieve: (id) => call('GET', `/v1/checkout/sessions/${encodeURIComponent(id)}`),
        list: (params) => call('GET', '/v1/checkout/sessions', params),
      },
    },
  };
}

/**
 * Verify the Stripe-Signature header (HMAC-SHA256 of "timestamp.body" with the
 * webhook signing secret), then parse the event. Throws if anything is off.
 */
export async function verifyWebhook(body, header, secret, now = Date.now()) {
  const v1 = [];
  let t = null;
  for (const item of String(header).split(',')) {
    const [k, v] = item.split('=');
    if (k === 't') t = v;
    else if (k === 'v1') v1.push(v);
  }
  if (!t || !v1.length) throw new Error('Malformed signature header');
  if (Math.abs(now / 1000 - Number(t)) > SIGNATURE_TOLERANCE_SECONDS) throw new Error('Timestamp outside tolerance');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)));
  const expected = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  const match = v1.some((sig) => {
    if (sig.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
  });
  if (!match) throw new Error('No matching signature');
  return JSON.parse(body);
}

function cors(env) {
  return {
    'Access-Control-Allow-Origin': env.SITE_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

function json(env, data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(env), ...extra },
  });
}

function page(env, title, message, status = 400) {
  const site = env.SITE_ORIGIN;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07060f;color:#f4f2ff;font:16px/1.6 system-ui,sans-serif}main{max-width:520px;padding:32px}h1{color:#d4a94e;font-size:26px}a{color:#d4a94e}</style></head>
<body><main><h1>${title}</h1><p>${message}</p><p><a href="${site}/masterclass/">Back to the book page</a></p></main></body></html>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

// ---------------------------------------------------------------- fulfillment

/**
 * Record a paid order. Idempotent: safe to call from the webhook and from the
 * thank-you page fallback for the same session, in any order, any number of times.
 * Returns the stored order, or null if the session is not paid (yet).
 */
export async function fulfill(env, session) {
  if (session.payment_status === 'unpaid') return null;
  const product = session.metadata?.product;
  if (product !== PRODUCT && product !== BUNDLE) return null;

  const key = `order:${session.id}`;
  const existing = await env.ORDERS.get(key, 'json');
  if (existing) return existing;

  const order = {
    session: session.id,
    product,
    email: session.customer_details?.email || session.customer_email || null,
    name: session.customer_details?.name || null,
    amount: session.amount_total,
    currency: session.currency,
    paidAt: new Date().toISOString(),
    downloads: 0,
    emailed: false,
  };
  await env.ORDERS.put(key, JSON.stringify(order));

  if (env.RESEND_API_KEY && order.email) {
    try {
      await sendDownloadEmail(env, order);
      order.emailed = true;
      await env.ORDERS.put(key, JSON.stringify(order));
    } catch (err) {
      console.error('Download email failed for', session.id, err?.message);
    }
  }
  return order;
}

async function sendDownloadEmail(env, order) {
  const link = `${env.SITE_ORIGIN}/masterclass/thanks/?session_id=${encodeURIComponent(order.session)}`;
  const first = order.name ? order.name.split(' ')[0] : 'there';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [order.email],
      reply_to: env.EMAIL_REPLY_TO,
      subject: 'Your copy of Prompt Culinary Masterclass',
      text:
        `Hi ${first},\n\nThank you for buying Prompt Culinary Masterclass.\n\n` +
        `Download your copy here (keep this email; the link works up to ${env.MAX_DOWNLOADS} times):\n${link}\n\n` +
        `If anything goes wrong, reply to this email.\n\nMohd Nor Akmal Khalid\nakmal.app`,
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}

// ---------------------------------------------------------------- routes

async function getPrice(env, ctx, priceId) {
  if (!priceId) return json(env, { active: false });
  const cache = caches.default;
  const cacheKey = new Request(`https://price-cache.internal/${priceId}`);
  const hit = await cache.match(cacheKey);
  if (hit) return json(env, await hit.json());

  const price = await stripeClient(env).prices.retrieve(priceId);
  const data = { amount: price.unit_amount, currency: price.currency, active: price.active };
  ctx.waitUntil(
    cache.put(cacheKey, new Response(JSON.stringify(data), { headers: { 'Cache-Control': 'max-age=300' } })),
  );
  return json(env, data);
}

/** Count one event. Does nothing until the STATS binding exists, and never blocks a sale. */
function count(env, event) {
  try {
    env.STATS?.writeDataPoint({ indexes: [event], blobs: [event], doubles: [1] });
  } catch (err) {
    console.warn('Count failed:', err?.message);
  }
}

async function hit(request, env) {
  const event = (await request.text()).slice(0, 20);
  if (HITS.has(event)) count(env, event);
  return new Response(null, { status: 204, headers: cors(env) });
}

async function createCheckout(env, bundle = false) {
  if (bundle && !env.BUNDLE_PRICE_ID) return Response.redirect(`${env.SITE_ORIGIN}/masterclass/#buy`, 303);
  count(env, bundle ? 'buy-bundle' : 'buy');
  const product = bundle ? BUNDLE : PRODUCT;
  const site = env.SITE_ORIGIN;
  const session = await stripeClient(env).checkout.sessions.create({
    mode: 'payment',
    line_items: [{ price: bundle ? env.BUNDLE_PRICE_ID : env.PRICE_ID, quantity: 1 }],
    // No payment_method_types: Stripe shows the methods enabled in the Dashboard
    // (cards, FPX, GrabPay, ...) that suit each buyer.
    customer_creation: 'if_required',
    billing_address_collection: 'auto',
    allow_promotion_codes: true,
    submit_type: 'pay',
    metadata: { product },
    payment_intent_data: { metadata: { product } },
    custom_text: {
      submit: {
        message: bundle
          ? 'You will get both books straight after payment, and a receipt by email.'
          : 'You will get the PDF straight after payment, and a receipt by email.',
      },
    },
    integration_identifier: INTEGRATION_ID,
    success_url: `${site}/masterclass/thanks/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/masterclass/#buy`,
  });
  return Response.redirect(session.url, 303);
}

async function handleWebhook(request, env) {
  const signature = request.headers.get('stripe-signature');
  if (!signature) return new Response('Missing signature', { status: 400 });
  const body = await request.text();

  let event;
  try {
    event = await verifyWebhook(body, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.warn('Webhook signature check failed:', err?.message);
    return new Response('Invalid signature', { status: 400 });
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      // completed can arrive while a delayed method is still unpaid; fulfill() checks payment_status.
      await fulfill(env, event.data.object);
      break;
    case 'checkout.session.async_payment_failed':
      console.warn('Async payment failed for', event.data.object.id);
      break;
    case 'charge.refunded':
    case 'charge.dispute.created': {
      // Stop further downloads for refunded or disputed orders.
      const pi = event.data.object.payment_intent;
      if (pi) {
        const sessions = await stripeClient(env).checkout.sessions.list({ payment_intent: pi, limit: 1 });
        const s = sessions.data[0];
        if (s) {
          const key = `order:${s.id}`;
          const order = await env.ORDERS.get(key, 'json');
          if (order) await env.ORDERS.put(key, JSON.stringify({ ...order, revoked: event.type }));
        }
      }
      break;
    }
    default:
      break;
  }
  return new Response('ok', { status: 200 });
}

/** Read the order; if the webhook hasn't landed yet, ask Stripe directly and fulfill. */
async function loadOrder(env, sessionId) {
  const stored = await env.ORDERS.get(`order:${sessionId}`, 'json');
  if (stored) return stored;
  let session;
  try {
    session = await stripeClient(env).checkout.sessions.retrieve(sessionId);
  } catch (err) {
    if (err?.statusCode === 404 || err?.code === 'resource_missing') return { missing: true };
    throw err;
  }
  const order = await fulfill(env, session);
  return order || { pending: true };
}

async function getOrder(url, env) {
  const id = url.searchParams.get('session_id') || '';
  if (!SESSION_ID_RE.test(id)) return json(env, { status: 'invalid' }, 400);
  const order = await loadOrder(env, id);
  if (order.missing) return json(env, { status: 'invalid' }, 404);
  if (order.pending) return json(env, { status: 'pending' });
  if (order.revoked) return json(env, { status: 'revoked' });
  const max = Number(env.MAX_DOWNLOADS);
  return json(env, {
    status: 'paid',
    email: order.email,
    name: order.name,
    remaining: Math.max(0, max - order.downloads),
    emailed: order.emailed,
    bundle: order.product === BUNDLE,
  });
}

/**
 * The PDF lives in R2 if a BOOKS bucket is bound; otherwise in KV under "file:pdf"
 * as base64 text (fits easily: KV values go up to 25 MB, the book is ~0.5 MB).
 */
async function loadPdf(env) {
  if (env.BOOKS) {
    const obj = await env.BOOKS.get(env.PDF_KEY);
    return obj ? obj.body : null;
  }
  const b64 = await env.ORDERS.get('file:pdf');
  if (!b64) return null;
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function download(url, env) {
  const id = url.searchParams.get('session_id') || '';
  if (!SESSION_ID_RE.test(id)) return page(env, 'Link not valid', 'This download link is incomplete. Use the link from your thank-you page or email.');
  const order = await loadOrder(env, id);
  if (order.missing) return page(env, 'Link not valid', 'We could not find this purchase.', 404);
  if (order.pending) return page(env, 'Payment still processing', 'Your payment has not been confirmed yet. Some bank transfers take a few minutes. Please try this link again shortly.', 409);
  if (order.revoked) return page(env, 'Download unavailable', 'This order was refunded or disputed, so the download has been switched off.', 403);

  const max = Number(env.MAX_DOWNLOADS);
  if (order.downloads >= max) {
    return page(env, 'Download limit reached', `This link has been used ${max} times. Email ${env.EMAIL_REPLY_TO} with your receipt and I will send a fresh one.`, 429);
  }

  const file = await loadPdf(env);
  if (!file) {
    console.error('PDF missing from R2 at key', env.PDF_KEY);
    return page(env, 'Temporarily unavailable', `The file is being updated. Please try again in a few minutes, or email ${env.EMAIL_REPLY_TO}.`, 503);
  }

  order.downloads += 1;
  await env.ORDERS.put(`order:${id}`, JSON.stringify(order));

  return new Response(file, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${env.PDF_FILENAME}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

// ---------------------------------------------------------------- entry

export default {
  async fetch(request, rawEnv, ctx) {
    const env = { ...DEFAULTS, ...rawEnv };
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    try {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
      switch (route) {
        case 'GET /price': return await getPrice(env, ctx, env.PRICE_ID);
        case 'GET /bundle': return await getPrice(env, ctx, env.BUNDLE_PRICE_ID);
        case 'POST /checkout': return await createCheckout(env);
        case 'POST /checkout-bundle': return await createCheckout(env, true);
        case 'POST /hit': return await hit(request, env);
        case 'POST /webhook': return await handleWebhook(request, env);
        case 'GET /order': return await getOrder(url, env);
        case 'GET /download': return await download(url, env);
        case 'GET /': return Response.redirect(`${env.SITE_ORIGIN}/masterclass/`, 302);
        default: return new Response('Not found', { status: 404 });
      }
    } catch (err) {
      // Never echo the error itself: it can contain request details.
      console.error(route, 'failed:', err?.type || err?.name, err?.message);
      if (route.startsWith('POST /checkout')) {
        return page(env, 'Checkout is not available right now', `Please try again in a moment. If it keeps failing, email ${env.EMAIL_REPLY_TO}.`, 502);
      }
      return json(env, { status: 'error' }, 502);
    }
  },
};
