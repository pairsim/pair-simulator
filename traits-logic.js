/* Traits page logic. Pure functions on top of PS (traits-core.js, a byte copy of pair-simulator.html's core). No network, no storage. */
var TraitsLogic = (function (PS) {
'use strict';
// Two extra single-marker traits. Both are A/T so they are palindromic: they are accepted only when >= 2 non-palindromic anchors agree on strand.
if (!PS.PANEL.some(function (s) { return s.rsid === 'rs3827760'; })) {
  PS.PANEL.push({rsid: 'rs3827760', chr: '2', pos: {37: 109513601, 38: 108897145}, alleles: 'AG', trait: 'hairthick'},
                {rsid: 'rs11803731', chr: '1', pos: {37: 152083325, 38: 152110849}, alleles: 'AT', trait: 'haircurl'});
}
// 1000 Genomes EUR frequency of the counted allele; must equal IRIS_EUR in the core (tested).
var EUR = {rs1800407: .076, rs12896399: .43, rs16891982: .062, rs1393350: .244, rs12203592: .116};
var IRIS_COUNTED = {rs12913832: 'A', rs1800407: 'T', rs12896399: 'T', rs16891982: 'C', rs1393350: 'A', rs12203592: 'T'};
var GENE = {rs12913832: 'HERC2', rs1800407: 'OCA2', rs12896399: 'SLC24A4', rs16891982: 'SLC45A2', rs1393350: 'TYR', rs12203592: 'IRF4', rs17822931: 'ABCC11', rs4988235: 'MCM6/LCT', rs3827760: 'EDAR', rs11803731: 'TCHH'};
// PMIDs below were each checked against NCBI PubMed (title read) on 2026-12-18. null = could not be found/verified.
var CITE = {
  eye: [{pmid: 17952075, text: 'Sulem 2007, Nat Genet: hair, eye and skin pigmentation in Europeans'}, {pmid: null, text: 'IrisPlex (Walsh 2011) and Liu 2009: PubMed id not verified'}],
  earwax: [{pmid: 16444273, text: 'Yoshiura 2006, Nat Genet: ABCC11 538G>A (rs17822931); A/A = dry, G/A and G/G = wet. ABCC11 is read on the opposite strand, so on the plus-strand letters this page uses, T = dry (dbSNP reference allele is C, matching the paper\'s 538G). Direction checked 2026-12-18.'}],
  lactose: [{pmid: 11788828, text: 'Enattah 2002, Nat Genet: variant associated with adult-type hypolactasia (European; other variants exist elsewhere)'}],
  hairthick: [{pmid: 23415220, text: 'Kamberov 2013, Cell: EDAR 370A variant and hair/other traits (mouse model)'}],
  haircurl: [{pmid: 19896111, text: 'Medland 2009, Am J Hum Genet: TCHH variants and straight hair in Europeans'}],
  height: [{pmid: null, text: 'Midparent regression (Galton/Tanner style); reference means, SDs and h2 are not verified against a primary source'}]
};
var TRAITS = [
  {id: 'eye', title: 'Eye colour', kind: 'polygenic', markers: ['rs12913832', 'rs1800407', 'rs12896399', 'rs16891982', 'rs1393350', 'rs12203592'], unverified: [],
   plain: 'Mostly one switch near HERC2 (rs12913832) that controls how much pigment OCA2 makes, plus five smaller modifiers. Odds come from the published IrisPlex model, which was trained on Dutch/European samples. Linkage note: OCA2 and HERC2 sit next to each other on chromosome 15.',
   model: 'Multinomial logit (blue / intermediate / brown) over allele counts of 6 SNPs. Child count distributions come from the two parents\' gametes; probabilities are averaged over all count combinations.'},
  {id: 'earwax', title: 'Earwax type', kind: 'recessive', markers: ['rs17822931'], allele: {risk: 'T', label: 'dry'}, unverified: [],
   plain: 'One letter in ABCC11. Two copies of the T allele give dry earwax; one copy makes you a carrier who still has wet earwax.',
   model: 'Single locus, recessive. Mendelian cross of parental gametes.'},
  {id: 'lactose', title: 'Milk digestion (adult)', kind: 'recessive', markers: ['rs4988235'], allele: {risk: 'G', label: 'not persistent'}, unverified: ['allele direction not re-checked against the paper text in this build', 'covers the common European variant only'],
   plain: 'One letter near the lactase gene. Having an A allele usually keeps lactase on in adulthood in people of European ancestry. Other variants exist in other populations and are not covered here.',
   model: 'Single locus, A (persistence) dominant over G. Mendelian cross.'},
  {id: 'hairthick', title: 'Hair thickness (EDAR)', kind: 'additive', markers: ['rs3827760'], allele: {risk: 'G', label: 'thicker-hair variant'}, unverified: ['which allele is the thicker-hair one is not verified', 'palindromic A/T-type marker rules do not apply here but the effect size is small'],
   plain: 'The EDAR 370A variant is common in East Asian ancestry and rare elsewhere. It is associated with thicker hair shafts. Association only; it explains a small part of hair thickness.',
   model: 'Single locus, additive. Shows the chance the child has at least one copy of the associated allele.'},
  {id: 'haircurl', title: 'Hair curl (TCHH)', kind: 'additive', markers: ['rs11803731'], allele: {risk: 'T', label: 'straighter-hair variant'}, unverified: ['which allele is the straighter-hair one is not verified'],
   plain: 'A variant in TCHH is associated with straighter hair in Europeans. Association only; hair curl depends on many genes.',
   model: 'Single locus, additive. Shows the chance the child has at least one copy of the associated allele.'},
  {id: 'height', title: 'Height range', kind: 'polygenic', markers: [], unverified: ['reference means, SDs and heritability are not verified against a primary source'],
   plain: 'Uses the two parents\' heights, not DNA. Children tend to land between the parents and the population average.',
   model: 'Midparent regression in sex-specific z-scores with residual SD; shown as the 10th to 90th percentile range.'}
];
function spec(rsid) { return PS.PANEL.filter(function (s) { return s.rsid === rsid; })[0]; }

/* ---- analysis: parse and resolve with the core's own rules, keep per-marker status for the audit table ---- */
async function analyze(u8) {
  var text = await PS.bytesToText(u8), parsed = PS.parseRaw(text);
  if (parsed.rows === 0) throw new Error('no_rows');
  var res = PS.resolvePanel(parsed), genos = {}, markers = {};
  PS.PANEL.forEach(function (s) {
    var r = res.markers[s.rsid], h = parsed.hits[s.rsid];
    genos[s.trait] = r.status === 'ok' ? r.geno : null;
    markers[s.rsid] = {rsid: s.rsid, gene: GENE[s.rsid] || '', build: parsed.build, chr: s.chr, pos: s.pos[parsed.build] || s.pos[37],
      raw_call: h ? h.a.join('') : '', strand_status: r.status === 'ok' ? (r.flipped ? 'flipped' : 'forward') : 'n/a',
      status: r.status === 'ok' ? 'measured' : (r.reason === 'palindromic_unresolved' ? 'rejected_palindrome' : 'missing'), reason: r.reason || ''};
  });
  return {vendor: parsed.vendor, build: parsed.build, buildAssumed: parsed.buildAssumed, strand: res.strand, genos: genos, markers: markers};
}

/* ---- probabilities ---- */
function pct(x) { return Math.round(x * 1000) / 10; }
function singleLocus(ga, gb, risk) { // child distribution of the number of copies of the risk allele
  var cg = PS.childGenos(ga, gb), d = [0, 0, 0];
  Object.keys(cg).forEach(function (k) { d[k.split('').filter(function (x) { return x === risk; }).length] += cg[k]; });
  return {cross: cg, dist: d};
}
function markerDist(rsid, ga, gb) { // child's count of the counted allele; marginalised over EUR frequency when either parent is unmeasured
  var c = IRIS_COUNTED[rsid];
  if (ga && gb) {
    var pa = ga.split('').filter(function (x) { return x === c; }).length / 2, pb = gb.split('').filter(function (x) { return x === c; }).length / 2;
    return {dist: [(1 - pa) * (1 - pb), pa * (1 - pb) + pb * (1 - pa), pa * pb], marginalised: false};
  }
  var q = EUR[rsid]; return {dist: [(1 - q) * (1 - q), 2 * q * (1 - q), q * q], marginalised: true, freq: q};
}
function keyOf(rsid) { return rsid === 'rs12913832' ? 'eye' : rsid; }

/* ---- cards ---- */
function buildCards(A, B, heights) {
  var cards = [], ga = A.genos, gb = B.genos;
  TRAITS.forEach(function (t) {
    var c = {id: t.id, title: t.title, kind: t.kind, plain: t.plain, model: t.model, unverified: t.unverified.slice(), citations: CITE[t.id], f1: null, f2: null, f1Label: '', f2Label: '', status: 'ok', cross: [], marginal: [], provenance: []};
    t.markers.forEach(function (r) { [['you', A], ['partner', B]].forEach(function (p) { var m = p[1].markers[r]; c.provenance.push(Object.assign({person: p[0]}, m)); }); });
    if (t.id === 'eye') {
      var eo = PS.pairTraits(ga, gb).eye;
      if (!eo) { c.status = 'needs HERC2 (rs12913832) measured in both people'; }
      else {
        c.f1 = {blue: eo.blue / 100, 'green/hazel': eo['green/hazel'] / 100, brown: eo.brown / 100}; c.f1Label = 'Chance of each eye colour for a child';
        t.markers.forEach(function (r) { var d = markerDist(r, ga[keyOf(r)], gb[keyOf(r)]); c.marginal.push({rsid: r, gene: GENE[r], marginalised: d.marginalised, freq: d.freq, dist: d.dist});
          c.cross.push(r + ' (' + GENE[r] + '): child copies of ' + IRIS_COUNTED[r] + ' = 0: ' + pct(d.dist[0]) + '%, 1: ' + pct(d.dist[1]) + '%, 2: ' + pct(d.dist[2]) + '%' + (d.marginalised ? ' [averaged over population frequency ' + d.freq + ']' : '')); });
      }
    } else if (t.kind === 'recessive' || t.kind === 'additive') {
      var a = ga[t.id], b = gb[t.id];
      if (!(a && b)) { c.status = 'needs this marker measured in both people'; }
      else {
        var s = singleLocus(a, b, t.allele.risk);
        c.cross.push('Parent gametes -> child genotypes: ' + Object.keys(s.cross).sort().map(function (k) { return k + ' ' + pct(s.cross[k]) + '%'; }).join(', '));
        if (t.kind === 'recessive') {
          c.f1 = t.id === 'lactose' ? {persistent: 1 - s.dist[2], 'not persistent': s.dist[2]} : {dry: s.dist[2], wet: 1 - s.dist[2]};
          c.f1Label = 'Chance of each type for a child'; c.f2 = s.dist[1]; c.f2Label = 'Chance the child is a carrier (one copy of the ' + t.allele.label + ' allele, trait not shown)';
        } else { c.f1 = {}; c.f1['has at least one ' + t.allele.label + ' allele'] = 1 - s.dist[0]; c.f1['has none'] = s.dist[0]; c.f1Label = 'Chance for a child'; c.f2Label = 'No carrier figure: this is an additive association, not a hidden recessive.'; }
      }
    } else if (t.id === 'height') {
      if (!(heights && heights.a && heights.b)) { c.status = 'add both heights to see this'; }
      else { var ch = PS.childHeights({cm: heights.a.cm, chart: heights.a.chart}, {cm: heights.b.cm, chart: heights.b.chart}), q = function (arr, p) { return Math.round(arr[Math.round(p * 99)]); };
        c.f1 = null; c.range = {sons: [q(ch.sons, .1), q(ch.sons, .9)], daughters: [q(ch.daughters, .1), q(ch.daughters, .9)]}; c.f1Label = 'Likely adult height range (cm, 10th to 90th percentile)';
        c.cross.push('Midparent z-score mixed with heritability, then residual SD per sex. No DNA used.'); }
    }
    if (t.kind === 'polygenic') c.f2Label = 'No carrier figure: this trait has no single hidden allele.';
    cards.push(c);
  });
  return cards;
}

/* ---- pinning ---- */
function togglePin(pinned, id) { var i = pinned.indexOf(id); if (i >= 0) return pinned.filter(function (x) { return x !== id; }); return pinned.length >= 3 ? pinned.slice() : pinned.concat([id]); }
function orderCards(cards, pinned) { var by = {}; cards.forEach(function (c) { by[c.id] = c; }); return pinned.filter(function (id) { return by[id]; }).map(function (id) { return by[id]; }).concat(cards.filter(function (c) { return pinned.indexOf(c.id) < 0; })); }

/* ---- method summary: describes the method only. No genotypes, raw calls, odds, file lines or names. ---- */
function methodSummary(cards, A, B) {
  var L = ['# Method summary (Pair Simulator traits page)', '', 'Generated locally. Contains no genotypes, raw calls, odds or file lines. For your own notes.', '',
    'Files: person A ' + A.vendor + ' build ' + A.build + (A.buildAssumed ? ' (assumed)' : '') + '; person B ' + B.vendor + ' build ' + B.build + (B.buildAssumed ? ' (assumed)' : '') + '.',
    'Rules: palindromic SNPs are accepted only when 2 or more non-palindromic markers agree on strand; indels, no-calls and haploid calls count as missing.', ''];
  cards.forEach(function (c) {
    L.push('## ' + c.title, 'Model: ' + c.model, 'Scope: ' + c.plain);
    var ids = {}; c.provenance.forEach(function (p) { ids[p.rsid] = ids[p.rsid] || {g: p.gene, chr: p.chr, pos: p.pos, st: []}; ids[p.rsid].st.push(p.person + ': ' + p.status); });
    Object.keys(ids).forEach(function (r) { L.push('- ' + r + ' (' + ids[r].g + ') chr' + ids[r].chr + ':' + ids[r].pos + ' | ' + ids[r].st.join('; ')); });
    c.marginal.filter(function (m) { return m.marginalised; }).forEach(function (m) { L.push('- ' + m.rsid + ' unmeasured in at least one person: averaged over population frequency ' + m.freq + ' (1000 Genomes European), not set to zero.'); });
    c.citations.forEach(function (x) { L.push('- Source: ' + x.text + (x.pmid ? ' (PMID ' + x.pmid + ')' : '')); });
    if (c.unverified.length) L.push('- UNVERIFIED CONSTANT: ' + c.unverified.join('; '));
    L.push('');
  });
  return L.join('\n');
}
return {TRAITS: TRAITS, EUR: EUR, IRIS_COUNTED: IRIS_COUNTED, CITE: CITE, analyze: analyze, buildCards: buildCards, singleLocus: singleLocus, markerDist: markerDist, togglePin: togglePin, orderCards: orderCards, methodSummary: methodSummary};
})(PS);
