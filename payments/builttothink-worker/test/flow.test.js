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
    async get(k, type) { const v = m.get(k); if (v == null) return null; if (type === 'json') return JSON.parse(v); if (type === 'arrayBuffer') { const b = Buffer.isBuffer(v) ? v : Buffer.from(String(v)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } return v; },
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
  if (u.pathname === '/v1/checkout/sessions' && init.method === 'POST') return ok({ id: SID, object: 'checkout.session', url: 'https://checkout.stripe.com/c/pay/' + SID });
  if (u.pathname === `/v1/checkout/sessions/${SID}`) return ok(sessionState);
  if (u.pathname.startsWith('/v1/checkout/sessions/')) return new Response(JSON.stringify({ error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such session' } }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  if (u.pathname === '/v1/checkout/sessions' ) return ok({ object: 'list', data: [{ id: SID }], has_more: false });
  return new Response('{}', { status: 500 });
};

beforeEach(() => {
  stripeCalls = [];
  sessionState = { id: SID, object: 'checkout.session', payment_status: 'unpaid', metadata: { product: 'built-to-think-ebook' }, customer_details: { email: 'reader@example.com', name: 'Siti Aminah' }, amount_total: 4900, currency: 'myr' };
  env = {
    STRIPE_SECRET_KEY: 'rk_test_fake', STRIPE_WEBHOOK_SECRET: WHSEC, PRICE_ID: 'price_test_ebook',
    SITE_ORIGIN: 'https://akmal.app', BOOK_PATH: '/built-to-think', PDF_FILENAME: 'Book.pdf', EPUB_FILENAME: 'Book.epub', MAX_DOWNLOADS: '3',
    EMAIL_FROM: 'a@b', EMAIL_REPLY_TO: 'akmal@ukm.edu.my',
    ORDERS: kv(), BOOKS: r2({ 'built-to-think.pdf': '%PDF-1.7 fake', 'built-to-think.epub': 'PK epub fake' }),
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
  assert.match(body, /success_url=https:\/\/akmal\.app\/built-to-think\/thanks\/\?session_id=\{CHECKOUT_SESSION_ID\}/);
  assert.match(body, /metadata\[product\]=built-to-think-ebook/);
  assert.match(body, /integration_identifier=akmal-built-to-think-ebook/);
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

test('EPUB is served with its own type and counts toward the same limit', async () => {
  sessionState = { ...sessionState, payment_status: 'paid' };
  await signedEvent('checkout.session.completed', sessionState);
  const d = await call('GET', `/download?session_id=${SID}&format=epub`);
  assert.equal(d.status, 200);
  assert.equal(d.headers.get('content-type'), 'application/epub+zip');
  assert.match(d.headers.get('content-disposition'), /filename="Book.epub"/);
  assert.equal(await d.text(), 'PK epub fake');
  assert.equal((await (await call('GET', `/order?session_id=${SID}`)).json()).remaining, 2);
});

test('without R2, a file split into binary KV parts streams back byte for byte', async () => {
  delete env.BOOKS;
  const pdf = Buffer.from('%PDF-1.7 from kv \u00ff\u0000 binary, part one|and part two|and three');
  await env.ORDERS.put('file:pdf:parts', '3');
  await env.ORDERS.put('file:pdf:0', pdf.subarray(0, 20));
  await env.ORDERS.put('file:pdf:1', pdf.subarray(20, 40));
  await env.ORDERS.put('file:pdf:2', pdf.subarray(40));
  sessionState = { ...sessionState, payment_status: 'paid' };
  await signedEvent('checkout.session.completed', sessionState);
  const d = await call('GET', `/download?session_id=${SID}`);
  assert.equal(d.status, 200);
  assert.deepEqual(Buffer.from(await d.arrayBuffer()), pdf);
  assert.equal((await call('GET', `/download?session_id=${SID}&format=epub`)).status, 503, 'missing EPUB gives a friendly 503');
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

test('with BREVO_API_KEY, a paid order emails the download link through Brevo', async () => {
  const sent = [];
  const prev = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url === 'https://api.brevo.com/v3/smtp/email') { sent.push({ headers: init.headers, body: JSON.parse(init.body) }); return new Response('{"messageId":"x"}', { status: 201 }); }
    return prev(input, init);
  };
  try {
    env.BREVO_API_KEY = 'xkeysib-fake';
    env.EMAIL_FROM = 'Akmal <books@akmal.app>';
    sessionState.payment_status = 'paid';
    assert.equal((await signedEvent('checkout.session.completed', sessionState)).status, 200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].headers['api-key'], 'xkeysib-fake');
    assert.deepEqual(sent[0].body.sender, { name: 'Akmal', email: 'books@akmal.app' });
    assert.deepEqual(sent[0].body.to, [{ email: 'reader@example.com', name: 'Siti Aminah' }]);
    assert.equal(sent[0].body.replyTo.email, 'akmal@ukm.edu.my');
    assert.match(sent[0].body.textContent, /https:\/\/akmal\.app\/built-to-think\/thanks\/\?session_id=/);
    const o = await (await call('GET', `/order?session_id=${SID}`)).json();
    assert.equal(o.emailed, true);
  } finally { globalThis.fetch = prev; }
});

test('a paid two-book bundle session unlocks this book too', async () => {
  sessionState = { ...sessionState, payment_status: 'paid', metadata: { product: 'akmal-ebook-bundle' } };
  const o = await (await call('GET', `/order?session_id=${SID}`)).json();
  assert.equal(o.status, 'paid');
});
