# Deploy the Worker (do these in order)

Run from `worker/`. You log in yourself; no tokens go in files.

1. `npx wrangler@4 login` (opens a browser; use Wrangler 4 on Node < 22.19) and `npx wrangler logout` when finished.
2. `npx wrangler kv namespace create WAITLIST` and `npx wrangler kv namespace create REVOKED`. Paste each printed id into `wrangler.toml`.
3. Set `ALLOWED_ORIGIN` in `wrangler.toml` to `https://pairsim.github.io` (no path, no trailing slash).
4. Analytics Engine: in the dashboard, Workers and Pages, Analytics Engine, enable it once for the account. The dataset `pair_simulator_events` is created on first write.
5. `npx wrangler deploy`. Note the `*.workers.dev` URL.
6. Rate limit: already in `wrangler.toml` as a Workers Rate Limiting binding (`LIMITER`, 30 requests per 60 s per client IP, all routes). WAF rate-limit rules are not used because they need a domain on Cloudflare. The limiter is per-location and approximate; check it with a burst of requests after deploying (about 30 pass, the rest return 429). Allow a minute after each deploy for it to take effect.
7. Check from your own machine: `POST /events` with `{"event":"page_view"}` returns 2xx; a bad event name returns 4xx; CORS rejects another origin.
8. Only then set `<meta name="ps-api" content="https://YOUR-WORKER.workers.dev">` in `pair-simulator.html`, run `node test/test.js`, push.
9. Private 5-couple test first, then the public link.
