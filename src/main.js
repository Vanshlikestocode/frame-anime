import { OneEuro, coverMap, toScreen, tipBox, boxCorners } from './geometry.js';
import { createRenderer } from './render.js';
import { loadHands } from './hands.js';

const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const testFrame = new URLSearchParams(location.search).has('testframe'); // fixed frame for automated checks without hands
const cam = $('cam'), animeVideo = $('anime'), canvas = $('stage');

// Decart lucy-restyle-2 input: 1280x704 at 25 fps (docs.platform.decart.ai, video restyling).
// Phones turn this into a portrait stream on their own.
const CAMERA = { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 704 }, frameRate: { ideal: 25 } };

let stream, draw, hands, handsFailed = false, lastVideoTime = -1;
let box = [0, 0, 0, 0], lastSeen = -1e9, show = 0, lastNow = 0;
let filters = [];
const makeFilters = () => { filters = [0, 1, 2, 3].map(() => reduced.matches ? new OneEuro(0.5, 0.006) : new OneEuro()); };
makeFilters();
reduced.addEventListener('change', makeFilters);

const anime = { state: 'idle', reason: null, rt: null, endsAt: 0, retryAfter: 0 };

// ---------- start ----------
$('start').addEventListener('click', start);
$('retry').addEventListener('click', start);

async function start() {
  for (const b of [$('start'), $('retry')]) { b.disabled = true; b.dataset.label ??= b.textContent; b.textContent = 'Starting camera…'; }
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'Insecure' });
    stream = await navigator.mediaDevices.getUserMedia({ video: CAMERA, audio: false });
  } catch (e) {
    return blocked(e.name);
  } finally {
    for (const b of [$('start'), $('retry')]) { b.disabled = false; b.textContent = b.dataset.label; }
  }
  cam.srcObject = stream;
  await cam.play().catch(() => {});
  try { draw = createRenderer(canvas); } catch { return blocked('NoWebGL'); }
  document.body.dataset.view = 'live';
  requestAnimationFrame(loop);
  loadHands().then((h) => { hands = h; }, (e) => { handsFailed = true; console.error(e); });
}

const BLOCKED = {
  NotAllowedError: ['The camera is blocked for this page.', 'On iPhone, tap aA in the address bar, then Website Settings, and set Camera to Allow. In Chrome, click the camera icon at the right of the address bar and allow it. Then try again.'],
  NotFoundError: ['No camera found.', 'Plug in or turn on a camera, then try again.'],
  OverconstrainedError: ['No camera found.', 'Plug in or turn on a camera, then try again.'],
  NotReadableError: ['The camera is busy.', 'Another app is using it. Close that app, then try again.'],
  Insecure: ['This link can\'t use the camera.', 'Cameras only work on secure (https) pages. Open the https link instead.'],
  NoWebGL: ['This browser can\'t draw the effect.', 'It needs WebGL. Try Safari or Chrome with hardware acceleration on.'],
};
function blocked(name) {
  stream?.getTracks().forEach((t) => t.stop());
  const [title, body] = BLOCKED[name] ?? ['The camera didn\'t start.', 'Something went wrong opening it. Try again, or reload the page.'];
  $('blockedTitle').textContent = title; $('blockedBody').textContent = body;
  document.body.dataset.view = 'blocked';
  requestAnimationFrame(() => $('retry').focus()); // after the finally{} re-enables it
}

// ---------- anime session ----------
async function startAnime() {
  anime.state = 'connecting';
  try {
    const { connectAnime } = await import('./anime.js');
    const pending = connectAnime(stream, (remote) => { animeVideo.srcObject = remote; animeVideo.play().catch(() => {}); }, endAnime);
    pending.then((s) => anime.state !== 'connecting' && anime.rt !== s.rt && s.rt.disconnect(), () => {}); // a late connect after timeout/leave must not keep billing
    const s = await Promise.race([pending, new Promise((_, reject) => setTimeout(() => reject(new Error('connect timeout')), 15000))]);
    if (anime.state !== 'connecting') return; // ended (page hidden) while connecting; the line above disconnects it
    anime.rt = s.rt; anime.state = 'live'; anime.endsAt = performance.now() + s.seconds * 1000;
  } catch (e) {
    anime.retryAfter = e.retryAfter || 0;
    endAnime(e.reason || 'error');
    if (!e.reason) console.error(e);
  }
}
function endAnime(reason) {
  if (anime.state === 'over') return;
  // Decart's own session cap usually ends the stream just before our timer does: that's a used-up turn, not a failure.
  if (reason === 'error' && anime.state === 'live' && performance.now() > anime.endsAt - 3000) reason = 'spent';
  anime.state = 'over'; anime.reason = reason;
  const rt = anime.rt; anime.rt = null;
  try { rt?.disconnect(); } catch {}
  animeVideo.srcObject = null;
}
// Leaving the page stops the paid stream; the per-visitor turn is then over.
document.addEventListener('visibilitychange', () => document.hidden && anime.state !== 'idle' && endAnime('left'));
addEventListener('pagehide', () => anime.state !== 'idle' && endAnime('left'));
// Back from the back/forward cache the camera is dead: start clean.
addEventListener('pageshow', (e) => e.persisted && location.reload());

