# Pair Simulator

A single-file web tool: two people each load a raw DNA file (23andMe, AncestryDNA or MyHeritage) and see the odds of what they could pass on (eye colour, earwax type, milk digestion, height). It is a curiosity tool, not medical advice.

## Privacy, stated precisely
- The raw DNA file is read in your browser and never uploaded.
- Sharing creates a link whose `#fragment` holds an AES-GCM encrypted copy of the sender's derived result and the key. Fragments are not sent to servers. Anyone who has the full link can open that result, so send it only to the person you mean.
- Revoking a link stops it opening on this page. It cannot un-share a link someone already copied.
- Optional analytics, the waitlist and link revocation use the Worker named in the `ps-api` meta tag (empty means nothing is sent). When on, the Worker accepts only an allowlist of event names plus random anonymous tokens, and never stores traits, genotypes, heights or free text.

Operated by pairsim. Report security issues privately through this repository's Security tab (see `SECURITY.md`).

## Run
Open `pair-simulator.html` in a browser. Sharing needs https (or localhost).

## Test
`node test/test.js` (Node 20+). Covers the file parsers, strand handling, IrisPlex model, share encryption and the Worker.

## Science notes
- Eye-colour odds use the published IrisPlex model (trained on Dutch Europeans); coefficients were cross-checked against two open sources and 15 recorded webtool outputs in `test/fixtures`.
- Height uses the classic midparent regression with US reference averages.
- All odds are estimates and depend on ancestry.

See `PRECOMMIT.md` for the pass/fail rule written before the first test. `worker/` holds the optional Cloudflare Worker (not deployed by default).

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). You can read, run and study it and use it for noncommercial purposes; building a competing commercial product from it is not permitted. For other uses, open an issue.
