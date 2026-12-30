// End-to-end test of the Worker with a fake Stripe API, fake KV and fake R2.
// Run: npm test   (no network, no real keys)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import worker from '../src/index.js';

const WHSEC = 'whsec_test_fake_secret';
const SID = 'cs_test_a1B2c3D4e5F6g7H8i9J0';

// ---- fakes
function kv() {
  const m = new Map();
  return {
    m,
    async get(k, type) { const v = m.get(k); return v == null ? null : type === 'json' ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, v); },
  };
}
const r2 = (files) => ({ async get(k) { return files[k] ? { body: files[k] } : null; } });
globalThis.caches = { default: { async match() { return null; }, async put() {} } };

let stripeCalls, sessionState, env;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.startsWith('https://api.stripe.com')) return realFetch(input, init);
  const u = new URL(url);
  stripeCalls.push({ method: init.method || 'GET', path: u.pathname, body: init.body ? String(init.body) : '' });
  const ok = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json', 'request-id': 'req_x' } });
  if (u.pathname === '/v1/prices/price_test_ebook') return ok({ id: 'price_test_ebook', object: 'price', unit_amount: 4900, currency: 'myr', active: true });
  if (u.pathname === '/v1/prices/price_test_bundle') return ok({ id: 'price_test_bundle', object: 'price', unit_amount: 7900, currency: 'myr', active: true });
  if (u.pathname === '/v1/checkout/sessions' && init.method === 'POST') return ok({ id: SID, object: 'checkout.session', url: 'https://checkout.stripe.com/c/pay/' + SID });
  if (u.pathname === `/v1/checkout/sessions/${SID}`) return ok(sessionState);
  if (u.pathname.startsWith('/v1/checkout/sessions/')) return new Response(JSON.stringify({ error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such session' } }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  if (u.pathname === '/v1/checkout/sessions' ) return ok({ object: 'list', data: [{ id: SID }], has_more: false });
  return new Response('{}', { status: 500 });
};

beforeEach(() => {
  stripeCalls = [];
  sessionState = { id: SID, object: 'checkout.session', payment_status: 'unpaid', metadata: { product: 'masterclass-ebook' }, customer_details: { email: 'reader@example.com', name: 'Siti Aminah' }, amount_total: 4900, currency: 'myr' };
  env = {
    STRIPE_SECRET_KEY: 'rk_test_fake', STRIPE_WEBHOOK_SECRET: WHSEC, PRICE_ID: 'price_test_ebook',
    SITE_ORIGIN: 'https://akmal.app', PDF_KEY: 'book.pdf', PDF_FILENAME: 'Book.pdf', MAX_DOWNLOADS: '3',
    EMAIL_FROM: 'a@b', EMAIL_REPLY_TO: 'akmal@ukm.edu.my',
    BUNDLE_PRICE_ID: '', ORDERS: kv(), BOOKS: r2({ 'book.pdf': '%PDF-1.7 fake' }),
  };
});

const ctx = { waitUntil() {} };
const call = (method, path, opts = {}) => worker.fetch(new Request('https://pay.test' + path, { method, ...opts }), env, ctx);

async function signedEvent(type, object) {
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
  const header = await Stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: WHSEC, cryptoProvider: Stripe.createSubtleCryptoProvider() });
  return call('POST', '/webhook', { body: payload, headers: { 'stripe-signature': header } });
}

// ---- tests
test('GET /price returns the live Stripe price with CORS for akmal.app', async () => {
  const r = await call('GET', '/price');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { amount: 4900, currency: 'myr', active: true });
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://akmal.app');
});

