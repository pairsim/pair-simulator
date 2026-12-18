
/* ===== CORE: pure logic, no DOM. Tested by test/test.js ===== */
var PS = (function () {
'use strict';
var COMP = {A:'T', T:'A', C:'G', G:'C'};
var MAX_TEXT = 200 * 1024 * 1024;

/* Marker panel. Chromosome positions are from memory and UNVERIFIED: they are only
   used as a coordinate fallback when the rsID is absent; a wrong value fails safe (missing). */
var PANEL = [
  // core = shown to the user. The others are IrisPlex modifiers (eye model only). Positions: rs12913832/rs17822931/rs4988235/rs16891982 checked
  // against dbSNP; modifier positions verified on Ensembl GRCh37 and GRCh38 (2026-12-17).
  {rsid:'rs12913832', chr:'15', pos:{37:28365618, 38:28120472}, alleles:'AG', trait:'eye', core:true},
  {rsid:'rs17822931', chr:'16', pos:{37:48258198, 38:48224287}, alleles:'CT', trait:'earwax', core:true},
  {rsid:'rs4988235',  chr:'2',  pos:{37:136608646, 38:135851076}, alleles:'AG', trait:'lactose', core:true},
  {rsid:'rs1800407',  chr:'15', pos:{37:28230318, 38:27985172}, alleles:'CT', trait:'rs1800407'},
  {rsid:'rs12896399', chr:'14', pos:{37:92773663, 38:92307319}, alleles:'GT', trait:'rs12896399'},
  {rsid:'rs16891982', chr:'5',  pos:{37:33951693, 38:33951588}, alleles:'CG', trait:'rs16891982'},   // C/G palindrome: needs strand anchors
  {rsid:'rs1393350',  chr:'11', pos:{37:89011046, 38:89277878}, alleles:'AG', trait:'rs1393350'},
  {rsid:'rs12203592', chr:'6',  pos:{37:396321, 38:396321}, alleles:'CT', trait:'rs12203592'}
];
function isPalin(spec) { return COMP[spec.alleles[0]] === spec.alleles[1]; }

/* ---- base64url (chunked, no stack overflow, no typos) ---- */
function b64u(u8) {
  var s = '';
  for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) throw new Error('bad_b64');
  var s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  var bin = atob(s), out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ---- file container handling ---- */
async function inflate(u8, fmt, max) {
  var ds = new DecompressionStream(fmt);
  var reader = new Blob([u8]).stream().pipeThrough(ds).getReader();
  var chunks = [], total = 0;
  for (;;) {
    var r = await reader.read();
    if (r.done) break;
    total += r.value.length;
    if (total > max) throw new Error('too_large');
    chunks.push(r.value);
  }
  var out = new Uint8Array(total), o = 0;
  chunks.forEach(function (c) { out.set(c, o); o += c.length; });
  return out;
}
function zipFirstEntry(u8) {
  var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), e = -1;
  for (var i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  }
  if (e < 0) throw new Error('bad_zip');
  var count = dv.getUint16(e + 10, true), p = dv.getUint32(e + 16, true);
  if (count === 0xffff || p === 0xffffffff) throw new Error('zip64_unsupported');
  var best = null;
  for (var n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad_zip');
    var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    var nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    var lho = dv.getUint32(p + 42, true);
    var name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    if (!/\/$/.test(name) && !/^__MACOSX/.test(name) && (!best || /\.(txt|csv|tsv)$/i.test(name))) {
      best = {method: method, csize: csize, usize: usize, lho: lho, name: name};
      if (/\.(txt|csv|tsv)$/i.test(name)) break;
    }
    p += 46 + nl + el + cl;
  }
  if (!best) throw new Error('empty_zip');
  var lnl = dv.getUint16(best.lho + 26, true), lel = dv.getUint16(best.lho + 28, true);
  var start = best.lho + 30 + lnl + lel, data = u8.subarray(start, start + best.csize);
  if (best.usize > MAX_TEXT) throw new Error('too_large');
  if (best.method === 0) return Promise.resolve(data);
  if (best.method === 8) return inflate(data, 'deflate-raw', MAX_TEXT);
  throw new Error('zip_method');
}
async function bytesToText(u8) {
  if (u8.length > MAX_TEXT) throw new Error('too_large');
  if (u8[0] === 0x1f && u8[1] === 0x8b) u8 = await inflate(u8, 'gzip', MAX_TEXT);
  else if (u8[0] === 0x50 && u8[1] === 0x4b) u8 = await zipFirstEntry(u8);
  else if (u8[0] === 0x43 && u8[1] === 0x52 && u8[2] === 0x41 && u8[3] === 0x4d) throw new Error('unsupported_cram');
  var head = new TextDecoder().decode(u8.subarray(0, 64));
  if (/^##fileformat=VCF/i.test(head)) throw new Error('unsupported_vcf');
  return new TextDecoder('utf-8').decode(u8);
}

/* ---- raw-file parsing ---- */
function normChr(c) {
  c = String(c).replace(/^chr/i, '').toUpperCase();
  if (c === '23') return 'X'; if (c === '24') return 'Y'; if (c === '25') return 'XY'; if (c === '26' || c === 'M') return 'MT';
  return c;
}
function detectBuild(comments, vendor) {
  var t = comments.join('\n').toLowerCase(), m;
  if ((m = /grch\s*(3[78])/.exec(t))) return {build: +m[1], assumed: false};
  if ((m = /build\s*(?:version\s*)?(3[678])/.exec(t))) return {build: +m[1], assumed: false};
  if ((m = /\bhg(19|38)\b/.exec(t))) return {build: m[1] === '38' ? 38 : 37, assumed: false};
  // Known vendors default to GRCh37, flagged as assumed.
  return {build: vendor === 'unknown' ? 0 : 37, assumed: true};
}
function splitLine(line) {
  if (line.indexOf('\t') >= 0) return line.split('\t');
  if (line.indexOf(',') >= 0) return line.split(',').map(function (x) { return x.replace(/^\s*"|"\s*$/g, ''); });
  return line.trim().split(/\s+/);
}
function parseRaw(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  var lines = text.split(/\r?\n/), comments = [], hits = {}, rows = 0, dup = 0, vendor = 'unknown', sawHeader = null;
  var byRsid = {}; PANEL.forEach(function (s) { byRsid[s.rsid] = s; });
  var pending = []; // lines kept for the coordinate pass (only if some marker is not found by rsID)
  var five = false, quoted = false;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (!line) continue;
    if (line.charCodeAt(0) === 35) { // '#'
      if (comments.length < 300) comments.push(line);
      if (/23andme/i.test(line)) vendor = '23andme';
      else if (/ancestrydna|ancestry\.com/i.test(line)) vendor = 'ancestry';
      else if (/myheritage/i.test(line)) vendor = 'myheritage';
      continue;
    }
    if (line.charCodeAt(0) === 34 && vendor === 'unknown') { quoted = true; }
    var f = splitLine(line);
    if (/^"?rsid"?$/i.test(f[0])) { sawHeader = f.map(function (x) { return x.toLowerCase(); }); continue; }
    if (f.length < 4) continue;
    rows++;
    if (f.length === 5) five = true;
    var rs = f[0].toLowerCase(), spec = byRsid[rs];
    if (spec) {
      if (hits[rs]) { dup++; continue; }
      hits[rs] = {a: f.length >= 5 ? [f[3], f[4]] : [f[3].charAt(0), f[3].charAt(1)], len: f.length === 4 ? f[3].length : 2, chr: normChr(f[1]), pos: +f[2]};
    } else if (pending.length < 5000000 && /^\d+$/.test(f[2])) {
      // only keep rows that could match a panel coordinate in some build
      var c = normChr(f[1]);
      for (var k = 0; k < PANEL.length; k++) {
        var sp = PANEL[k];
        if (sp.chr === c && (+f[2] === sp.pos[37] || +f[2] === sp.pos[38])) { pending.push({spec: sp, f: f, c: c}); break; }
      }
    }
  }
  if (vendor === 'unknown') {
    if (sawHeader && sawHeader.indexOf('allele1') >= 0) vendor = 'ancestry';
    else if (quoted || (sawHeader && sawHeader.indexOf('result') >= 0)) vendor = 'myheritage';
    else if (rows > 0) vendor = five ? 'ancestry' : '23andme';
  }
  var b = detectBuild(comments, vendor);
  // Coordinate fallback: renamed probes. Only for markers not found by rsID, only if build is known.
  var coordUsed = 0;
  if (b.build === 37 || b.build === 38) {
    pending.forEach(function (p) {
      var sp = p.spec;
      if (hits[sp.rsid] || +p.f[2] !== sp.pos[b.build]) return;
      var f = p.f;
      hits[sp.rsid] = {a: f.length >= 5 ? [f[3], f[4]] : [f[3].charAt(0), f[3].charAt(1)], len: f.length === 4 ? f[3].length : 2, chr: p.c, pos: +f[2], viaCoord: true};
      coordUsed++;
    });
  }
  return {vendor: vendor, build: b.build, buildAssumed: b.assumed, rows: rows, duplicates: dup, coordUsed: coordUsed, hits: hits,
          warnings: (b.build === 36 ? ['build36'] : []).concat(rows === 0 ? ['no_rows'] : [])};
}

/* ---- genotype normalization (strand + palindromes) ---- */
function normGeno(spec, h) {
  if (!h) return {status: 'missing', reason: 'absent'};
  var a = h.a.map(function (x) { return String(x || '').toUpperCase(); });
  if (h.len < 2 && a[1] === '') return {status: 'missing', reason: 'haploid'};
  var ok = /^[ACGT]$/;
  if (!ok.test(a[0]) || !ok.test(a[1])) return {status: 'missing', reason: 'nocall_or_indel'};
  var al = spec.alleles.split(''), cp = al.map(function (x) { return COMP[x]; });
  var direct = a.every(function (x) { return al.indexOf(x) >= 0; });
  if (isPalin(spec)) return {status: 'palin', alleles: a}; // resolved later with strand context
  if (direct) return {status: 'ok', geno: a.slice().sort().join(''), flipped: false};
  if (a.every(function (x) { return cp.indexOf(x) >= 0; })) return {status: 'ok', geno: a.map(function (x) { return COMP[x]; }).sort().join(''), flipped: true};
  return {status: 'missing', reason: 'unexpected_alleles'};
}
function resolvePanel(parsed) {
  var res = {}, direct = 0, flipped = 0;
  PANEL.forEach(function (s) {
    var r = normGeno(s, parsed.hits[s.rsid]);
    res[s.rsid] = r;
    if (r.status === 'ok') { if (r.flipped) flipped++; else direct++; }
  });
  // Flank/anchor concordance: strand is known only if all non-palindromic anchors agree.
  var strand = direct >= 1 && flipped === 0 ? 'forward' : (flipped >= 1 && direct === 0 ? 'reverse' : 'unknown');
  PANEL.forEach(function (s) {
    var r = res[s.rsid];
    if (r.status !== 'palin') return;
    // Concordance rule: need >= 2 independent non-palindromic anchors that agree on strand.
    if (strand === 'unknown' || direct + flipped < 2) { res[s.rsid] = {status: 'missing', reason: 'palindromic_unresolved'}; return; }
    var al = s.alleles.split('');
    var seq = r.alleles.map(function (x) { return strand === 'reverse' ? COMP[x] : x; });
    if (!seq.every(function (x) { return al.indexOf(x) >= 0; })) { res[s.rsid] = {status: 'missing', reason: 'unexpected_alleles'}; return; }
    res[s.rsid] = {status: 'ok', geno: seq.sort().join(''), flipped: strand === 'reverse'};
  });
  return {markers: res, strand: strand};
}
function genosByTrait(resolved) {
  var out = {};
  PANEL.forEach(function (s) { var r = resolved.markers[s.rsid]; out[s.trait] = r.status === 'ok' ? r.geno : null; });
  return out;
}
function coverageBucket(g) {
  var core = PANEL.filter(function (x) { return x.core; }), n = core.filter(function (x) { return g[x.trait]; }).length;
  var pct = core.length ? 100 * n / core.length : 0;
  return pct < 50 ? '<50' : (pct <= 90 ? '50-90' : '>90');
}
async function analyzeBytes(u8) {
  var text = await bytesToText(u8), parsed = parseRaw(text);
  if (parsed.rows === 0) throw new Error('no_rows');
  var resolved = resolvePanel(parsed), g = genosByTrait(resolved);
  return {vendor: parsed.vendor, build: parsed.build, buildAssumed: parsed.buildAssumed, strand: resolved.strand,
          coordUsed: parsed.coordUsed, duplicates: parsed.duplicates, warnings: parsed.warnings, genos: g, bucket: coverageBucket(g)};
}

/* ---- Mendelian child odds (no conflict flags, ever) ---- */
function gametes(g) { var a = g.split(''); return a[0] === a[1] ? [[a[0], 1]] : [[a[0], .5], [a[1], .5]]; }
function childGenos(ga, gb) {
  var out = {};
  gametes(ga).forEach(function (x) { gametes(gb).forEach(function (y) {
    var k = [x[0], y[0]].sort().join(''); out[k] = (out[k] || 0) + x[1] * y[1];
  }); });
  return out;
}
function largestRemainder(obj, total) {
  var keys = Object.keys(obj), raw = keys.map(function (k) { return obj[k] * total; });
  var fl = raw.map(Math.floor), left = total - fl.reduce(function (a, b) { return a + b; }, 0);
  keys.map(function (k, i) { return [i, raw[i] - fl[i]]; }).sort(function (a, b) { return b[1] - a[1]; })
      .slice(0, left).forEach(function (p) { fl[p[0]]++; });
  var res = {}; keys.forEach(function (k, i) { res[k] = fl[i]; }); return res;
}
/* IrisPlex (Liu 2009 / Walsh 2011) multinomial logit as served by HIrisPlex-S. Coefficients cross-checked from two free sources and reproduced
   against 15 recorded webtool answers (test/fixtures). Counts are of the named PLUS-strand allele. Trained on Dutch Europeans. */
var IRIS = {alpha: {b: 2.575575265, i: 0.306416526}, snp: {
  rs12913832: {c: 'A', b: -5.385897557, i: -2.302942706}, rs1800407: {c: 'T', b: 1.330922472, i: 0.9785432025},
  rs12896399: {c: 'T', b: 0.7636299425, i: 0.2541024725}, rs16891982: {c: 'C', b: -1.529280117, i: -0.9342328224},
  rs1393350: {c: 'A', b: 0.4340394174, i: 0.2087410752}, rs12203592: {c: 'T', b: 0.653488393, i: 0.6457702022}}};
/* 1000 Genomes EUR frequency of the counted allele. A missing modifier is averaged over this, never set to 0
   (0 would silently assert a genotype, e.g. rs16891982 GG = European pigmentation). */
var IRIS_EUR = {rs1800407: .076, rs12896399: .43, rs16891982: .062, rs1393350: .244, rs12203592: .116};
function irisplex(n) { // n: {rsid: 0|1|2}
  var lb = IRIS.alpha.b, li = IRIS.alpha.i;
  for (var r in IRIS.snp) { lb += IRIS.snp[r].b * n[r]; li += IRIS.snp[r].i * n[r]; }
  var eb = Math.exp(lb), ei = Math.exp(li), d = 1 + eb + ei;
  return {blue: eb / d, intermediate: ei / d, brown: 1 / d};
}
function countDist(rsid, ga, gb) { // distribution of the child's count of the model allele
  var c = IRIS.snp[rsid].c;
  if (ga && gb) {
    var pa = ga.split('').filter(function (x) { return x === c; }).length / 2, pb = gb.split('').filter(function (x) { return x === c; }).length / 2;
    return [(1 - pa) * (1 - pb), pa * (1 - pb) + pb * (1 - pa), pa * pb];
  }
  var q = IRIS_EUR[rsid]; return [(1 - q) * (1 - q), 2 * q * (1 - q), q * q];
}
function irisMeasured(g) { // how many of the 6 IrisPlex markers are measured in one person's genotypes
  return Object.keys(IRIS.snp).filter(function (r) { return g[r === 'rs12913832' ? 'eye' : r]; }).length;
}
function eyeOdds(ga, gb) { // ga/gb: genos keyed by trait; HERC2 (key 'eye') is required in both
  if (!(ga.eye && gb.eye)) return null;
  var rs = Object.keys(IRIS.snp), dist = rs.map(function (r) { var k = r === 'rs12913832' ? 'eye' : r; return countDist(r, ga[k], gb[k]); });
  var out = {blue: 0, intermediate: 0, brown: 0};
  (function walk(i, w, n) {
    if (i === rs.length) { var o = irisplex(n); out.blue += w * o.blue; out.intermediate += w * o.intermediate; out.brown += w * o.brown; return; }
    for (var v = 0; v < 3; v++) if (dist[i][v] > 0) { n[rs[i]] = v; walk(i + 1, w * dist[i][v], n); }
  })(0, 1, {});
  return out;
}
function pairTraits(ga, gb) {
  var res = {};
  var eo = eyeOdds(ga, gb);
  if (eo) res.eye = largestRemainder({blue: eo.blue, 'green/hazel': eo.intermediate, brown: eo.brown}, 100);
  if (ga.earwax && gb.earwax) { // T allele = dry, recessive
    var ce = childGenos(ga.earwax, gb.earwax); res.earwax = largestRemainder({dry: ce.TT || 0, wet: 1 - (ce.TT || 0)}, 100);
  }
  if (ga.lactose && gb.lactose) { // A allele = persistence (common in European-ancestry; other variants exist)
    var cl = childGenos(ga.lactose, gb.lactose); res.lactose = largestRemainder({persistent: 1 - (cl.GG || 0), 'not persistent': cl.GG || 0}, 100);
  }
  return res;
}

/* ---- height: classic midparent regression in sex-reference z-scores. Constants UNVERIFIED. ---- */
var REF = {m: {mean: 175.4, sd: 7.4}, f: {mean: 161.7, sd: 7.0}}, H2 = 0.8;
function parseHeight(s) {
  s = String(s || '').trim().toLowerCase(); if (!s) return null;
  var m, cm;
  if ((m = /^(\d)\s*(?:'|ft|feet|\s)\s*(\d{1,2}(?:\.\d)?)\s*(?:"|in|inches)?$/.exec(s))) cm = (+m[1] * 12 + +m[2]) * 2.54;
  else if ((m = /^(\d)\s*(?:'|ft|feet)$/.exec(s))) cm = +m[1] * 30.48;
  else if ((m = /^(\d{3}(?:\.\d)?)\s*(?:cm)?$/.exec(s))) cm = +m[1];
  else return null;
  return cm >= 120 && cm <= 230 ? Math.round(cm * 10) / 10 : null;
}
function normInv(p) { // Acklam
  var a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.357751867269,-30.66479806614716,2.506628277459239],
      b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572],
      c=[-.007784894002430293,-.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783],
      d=[.007784695709041462,.3224671290700398,2.445134137142996,3.754408661907416], q, r;
  if (p < .02425) { q = Math.sqrt(-2*Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if (p > 1-.02425) { q = Math.sqrt(-2*Math.log(1-p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  q = p - .5; r = q*q;
  return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q/(((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
}
function childHeights(pa, pb) { // pa/pb: {cm, chart:'m'|'f'}; returns 100 quantile heights (cm) for sons and daughters
  var z = function (p) { var r = REF[p.chart]; return (p.cm - r.mean) / r.sd; };
  var zc = H2 * (z(pa) + z(pb)) / 2, zsd = Math.sqrt(1 - 0.5 * H2 * H2), out = {};
  ['m', 'f'].forEach(function (sx) {
    var r = REF[sx], q = [];
    for (var i = 0; i < 100; i++) q.push(r.mean + (zc + zsd * normInv((i + .5) / 100)) * r.sd);
    out[sx === 'm' ? 'sons' : 'daughters'] = q;
  });
  return out;
}

/* ---- share fragment: AES-GCM, key lives only in the #fragment ---- */
var SHARE_TTL_MS = 7 * 24 * 3600 * 1000, MAX_FRAG = 4096;
async function linkIdFor(token) {
  return b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(token))))).slice(0, 22);
}
async function makeShare(payload) {
  var key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt']);
  var iv = crypto.getRandomValues(new Uint8Array(12));
  var body = Object.assign({v: 1, exp: Date.now() + SHARE_TTL_MS}, payload);
  var ct = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: iv}, key, new TextEncoder().encode(JSON.stringify(body))));
  var raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  var token = b64u(crypto.getRandomValues(new Uint8Array(32)));   // revoke secret: never placed in the link
  var id = await linkIdFor(token);                                  // public id = hash of the secret, so nobody can pre-register it
  return {id: id, token: token, fragment: 'v1.' + b64u(iv) + '.' + b64u(ct) + '.' + b64u(raw), exp: body.exp};
}
function cleanName(s) { return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24); }
async function openShare(fragment) {
  if (typeof fragment !== 'string' || fragment.length > MAX_FRAG) throw new Error('bad_link');
  var p = fragment.replace(/^#/, '').split('.');
  if (p.length !== 4 || p[0] !== 'v1') throw new Error('bad_link');
  var iv = unb64u(p[1]), ct = unb64u(p[2]), raw = unb64u(p[3]);
  if (iv.length !== 12 || raw.length !== 32) throw new Error('bad_link');
  var key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']), pt;
  try { pt = await crypto.subtle.decrypt({name: 'AES-GCM', iv: iv}, key, ct); } catch (e) { throw new Error('bad_link'); }
  var o = JSON.parse(new TextDecoder().decode(pt));
  if (o.v !== 1 || typeof o.exp !== 'number') throw new Error('bad_link');
  if (Date.now() > o.exp) throw new Error('expired');
  var g = {};
  PANEL.forEach(function (s) {
    var v = o.g && o.g[s.trait];
    g[s.trait] = typeof v === 'string' && /^[ACGT]{2}$/.test(v) && v.split('').every(function (x) { return s.alleles.indexOf(x) >= 0; }) ? v : null;
  });
  var h = o.h && typeof o.h.cm === 'number' && o.h.cm >= 120 && o.h.cm <= 230 && (o.h.chart === 'm' || o.h.chart === 'f') ? {cm: o.h.cm, chart: o.h.chart} : null;
  return {name: cleanName(o.name), exp: o.exp, genos: g, height: h};
}

/* ---- funnel events: strict allowlist; anything else is dropped ---- */
var EVENTS = {
  page_view: {variant: ['A','B','C'], src: 'slug', ref_depth: 'depth'},
  tool_start: {mode: ['dna','height','both']},
  file_parsed: {vendor: ['23andme','ancestry','myheritage','unknown'], build: ['36','37','38','0'], ok: 'bool', coverage_bucket: ['<50','50-90','>90']},
  result_viewed: {}, share_clicked: {channel: ['copy','native','solo']}, guess_made: {}, link_opened: {ref_depth: 'depth'},
  half_entered: {}, compare_unlocked: {}, link_revoked: {},
  waitlist_signup: {gender_self_id: ['f','m','nb','undisclosed'], age_bucket: ['18-24','25-34','35-44','45+'], variant: ['A','B','C'], ref_depth: 'depth'}
};
function cleanEvent(name, props) {
  var spec = EVENTS[name]; if (!spec) return null;
  var out = {event: name};
  for (var k in spec) {
    var v = props ? props[k] : undefined, t = spec[k];
    if (v === undefined) continue;
    v = String(v);
    if (Array.isArray(t)) { if (t.indexOf(v) >= 0) out[k] = v; }
    else if (t === 'bool') { if (v === 'true' || v === 'false') out[k] = v === 'true'; }
    else if (t === 'depth') { if (/^[0-9]$/.test(v)) out[k] = +v; }
    else if (t === 'slug') { if (/^[a-z0-9_-]{1,20}$/.test(v)) out[k] = v; }
  }
  // Common keys: headline variant plus random anonymous tokens (never derived from DNA or traits).
  if (props) {
    if (['A', 'B', 'C'].indexOf(String(props.variant)) >= 0 && !out.variant) out.variant = String(props.variant);
    ['sid', 'share_id'].forEach(function (k) { if (typeof props[k] === 'string' && /^[A-Za-z0-9_-]{8,32}$/.test(props[k])) out[k] = props[k]; });
  }
  return out;
}

// Tiny synthetic file for the "Try a sample file" button. Not a real person; used to test the local parser in one tap.
var SAMPLE_TEXT = '# This data file generated by 23andMe (synthetic sample, not a real person)\n# build 37\n# rsid\tchromosome\tposition\tgenotype\n' +
  'rs12913832\t15\t28365618\tAG\nrs17822931\t16\t48258198\tCT\nrs4988235\t2\t136608646\tAG\nrs1800407\t15\t28230318\tCC\n' +
  'rs12896399\t14\t92773663\tGT\nrs16891982\t5\t33951693\tGG\nrs1393350\t11\t89011046\tGG\nrs12203592\t6\t396321\tCC\n';

return {SAMPLE_TEXT: SAMPLE_TEXT, PANEL: PANEL, b64u: b64u, unb64u: unb64u, bytesToText: bytesToText, parseRaw: parseRaw, normGeno: normGeno, resolvePanel: resolvePanel,
  analyzeBytes: analyzeBytes, childGenos: childGenos, pairTraits: pairTraits, largestRemainder: largestRemainder, parseHeight: parseHeight,
  childHeights: childHeights, normInv: normInv, irisplex: irisplex, irisMeasured: irisMeasured, eyeOdds: eyeOdds, EVENTS: EVENTS, linkIdFor: linkIdFor, makeShare: makeShare, openShare: openShare, cleanEvent: cleanEvent, coverageBucket: coverageBucket};
})();
