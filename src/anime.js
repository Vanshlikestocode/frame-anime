// Real-time anime via Decart (loaded only when a frame first appears).
// The browser never sees the API key: /api/token hands out a short-lived client token after the cost caps pass.
import { createDecartClient, models } from '@decartai/sdk';

const PROMPT = 'Anime style, cel shading, clean ink line art, vivid flat colours';

export async function connectAnime(stream, onRemoteStream, onEnd) {
  const r = await fetch('/api/token', { method: 'POST' });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !body.apiKey) throw Object.assign(new Error('token'), { reason: body.fallback || 'error', retryAfter: body.retryAfter });
  const client = createDecartClient({ apiKey: body.apiKey });
  const rt = await client.realtime.connect(stream, {
    model: models.realtime(body.model),
    onRemoteStream,
    initialState: { prompt: { text: PROMPT, enhance: true } },
  });
  rt.on('sessionEnded', (e) => onEnd(e?.reason === 'insufficient_credits' ? 'daily_cap' : e?.reason === 'session_limit' ? 'busy' : 'error'));
  rt.on('error', () => onEnd('error'));
  rt.on('connectionChange', (s) => s === 'disconnected' && onEnd('error'));
  return { rt, seconds: body.seconds };
}