test('POST /checkout creates a session the right way and 303s to Stripe', async () => {
  const r = await call('POST', '/checkout');
  assert.equal(r.status, 303);
  assert.match(r.headers.get('location'), /^https:\/\/checkout\.stripe\.com\//);
  const body = decodeURIComponent(stripeCalls[0].body);
  assert.match(body, /mode=payment/);
  assert.match(body, /line_items\[0\]\[price\]=price_test_ebook/);
  assert.match(body, /success_url=https:\/\/akmal\.app\/masterclass\/thanks\/\?session_id=\{CHECKOUT_SESSION_ID\}/);
  assert.match(body, /metadata\[product\]=masterclass-ebook/);
  assert.match(body, /integration_identifier=akmal-masterclass-ebook-[a-z]{8}/);
  assert.doesNotMatch(body, /payment_method_types/, 'dynamic payment methods: never pass payment_method_types');
  assert.match(stripeCalls[0].path, /\/v1\/checkout\/sessions/);
});

test('webhook rejects a bad signature and records nothing', async () => {
  const payload = JSON.stringify({ type: 'checkout.session.completed', data: { object: { ...sessionState, payment_status: 'paid' } } });
  const r = await call('POST', '/webhook', { body: payload, headers: { 'stripe-signature': 't=1,v1=deadbeef' } });
  assert.equal(r.status, 400);
  assert.equal(env.ORDERS.m.size, 0);
});

test('unpaid completed event (delayed method) does not fulfill; async_payment_succeeded does', async () => {
  assert.equal((await signedEvent('checkout.session.completed', sessionState)).status, 200);
  assert.equal(env.ORDERS.m.size, 0);
  assert.equal((await (await call('GET', `/order?session_id=${SID}`)).json()).status, 'pending');
  assert.equal((await call('GET', `/download?session_id=${SID}`)).status, 409);

  sessionState = { ...sessionState, payment_status: 'paid' };
  assert.equal((await signedEvent('checkout.session.async_payment_succeeded', sessionState)).status, 200);
  const order = JSON.parse(env.ORDERS.m.get(`order:${SID}`));
  assert.equal(order.email, 'reader@example.com');
});

test('paid order: /order reports paid, /download streams the PDF up to the limit', async () => {
  sessionState = { ...sessionState, payment_status: 'paid' };
  await signedEvent('checkout.session.completed', sessionState);
  await signedEvent('checkout.session.completed', sessionState); // duplicate delivery is harmless
  const o = await (await call('GET', `/order?session_id=${SID}`)).json();
  assert.equal(o.status, 'paid');
  assert.equal(o.remaining, 3);
  for (let i = 0; i < 3; i++) {
    const d = await call('GET', `/download?session_id=${SID}`);
    assert.equal(d.status, 200);
    assert.equal(d.headers.get('content-type'), 'application/pdf');
    assert.match(d.headers.get('content-disposition'), /attachment; filename="Book.pdf"/);
    assert.equal(await d.text(), '%PDF-1.7 fake');
  }
  assert.equal((await call('GET', `/download?session_id=${SID}`)).status, 429);
});

test('webhook missed: thank-you page fallback asks Stripe and fulfills once', async () => {
  sessionState = { ...sessionState, payment_status: 'paid' };
  const o = await (await call('GET', `/order?session_id=${SID}`)).json();
  assert.equal(o.status, 'paid');
  assert.equal(env.ORDERS.m.size, 1);
});

test('refund revokes downloads', async () => {
  sessionState = { ...sessionState, payment_status: 'paid' };
  await signedEvent('checkout.session.completed', sessionState);
  await signedEvent('charge.refunded', { id: 'ch_1', object: 'charge', payment_intent: 'pi_1' });
  assert.equal((await call('GET', `/download?session_id=${SID}`)).status, 403);
  assert.equal((await (await call('GET', `/order?session_id=${SID}`)).json()).status, 'revoked');
});

test('without R2, the PDF is served from KV (base64)', async () => {
  delete env.BOOKS;
  const pdf = Buffer.from('%PDF-1.7 from kv \u00ff\u0000 binary');
  await env.ORDERS.put('file:pdf', pdf.toString('base64'));
  sessionState = { ...sessionState, payment_status: 'paid' };
  await signedEvent('checkout.session.completed', sessionState);
  const d = await call('GET', `/download?session_id=${SID}`);
  assert.equal(d.status, 200);
  assert.deepEqual(Buffer.from(await d.arrayBuffer()), pdf);
});

test('malformed or unknown session ids are refused without leaking anything', async () => {
  assert.equal((await call('GET', '/download?session_id=../../etc')).status, 400);
  assert.equal((await call('GET', '/order?session_id=cs_test_doesNotExist999')).status, 404);
  assert.equal((await call('GET', '/nope')).status, 404);
});

test('a session for a different product never unlocks the ebook', async () => {
  sessionState = { ...sessionState, payment_status: 'paid', metadata: { product: 'something-else' } };
  await signedEvent('checkout.session.completed', sessionState);
  assert.equal(env.ORDERS.m.size, 0);
  assert.equal((await call('GET', `/download?session_id=${SID}`)).status, 409);
});

test('bundle: hidden until BUNDLE_PRICE_ID is set, then sold with its own price and product', async () => {
  assert.deepEqual(await (await call('GET', '/bundle')).json(), { active: false });
  assert.equal((await call('POST', '/checkout-bundle')).headers.get('location'), 'https://akmal.app/masterclass/#buy');
  assert.equal(stripeCalls.length, 0, 'no Stripe call without a bundle price');

  env.BUNDLE_PRICE_ID = 'price_test_bundle';
  assert.equal((await (await call('GET', '/bundle')).json()).amount, 7900);
  stripeCalls = [];
  assert.match((await call('POST', '/checkout-bundle')).headers.get('location'), /^https:\/\/checkout\.stripe\.com\//);
  const body = decodeURIComponent(stripeCalls[0].body);
  assert.match(body, /line_items\[0\]\[price\]=price_test_bundle/);
  assert.match(body, /metadata\[product\]=akmal-ebook-bundle/);
});

test('a paid bundle unlocks this book and tells the thank-you page', async () => {
  sessionState = { ...sessionState, payment_status: 'paid', metadata: { product: 'akmal-ebook-bundle' } };
  await signedEvent('checkout.session.completed', sessionState);
  const o = await (await call('GET', `/order?session_id=${SID}`)).json();
  assert.equal(o.status, 'paid');
  assert.equal(o.bundle, true);
  assert.equal((await call('GET', `/download?session_id=${SID}`)).status, 200);
});

test('counts views and Buy clicks, ignores unknown events, and works without the binding', async () => {
  assert.equal((await call('POST', '/hit', { body: 'view' })).status, 204);
  const seen = [];
  env.STATS = { writeDataPoint: (d) => seen.push(d.blobs[0]) };
  await call('POST', '/hit', { body: 'view' });
  await call('POST', '/hit', { body: 'anything else' });
  await call('POST', '/checkout');
  assert.deepEqual(seen, ['view', 'buy']);
});
