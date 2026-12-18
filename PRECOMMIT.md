# Pre-commitment: Pair Simulator 72h test

Date locked: 2026-12-17. Written before any traffic or results. Do not edit thresholds after launch; if they change, create a new dated file.

## Pass (all required)
- At least **400 seed signups** (waitlist signups with attribution `seed`).
- Female share among **share-driven** signups (attribution `share`) **>= 40%**, with **n >= 100**.
- Female share among **all** signups **>= 45%**.
- **K >= 0.5** at 72h, where K = share-driven signups / seed signups for the seed cohort. The **80% lower bound must be >= 0.35**.

## Fail (any one)
- K < 0.3.
- Female share among share-driven signups < 33%.
- Fewer than 5% of `result_viewed` events are followed by `share_clicked`.

## Early stop
- After **200 seeds**: stop if the share rate is **< 3%** or the female share is **< 25%**.

## Rules
- No copy changes mid-test. The three headline variants (A/B/C) run at the same time.
- Gender is self-reported at waitlist signup only (`f`, `m`, `nb`, `undisclosed`). `undisclosed` counts in the denominator.
- No ad spend before the free seed phase is finished. Nothing posted until the exact text has been shown and approved.
- The server stores no traits, genotypes, heights or free text. Only the fields in `worker/index.js`.
- Seed for 48h, then observe that cohort for the full 72h.

## Amendment 2026-12-17 (still before launch; thresholds above unchanged)
- Also report, with no pass/fail bar: the share of waitlist signups who self-report `single` vs `partnered` (the dating app targets singles; couples may dominate shares), and signups by `src` tag, with the founder's personal-network seeds analysed separately from cold seeds.
