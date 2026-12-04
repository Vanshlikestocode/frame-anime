// Mints a short-lived Decart client token after three cost caps pass:
// per-visitor session length (enforced by Decart through the token), per-IP sessions per hour, global seconds per day.
// The permanent DECART_API_KEY stays here; the browser only ever gets the client token.
import { createHash } from 'node:crypto';

export const MODEL = 'lucy-restyle-2';
const int = (v, d, lo, hi) => { const n = Number.parseInt(v ?? '', 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

const mem = new Map();
// Counter store: Upstash Redis (Vercel KV env names or Upstash's own) when configured.
// shortcut: in-memory counters only for local dev; a deploy without Redis refuses to mint (fails closed).
export function counterStore(env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    return async (key, by, ttl) => {
      const r = await fetch(`${url}/pipeline`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify([['INCRBY', key, by], ['EXPIRE', key, ttl]]),
      });
      if (!r.ok) throw new Error(`counter store ${r.status}`);
      const [first] = await r.json();
      if (first.error) throw new Error(first.error);
      return first.result;
    };
  }
  if (env.VERCEL) return null;
  return async (key, by, ttl) => {
    const now = Date.now();
    const e = mem.get(key)?.exp > now ? mem.get(key) : { n: 0, exp: now + ttl * 1000 };
    e.n += by; mem.set(key, e);
    return e.n;
  };
}

export async function mintDecartToken(env, seconds, origins) {
  const r = await fetch('https://api.decart.ai/v1/client/tokens', {
    method: 'POST',
    headers: { 'x-api-key': env.DECART_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      expiresIn: 10, // only long enough to connect; an open session keeps running after expiry
      allowedModels: [MODEL],
      ...(origins.length && { allowedOrigins: origins }),
      constraints: { realtime: { maxSessionDuration: seconds } },
    }),
  });
  if (!r.ok) throw new Error(`decart token ${r.status}`);
  return (await r.json()).apiKey;
}

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function handle(request, env, { mint = mintDecartToken, now = Date.now() } = {}) {
  // 200, not an error: no key is a normal setup (the page runs the on-device look) and shouldn't log console errors
  if (!env.DECART_API_KEY) return json({ fallback: 'no_key' });
  const origins = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origins.length && !origins.includes(request.headers.get('origin'))) return json({ fallback: 'forbidden' }, 403);
  const count = counterStore(env);
  if (!count) return json({ fallback: 'caps_unconfigured' }, 503);

  const seconds = int(env.SESSION_SECONDS, 60, 10, 600);
  const perHour = int(env.IP_SESSIONS_PER_HOUR, 3, 1, 100);
  const perDay = int(env.DAILY_SECONDS_CAP, 1200, 0, 1e6);
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  const ipHash = createHash('sha256').update(ip).digest('hex').slice(0, 20); // no raw IPs in the store
  const hour = Math.floor(now / 3600e3), day = new Date(now).toISOString().slice(0, 10);

  try {
    if (await count(`fa:ip:${ipHash}:${hour}`, 1, 3600) > perHour) {
      return json({ fallback: 'ip_limit', retryAfter: Math.ceil(((hour + 1) * 3600e3 - now) / 1000) }, 429);
    }
    // Charged double: a token can open more than one session in its 10 s window, so budget for that.
    if (await count(`fa:day:${day}`, 2 * seconds, 2 * 86400) > perDay) return json({ fallback: 'daily_cap' }, 429);
    return json({ apiKey: await mint(env, seconds, origins), model: MODEL, seconds });
  } catch (e) {
    console.error('token', e.message); // never the key
    return json({ fallback: 'upstream' }, 502);
  }
}

export const POST = (request) => handle(request, process.env);