// ---------- loop ----------
function loop(now) {
  requestAnimationFrame(loop);
  if (cam.readyState < 2 || !cam.videoWidth) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const cw = innerWidth, ch = innerHeight;
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  }
  const map = coverMap(cw, ch, cam.videoWidth, cam.videoHeight, true);
  const t = now / 1000;

  if (testFrame) { box = [cw * 0.2, ch * 0.25, cw * 0.8, ch * 0.7]; lastSeen = now; }
  else if (hands && cam.currentTime !== lastVideoTime) {
    lastVideoTime = cam.currentTime;
    const lm = hands.detectForVideo(cam, now).landmarks;
    if (lm.length === 2) {
      const tips = [lm[0][4], lm[0][8], lm[1][4], lm[1][8]].map((p) => toScreen(map, p.x, p.y)).map(([u, v]) => [u * cw, v * ch]);
      const raw = tipBox(tips);
      // Too small to be a frame (hands overlapping or far away): ignore.
      if ((raw[2] - raw[0]) > cw * 0.08 && (raw[3] - raw[1]) > ch * 0.06) {
        box = raw.map((x, i) => filters[i].filter(x, t));
        lastSeen = now;
      }
    }
  }

  const target = now - lastSeen < 250 ? 1 : 0; // short grace so a missed detection doesn't blink
  show = reduced.matches ? target : show + (target - show) * (1 - Math.exp(-(now - lastNow) / 110));
  if (show < 0.01 && !target) { show = 0; filters.forEach((f) => f.reset()); }
  lastNow = now;

  if (target && anime.state === 'idle') startAnime();
  if (anime.state === 'live' && now >= anime.endsAt) endAnime('spent');

  const animeReady = anime.state === 'live' && animeVideo.readyState >= 2 && animeVideo.videoWidth > 0;
  draw({
    cam, anime: animeReady ? animeVideo : null, map, dpr, show,
    quad: boxCorners(box).map(([x, y]) => [x / cw, y / ch]),
    mode: animeReady ? 1 : 2,
  });
  chip(now, target, animeReady);
}

// ---------- status chip ----------
const OVER = {
  no_key: ['', 'On-device cartoon filter, not AI. AI anime isn\'t switched on for this link yet.'],
  caps_unconfigured: ['', 'On-device cartoon filter, not AI. AI anime isn\'t switched on for this link yet.'],
  spent: ['warn', 'That was your AI anime minute. Come back later for another. On-device look for now.'],
  ip_limit: ['warn', 'You\'ve had your AI anime turns for this hour. Come back {later}. On-device look for now.'],
  daily_cap: ['warn', 'Today\'s AI anime minutes are all used. Come back tomorrow. On-device look for now.'],
  left: ['warn', 'AI anime stopped when you left the page. Reload for another turn.'],
  busy: ['warn', 'AI anime is busy right now (too many people at once). Reload in a minute to try again. On-device look for now.'],
  error: ['warn', 'The AI anime stream dropped. Showing the on-device look.'],
};
let chipKey = '';
function chip(now, framed, animeReady) {
  let tone = '', main, hint = framed ? '' : 'Make a frame with both hands: thumbs and index fingers.';
  if (handsFailed) { tone = 'warn'; main = 'Hand tracking didn\'t load. Check your connection and reload.'; hint = ''; }
  else if (!hands && !testFrame) { main = 'Loading hand tracking…'; hint = ''; }
  else if (anime.state === 'connecting' || (anime.state === 'live' && !animeReady)) main = 'Inking the AI anime…';
  else if (anime.state === 'live') {
    tone = 'live';
    const s = Math.max(0, Math.ceil((anime.endsAt - now) / 1000));
    main = `AI anime, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`;
  } else if (anime.state === 'over') {
    [tone, main] = OVER[anime.reason] ?? OVER.error;
    main = main.replace('{later}', anime.retryAfter ? `in about ${Math.ceil(anime.retryAfter / 60)} min` : 'later');
  } else { main = hint; hint = ''; }
  const key = tone + main + hint;
  if (key === chipKey) return;
  chipKey = key;
  $('chip').dataset.tone = tone;
  $('chipMain').textContent = main;
  $('chipHint').textContent = hint;
  $('chipHint').hidden = !hint;
}
