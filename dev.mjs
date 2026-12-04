// Local dev server: serves public/ and runs api/token.js the way Vercel would.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

try { process.loadEnvFile('.env.local'); } catch {}
const { POST } = await import('./api/token.js');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
const port = Number(process.env.PORT) || 5173;

http.createServer(async (req, res) => {
  if (req.url === '/api/token') {
    if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
    const r = await POST(new Request(`http://localhost:${port}/api/token`, {
      method: 'POST', headers: { origin: req.headers.origin || '', 'x-forwarded-for': req.socket.remoteAddress },
    }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(await r.text());
  }
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = join('public', path.endsWith('/') ? path + 'index.html' : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, '127.0.0.1', () => console.log(`frame-anime dev on http://localhost:${port}  (Decart key ${process.env.DECART_API_KEY ? 'found' : 'missing: on-device fallback'})`));
