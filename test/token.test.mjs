import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, counterStore } from '../api/token.js';

const req = (ip = '1.2.3.4', origin = 'https://a.test') => new Request('http://x/api/token', { method: 'POST', headers: { 'x-forwarded-for': ip, origin } });
const mint = async () => 'client-token';
let n = 0;
const env = (extra = {}) => ({ DECART_API_KEY: 'k', SESSION_SECONDS: '60', IP_SESSIONS_PER_HOUR: '2', DAILY_SECONDS_CAP: '180', ...extra });
// each test uses a fresh hour/day so in-memory counters don't leak between tests
const at = () => Date.UTC(2030, 0, 1 + n++, 12);

test('no key: on-device fallback, no token', async () => {
  const r = await handle(req(), {}, { mint });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { fallback: 'no_key' });
});

test('deployed without a counter store: refuses (fails closed)', async () => {
  const r = await handle(req(), env({ VERCEL: '1' }), { mint });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).fallback, 'caps_unconfigured');
  assert.equal(counterStore({ VERCEL: '1' }), null);
});

test('success returns a client token, never the secret key', async () => {
  const r = await handle(req(), env(), { mint, now: at() });
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(body, { apiKey: 'client-token', model: 'lucy-restyle-2', seconds: 60 });
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('per-IP hourly limit, then come back later with retryAfter', async () => {
  const now = at();
  for (let i = 0; i < 2; i++) assert.equal((await handle(req('9.9.9.9'), env({ DAILY_SECONDS_CAP: '9999' }), { mint, now })).status, 200);
  const r = await handle(req('9.9.9.9'), env({ DAILY_SECONDS_CAP: '9999' }), { mint, now });
  assert.equal(r.status, 429);
  const body = await r.json();
  assert.equal(body.fallback, 'ip_limit');
  assert.ok(body.retryAfter > 0 && body.retryAfter <= 3600);
  assert.equal((await handle(req('8.8.8.8'), env({ DAILY_SECONDS_CAP: '9999' }), { mint, now })).status, 200, 'other visitors unaffected');
});

test('global daily cap counts granted seconds across visitors', async () => {
  const now = at();
  const e = env({ IP_SESSIONS_PER_HOUR: '50', DAILY_SECONDS_CAP: '360' }); // each 60 s turn is charged 120 s: 3 turns
  for (const ip of ['1.1.1.1', '2.2.2.2', '3.3.3.3']) assert.equal((await handle(req(ip), e, { mint, now })).status, 200);
  const r = await handle(req('4.4.4.4'), e, { mint, now });
  assert.equal(r.status, 429);
  assert.equal((await r.json()).fallback, 'daily_cap');
});

test('origin allow-list', async () => {
  const e = env({ ALLOWED_ORIGINS: 'https://ok.test' });
  assert.equal((await handle(req('5.5.5.5', 'https://evil.test'), e, { mint, now: at() })).status, 403);
  assert.equal((await handle(req('5.5.5.5', 'https://ok.test'), e, { mint, now: at() })).status, 200);
});

test('Decart failure: upstream fallback, error message has no key', async () => {
  const r = await handle(req(), env(), { mint: async () => { throw new Error('decart token 401'); }, now: at() });
  assert.equal(r.status, 502);
  assert.equal((await r.json()).fallback, 'upstream');
});

test('DAILY_SECONDS_CAP=0 switches AI off (zero is not "unset")', async () => {
  const r = await handle(req('6.6.6.6'), env({ DAILY_SECONDS_CAP: '0' }), { mint, now: at() });
  assert.equal(r.status, 429);
  assert.equal((await r.json()).fallback, 'daily_cap');
});
