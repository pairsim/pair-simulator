/* Traits page UI. Builds DOM with textContent only. No network, no storage. */
(function () {
'use strict';
var L = TraitsLogic, state = {pinned: [], cards: null, A: null, B: null};
var $ = function (id) { return document.getElementById(id); };
function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function pct(x) { return (Math.round(x * 1000) / 10) + '%'; }
async function readFile(f) { return new Uint8Array(await f.arrayBuffer()); }
function height(inp, chart) { var cm = PS.parseHeight(inp.value); return cm ? {cm: cm, chart: chart} : null; }
async function run(bytesA, bytesB) {
  $('msg').textContent = 'Reading in your browser...';
  try {
    state.A = await L.analyze(bytesA); state.B = await L.analyze(bytesB);
    var ha = height($('ha'), $('sa').value), hb = height($('hb'), $('sb').value);
    state.cards = L.buildCards(state.A, state.B, ha && hb ? {a: ha, b: hb} : null);
    $('msg').textContent = 'Done. Nothing left this page.'; render();
  } catch (e) { $('msg').textContent = 'Could not read one of the files (' + e.message + '). Check it is a raw data download from 23andMe, AncestryDNA or MyHeritage.'; }
}
function bars(f1) {
  var wrap = el('div'), keys = Object.keys(f1), cols = ['#2f6f62', '#7a8f3a', '#6b4a2f', '#8a8f98'];
  var bar = el('div', 'bar'); keys.forEach(function (k, i) { if (f1[k] <= 0) return; var s = el('span', '', f1[k] >= .1 ? k : ''); s.style.width = (f1[k] * 100) + '%'; s.style.background = cols[i % 4]; s.title = k + ' ' + pct(f1[k]); bar.appendChild(s); });
  wrap.appendChild(bar); keys.forEach(function (k) { wrap.appendChild(el('div', 'small', k + ': ' + pct(f1[k]))); }); return wrap;
}
function table(rows) {
  var t = el('table'), h = el('tr'); ['person', 'rsID', 'gene', 'build', 'chr:pos', 'raw_call', 'strand', 'status'].forEach(function (x) { h.appendChild(el('th', '', x)); }); t.appendChild(h);
  rows.forEach(function (r) { var tr = el('tr'); [r.person, r.rsid, r.gene, 'GRCh' + r.build, r.chr + ':' + r.pos, r.raw_call || '-', r.strand_status, r.status].forEach(function (x) { tr.appendChild(el('td', '', String(x))); }); t.appendChild(tr); });
  return t;
}
function card(c, pinned) {
  var d = el('div', 'card' + (pinned ? ' pinned' : '')), h = el('h2', '', c.title);
  if (c.unverified.length) h.appendChild(el('span', 'badge', 'Unverified constant'));
  d.appendChild(h);
  var pin = el('button', 'ghost', pinned ? 'Unpin' : 'Pin to top'); pin.type = 'button'; pin.addEventListener('click', function () { state.pinned = L.togglePin(state.pinned, c.id); render(); }); d.appendChild(pin);
  d.appendChild(el('p', '', c.plain));
  if (c.status !== 'ok') d.appendChild(el('p', 'note', 'Not shown: ' + c.status + '.'));
  else {
    if (c.f1) { d.appendChild(el('div', 'small', c.f1Label)); d.appendChild(bars(c.f1)); }
    if (c.range) { d.appendChild(el('div', 'small', c.f1Label)); d.appendChild(el('p', '', 'Sons about ' + c.range.sons[0] + ' to ' + c.range.sons[1] + ' cm; daughters about ' + c.range.daughters[0] + ' to ' + c.range.daughters[1] + ' cm.')); }
    if (c.f2 !== null) d.appendChild(el('p', '', c.f2Label + ': ' + pct(c.f2)));
    else if (c.f2Label) d.appendChild(el('p', 'small', c.f2Label));
  }
  var dt = el('details'); dt.appendChild(el('summary', '', 'Show the work'));
  if (c.provenance.length) dt.appendChild(table(c.provenance));
  dt.appendChild(el('p', '', 'Model: ' + c.model));
  c.cross.forEach(function (x) { dt.appendChild(el('div', 'small', x)); });
  c.citations.forEach(function (x) { var p = el('div', 'small'); if (x.pmid) { var a = el('a', '', 'PMID ' + x.pmid); a.href = 'https://pubmed.ncbi.nlm.nih.gov/' + x.pmid + '/'; a.rel = 'noopener noreferrer'; p.appendChild(document.createTextNode(x.text + ' (')); p.appendChild(a); p.appendChild(document.createTextNode(')')); } else p.textContent = x.text; dt.appendChild(p); });
  c.unverified.forEach(function (u) { dt.appendChild(el('div', 'small', 'Unverified: ' + u)); });
  var cp = el('button', 'ghost', 'Copy method summary (for your own notes)'); cp.type = 'button';
  cp.addEventListener('click', function () { var txt = L.methodSummary([c], state.A, state.B); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { cp.textContent = 'Copied'; }, function () { var pre = el('pre', '', txt); dt.appendChild(pre); }); });
  dt.appendChild(cp); d.appendChild(dt); return d;
}
function render() {
  var out = $('out'); out.textContent = ''; if (!state.cards) return;
  out.appendChild(el('p', 'small', 'Pinned: ' + (state.pinned.length ? state.pinned.join(', ') : 'none yet (pick up to 3)')));
  L.orderCards(state.cards, state.pinned).forEach(function (c) { out.appendChild(card(c, state.pinned.indexOf(c.id) >= 0)); });
  var dr = el('details', 'card'); dr.appendChild(el('summary', '', 'Exploratory craniofacial loci: not included'));
  dr.appendChild(el('p', 'small', 'Face-shape genes are deliberately left out of this page. Association studies explain only a small fraction of facial shape and cannot predict a child\'s face.')); out.appendChild(dr);
}
$('go').addEventListener('click', async function () {
  if (!$('fa').files[0] || !$('fb').files[0]) { $('msg').textContent = 'Choose both files first.'; return; }
  await run(await readFile($('fa').files[0]), await readFile($('fb').files[0]));
});
$('sample').addEventListener('click', function () { var u = new TextEncoder().encode(PS.SAMPLE_TEXT); run(u, u); });
})();
