// Fetches coordinates, alleles and linked PubMed ids for every panel rsID from NCBI dbSNP and writes test/fixtures/ncbi-constants.json.
// Usage: node scripts/fetch-ncbi.js   (public read-only API, no key; only rsIDs are sent). Needs Node 18+.
const fs = require('fs'), path = require('path');
const RS = ['rs12913832', 'rs17822931', 'rs4988235', 'rs1800407', 'rs12896399', 'rs16891982', 'rs1393350', 'rs12203592', 'rs3827760', 'rs11803731'];
(async () => {
  const out = {fetched: new Date().toISOString().slice(0, 10), source: 'https://api.ncbi.nlm.nih.gov/variation/v0/refsnp/{id}', snps: {}};
  for (const rs of RS) {
    const j = await (await fetch('https://api.ncbi.nlm.nih.gov/variation/v0/refsnp/' + rs.slice(2))).json();
    const p = j.primary_snapshot_data, e = {citations: j.citations || [], placements: {}};
    for (const pl of p.placements_with_allele) {
      const asm = (pl.placement_annot.seq_id_traits_by_assembly || [])[0]; if (!asm || !/^GRCh3[78]/.test(asm.assembly_name)) continue; if (pl.placement_annot.seq_type !== "refseq_chromosome") continue;
      const build = asm.assembly_name.slice(4, 6); if (e.placements[build]) continue; const alleles = pl.alleles.map(a => a.allele.spdi), s0 = alleles[0];
      e.placements[build] = {seq_id: s0.seq_id, pos1: s0.position + 1, ref: s0.deleted_sequence, alleles: [...new Set(alleles.map(a => a.inserted_sequence))].sort()};
    }
    out.snps[rs] = e;
    await new Promise(r => setTimeout(r, 400));
  }
  fs.mkdirSync(path.join(__dirname, '..', 'test', 'fixtures'), {recursive: true});
  fs.writeFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'ncbi-constants.json'), JSON.stringify(out, null, 1));
  console.log(Object.entries(out.snps).map(([k, v]) => k + ' ' + JSON.stringify(Object.fromEntries(Object.entries(v.placements).map(([b, x]) => [b, x.pos1 + ':' + x.ref + '>' + x.alleles.join('/')])))).join('\n'));
})();
