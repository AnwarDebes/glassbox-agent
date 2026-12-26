// How often is the control that a person used next the one the list names first? Runs the extension's own code over recorded pages.
//   node train/rank/measure.cjs <list.js> <folder with cands_*.gz>[@start of the names] [most tasks]
// "official" is the element accuracy of Mind2Web: the share of right first choices in a task, averaged over the tasks. A step whose control
// is not on the recorded page counts as wrong. The right steps before it are given, as in the paper.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), vm = require('vm'), CORE = path.join(__dirname, '..', '..', 'extension', 'core');
for (const f of ['world_words', 'world', 'wants', 'rank', 'like', 'rare', 'rankrun']) require(path.join(CORE, f + '.js'));
const [LIST, WHERE, MOST = '1e9'] = process.argv.slice(2), [DIR, start = 'cands_'] = WHERE.split('@');
vm.runInThisContext(fs.readFileSync(LIST, 'utf8'));
const M = gbxRankLoad(GBX_RANK), now = new Date(2023, 2, 1), within = [1, 3, 10, 50], hits = [0, 0, 0, 0], ms = [];
let steps = 0, tasks = 0, share = 0, mrr = 0;
for (const file of fs.readdirSync(DIR).filter(f => f.endsWith('.gz') && f.startsWith(start)).sort()) {
  for (const line of zlib.gunzipSync(fs.readFileSync(path.join(DIR, file))).toString('utf8').split('\n')) {
    if (!line || tasks >= +MOST) continue;
    const r = JSON.parse(line), m = gbxMission(r.task, {now, langs: ['en']}), mem = gbxFreshMem(), st = gbxLikeStart(r.task);
    let right = 0; tasks++;
    for (const s of r.steps) {
      if (!s.gold.length) { mem.n++; continue; }
      const t = performance.now(), like = gbxLikeFacts(gbxLike(st, s.cands));
      const rows = gbxRankPage(m, s.cands, mem, ['en']).map((x, i) => [...x, ...like[i]].map(f => M.number.get(f)).filter(f => f !== undefined));
      const score = gbxRankScores(M, rows); ms.push(performance.now() - t);
      const best = Math.max(...s.gold.map(g => score[g])), before = score.filter(x => x > best).length + (score.filter(x => x === best).length - 1) / 2;
      steps++; mrr += 1 / (1 + before); if (before < 0.5) right++;
      within.forEach((n, i) => { if (before < (i ? n : 0.5)) hits[i]++; });
      gbxRankDone(m, mem, s.cands[s.gold[0]], s.op.toLowerCase(), s.value, s.cands); gbxLikeUsed(st, s.cands[s.gold[0]]);
    }
    share += r.steps.length ? right / r.steps.length : 0;
  }
}
ms.sort((a, b) => a - b);
console.log(`${path.basename(LIST)}: ${GBX_RANK.clauses.length} rules over ${GBX_RANK.facts.length} facts; ${tasks} tasks, ${steps} steps with a target`);
console.log('the right control is first / in the first 3 / 10 / 50:', hits.map(x => (100 * x / steps).toFixed(1) + ' %').join(' / '), ' mean of 1 : place', (mrr / steps).toFixed(3));
console.log(`official element accuracy ${(100 * share / tasks).toFixed(1)} %; facts and scores of a page take ${ms[ms.length >> 1].toFixed(1)} ms (median), ${ms[Math.floor(ms.length * 0.95)].toFixed(1)} ms (95 of 100)`);
