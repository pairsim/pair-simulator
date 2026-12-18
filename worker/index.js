// Pair Simulator Worker. Stores NO traits, genotypes, heights, free text, IPs or link payloads.
// Routes: POST /events, POST /waitlist, POST /revoke, GET /revoke/:linkId
const TOKEN = /^[A-Za-z0-9_-]{8,32}$/, VARIANTS = ['A', 'B', 'C'], MAX_BODY = 2048, TTL = 7 * 24 * 3600, RETAIN = 365 * 24 * 3600;
const enums = (...v) => (x) => v.includes(x), depth = (x) => /^[0-9]$/.test(String(x)), slug = (x) => /^[a-z0-9_-]{1,20}$/.test(x);
const GENDER = enums('f', 'm', 'nb', 'undisclosed');
// Event allowlist. Keep in sync with PS.EVENTS in pair-simulator.html (test/test.js checks the names match).
export const EVENTS = {
  page_view: { src: slug, ref_depth: depth }, tool_start: { mode: enums('dna', 'height', 'both') },
  file_parsed: { vendor: enums('23andme', 'ancestry', 'myheritage', 'unknown'), build: enums('36', '37', '38', '0'), ok: (x) => typeof x === 'boolean', coverage_bucket: enums('<50', '50-90', '>90') },
  result_viewed: {}, share_clicked: { channel: enums('copy', 'native', 'solo') }, guess_made: {}, link_opened: { ref_depth: depth },
  half_entered: {}, compare_unlocked: {}, link_revoked: {},
  waitlist_signup: { gender_self_id: GENDER, age_bucket: enums('18-24', '25-34', '35-44', '45+'), ref_depth: depth },
};
const json = (o, s, h) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...h } });

const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function linkIdFor(token) { return b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))).slice(0, 22); }
export function cleanEvent(b) {
  const spec = b && EVENTS[b.event];
  if (!spec || !VARIANTS.includes(b.variant) || !TOKEN.test(b.sid || '')) return null;
  const out = { event: b.event, variant: b.variant, sid: b.sid, share_id: TOKEN.test(b.share_id || '') ? b.share_id : '' };
  for (const k in spec) if (b[k] !== undefined && spec[k](b[k])) out[k] = b[k]; // every other key is dropped
  return out;
}
export function cleanWaitlist(b) {
  const email = String((b && b.email) || '').trim().toLowerCase();
  if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/.test(email) || email.length > 254 || !VARIANTS.includes(b.variant)) return null;
  const city = /^[\p{L}][\p{L} .'-]{0,39}$/u.test(String(b.city || '').trim()) ? String(b.city).trim() : '';
  return { email, city, gender: GENDER(b.gender_self_id) ? b.gender_self_id : 'undisclosed', status: enums('single', 'partnered')(b.status) ? b.status : 'undisclosed', attribution: b.attribution === 'share' ? 'share' : 'seed', variant: b.variant, at: Date.now() };
}

export default {
  async fetch(req, env) {
    const origin = env.ALLOWED_ORIGIN || '*', cors = { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    try {
      // Rate limit (Workers Rate Limiting binding, wrangler.toml). The IP is only the counter key held by Cloudflare's limiter; this code never stores or logs it.
      if (env.LIMITER && !(await env.LIMITER.limit({ key: req.headers.get('cf-connecting-ip') || 'unknown' })).success) return json({ error: 'rate_limited' }, 429, cors);
      if (req.method === 'GET' && path.startsWith('/revoke/')) {
        const id = decodeURIComponent(path.slice(8));
        return TOKEN.test(id) ? json({ revoked: (await env.REVOKED.get('rv:' + id)) !== null }, 200, cors) : json({ error: 'bad_id' }, 400, cors);
      }
      if (req.method !== 'POST' || !['/events', '/waitlist', '/waitlist/delete', '/waitlist/export', '/revoke'].includes(path)) return json({ error: 'not_found' }, 404, cors);
      const text = await req.text();
      if (text.length > MAX_BODY) return json({ error: 'too_large' }, 413, cors);
      let b; try { b = JSON.parse(text); } catch { return json({ error: 'bad_json' }, 400, cors); }
      if (path === '/events') {
        const e = cleanEvent(b); if (!e) return json({ error: 'rejected' }, 400, cors);
        if (env.EVENTS) env.EVENTS.writeDataPoint({ indexes: [e.sid], blobs: [e.event, e.variant, e.share_id, e.src || '', e.mode || '', e.vendor || '', e.build || '', e.coverage_bucket || '', e.channel || '', e.gender_self_id || '', e.age_bucket || ''], doubles: [e.ref_depth ?? -1, e.ok === undefined ? -1 : +e.ok] });
        return json({ ok: true }, 202, cors);
      }
      if (path === '/waitlist') {
        const w = cleanWaitlist(b); if (!w) return json({ error: 'rejected' }, 400, cors);
        const key = 'wl:' + w.email;
        // Never overwrite: otherwise anyone could replace a stored entry (and its delete code) by signing up with someone else's email.
        if ((await env.WAITLIST.get(key)) !== null) return json({ ok: true, existing: true }, 200, cors);
        const code = b64u(crypto.getRandomValues(new Uint8Array(24)));   // shown once to the person; only its hash is stored
        w.del = await linkIdFor(code);
        await env.WAITLIST.put(key, JSON.stringify(w), { expirationTtl: RETAIN });   // entries expire after 12 months
        return json({ ok: true, deleteCode: code }, 201, cors);
      }
      if (path === '/waitlist/export') {
        const email = String((b && b.email) || '').trim().toLowerCase(), code = (b && b.code);
        if (email.length > 254 || typeof code !== 'string' || code.length > 64) return json({ error: 'forbidden' }, 403, cors);
        let rec = null; try { rec = JSON.parse(await env.WAITLIST.get('wl:' + email)); } catch { rec = null; }
        if (!rec || !rec.del || (await linkIdFor(code)) !== rec.del) return json({ error: 'forbidden' }, 403, cors);
        const { del, ...entry } = rec;   // everything we hold about this email, minus the code hash
        return json({ ok: true, entry }, 200, cors);
      }
      if (path === '/waitlist/delete') {
        const email = String((b && b.email) || '').trim().toLowerCase(), code = (b && b.code), key = 'wl:' + email;
        if (email.length > 254 || typeof code !== 'string' || code.length > 64) return json({ error: 'forbidden' }, 403, cors);
        let rec = null; try { rec = JSON.parse(await env.WAITLIST.get(key)); } catch { rec = null; }
        // Same answer for "no such entry" and "wrong code" so this cannot be used to test whether an email is signed up.
        if (!rec || !rec.del || (await linkIdFor(code)) !== rec.del) return json({ error: 'forbidden' }, 403, cors);
        await env.WAITLIST.delete(key);
        return json({ ok: true }, 200, cors);
      }
      // linkId must equal the first 22 chars of base64url(SHA-256(revokeToken)); the token never travels in the link.
      if (!TOKEN.test((b && b.linkId) || '') || typeof b.revokeToken !== 'string' || b.revokeToken.length > 64) return json({ error: 'bad_id' }, 400, cors);
      if ((await linkIdFor(b.revokeToken)) !== b.linkId) return json({ error: 'forbidden' }, 403, cors);
      await env.REVOKED.put('rv:' + b.linkId, '1', { expirationTtl: TTL }); // opaque token only; expires with the 7-day link
      return json({ ok: true }, 201, cors);
    } catch { return json({ error: 'server' }, 500, cors); }
  },
};
