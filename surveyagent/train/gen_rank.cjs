// Examples for the machine that chooses the next control: node train/gen_rank.cjs [folder with cands_*.gz] -> data/rank.json
// A tenth of the websites is kept aside, so that the numbers are about sites it has never seen.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), X = path.join(__dirname, '..', 'extension', 'core'), DIR = process.argv[2] || path.join(__dirname, '..', 'data', 'm2w');
for (const f of ['world_words', 'world', 'wants', 'rank']) require(path.join(X, f + '.js'));
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const now = new Date(2023, 2, 1), train = [], dev = []; let steps = 0, cands = 0, multi = 0;
for (const f of fs.readdirSync(DIR).filter(f => /^cands_train/.test(f)).sort()) for (const line of zlib.gunzipSync(fs.readFileSync(path.join(DIR, f))).toString('utf8').split('\n')) { if (!line) continue; const r = JSON.parse(line), aside = hash(r.site) % 10 === 0, m = gbxMission(r.task, {now, langs: ['en']}), mem = gbxFreshMem();
  r.steps.forEach((s, k) => { if (!s.gold.length) { mem.n++; return; } steps++; cands += s.cands.length; const facts = gbxRankPage(m, s.cands, mem, ['en']), gold = new Set(s.gold);
    if (aside) dev.push({id: r.id, k, site: r.site, f: facts, y: s.gold, op: s.op});
    else { const rest = s.cands.map((c, i) => i).filter(i => !gold.has(i)), strong = rest.map(i => [facts[i].filter(x => /^(?:val:(?:exact|near|in)|task:(?:best|top3)|slot:(?:sure|good)|act|opt:has|date:(?:day|full)|searchbox|sub)/.test(x)).length + rnd() * 0.5, i]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(x => x[1]), some = new Set(strong); while (some.size < Math.min(rest.length, 12)) some.add(rest[Math.floor(rnd() * rest.length)]);
      for (const g of gold) train.push({f: facts[g], y: 1}); for (const i of some) train.push({f: facts[i], y: 0}); }
    gbxRankDone(m, mem, s.cands[s.gold[0]], s.op.toLowerCase(), s.value, s.cands); }); }
fs.writeFileSync(path.join(__dirname, '..', 'data', 'rank.json'), JSON.stringify({names: ['no', 'yes'], train, dev})); console.log(steps, 'steps,', (cands / steps).toFixed(0), 'controls a page,', train.length, 'examples,', dev.length, 'steps kept aside');
