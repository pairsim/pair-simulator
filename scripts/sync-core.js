// Copies the CORE script block of pair-simulator.html byte-for-byte into traits-core.js (the frozen page is never edited).
// test/traits.test.js fails if the two ever differ. Usage: node scripts/sync-core.js
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'pair-simulator.html'), 'utf8');
fs.writeFileSync(path.join(__dirname, '..', 'traits-core.js'), /<script id="core">([\s\S]*?)<\/script>/.exec(html)[1]);
console.log('traits-core.js written');
