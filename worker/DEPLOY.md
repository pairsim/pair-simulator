# Deploy the Worker (do these in order)

Run from `worker/`. You log in yourself; no tokens go in files.

1. `npx wrangler login` (opens a browser).
2. `npx wrangler kv namespace create WAITLIST` and `npx wrangler kv namespace create REVOKED`. Paste each printed id into `wrangler.toml`.
3. Set `ALLOWED_ORIGIN` in `wrangler.toml` to `https://pairsim.github.io` (no path, no trailing slash).
4. Analytics Engine: in the dashboard, Workers and Pages, Analytics Engine, enable it once for the account. The dataset `pair_simulator_events` is created on first write.
5. `npx wrangler deploy`. Note the `*.workers.dev` URL.
6. Rate limit BEFORE sharing the page: dashboard, Security, WAF, Rate limiting rules. Match URI path in (`/events`, `/waitlist`, `/revoke`), 30 requests per 1 minute per IP, action Block. (Free plan allows one rule with a 10-second period; if 1 minute is not offered, use the closest option.)
7. Check from your own machine: `POST /events` with `{"event":"page_view"}` returns 2xx; a bad event name returns 4xx; CORS rejects another origin.
8. Only then set `<meta name="ps-api" content="https://YOUR-WORKER.workers.dev">` in `pair-simulator.html`, run `node test/test.js`, push.
9. Private 5-couple test first, then the public link.
