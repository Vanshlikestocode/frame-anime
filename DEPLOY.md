# Frame Anime: key setup and deploy plan

Nothing here has been deployed or pushed. Each step marked **(needs your OK)** waits for you.

## 1. Your Decart key (you do this)

1. Make an account at platform.decart.ai and create an API key.
2. Keep the prepaid credit small (for example $10 to $20). That balance is the hard ceiling on spend, whatever else goes wrong.
3. Put the key in `frame-anime/.env.local` (the file is gitignored and never sent to the browser):
   ```
   DECART_API_KEY=your-key
   SESSION_SECONDS=15
   ```
   `SESSION_SECONDS=15` keeps the local test to 15 seconds ($0.15). Then tell me it's there; I won't open or print it. (No paid test has been run yet.)

## 2. Local test with the key (I do this once the key is in place)

Headless Chrome with a fake camera and the fixed test frame: the token is minted, Decart connects, its stream shows inside the frame, the timer counts down, and the page switches to the on-device look when the session ends. Cost: one session of `SESSION_SECONDS`.

## 3. Deploy to Vercel **(needs your OK)**

- New Vercel project `frame-anime`, separate from `ascii-bouquet`, using `npx --yes vercel@68.0.0`. Vercel runs `npm run build` and serves `public/` plus the `api/token` function.
- Add **Upstash Redis** (free tier, Vercel Marketplace) to the project. It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which the per-IP and daily caps need. Without them, the live site refuses to mint tokens and every visitor gets the on-device look (it fails closed).
- Environment variables (you type the key yourself, in the Vercel dashboard or with `vercel env add DECART_API_KEY`):

  | Variable | Value | Why |
  |---|---|---|
  | `DECART_API_KEY` | your key | server only |
  | `SESSION_SECONDS` | `60` | one visitor's AI turn |
  | `IP_SESSIONS_PER_HOUR` | `3` | turns per IP per hour |
  | `DAILY_SECONDS_CAP` | `1200` | daily budget, all visitors together; each 60 s turn is charged 120 s, so 10 turns |
  | `ALLOWED_ORIGINS` | `https://frame-anime.vercel.app` | tokens only for this site, enforced by us and by Decart |

- After the deploy: rerun the browser checks against the live URL, then you try it on the iPhone 14 Pro.

## 4. Push to GitHub **(needs your OK)**

Not done yet. Commits get no co-author lines.

## Cost caps and what they bound

Model: `lucy-restyle-2`, $0.01 per second of generation.

| Cap | Where it is enforced | Worst case at the defaults |
|---|---|---|
| Per visitor: 60 s per token | Decart, via the token's `maxSessionDuration`; the page also disconnects at 0:00 and when the tab is hidden | $0.60 per turn |
| Per IP: 3 turns per hour | `api/token.js`, Redis counter keyed by a hash of the IP | $1.80 per IP per hour |
| Global: 1200 budget-seconds per UTC day (each turn charged double) | `api/token.js`, Redis counter | $6 per day for 10 normal turns; $12 if every token is reused once |
| Absolute | your prepaid Decart balance | whatever you load |

The AI stream only starts when a visitor first makes a frame, not when they open the page. When a cap is hit, the page says so ("come back later", "come back in about N min", or "come back tomorrow") and keeps working with the on-device look.

**Remaining risk:** a client token lives 10 seconds. A scripted attacker could open more than one session with one token in that window. The daily counter charges every token double to cover one reuse; anything beyond that is bounded by Decart's account concurrency limit, your prepaid balance and a spend limit in Decart's dashboard, which is why both matter.
