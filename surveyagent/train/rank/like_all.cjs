// Adds the facts of core/like.js to every control of every recorded page, and notes which controls the same person uses later in the task.
//   node train/rank/like_all.cjs <rank.json without the ending> <new file without the ending> <folder with cands_*.gz>
const fs = require('fs'), path = require('path'), zlib = require('zlib'), CORE = path.join(__dirname, '..', '..', 'extension', 'core');
for (const f of ['world_words', 'world', 'wants', 'rank', 'like', 'rare']) require(path.join(CORE, f + '.js'));
const [IN, OUT, DIR] = process.argv.slice(2), J = JSON.parse(fs.readFileSync(IN + '.json', 'utf8')), n = J.rows, fd = fs.openSync(IN + '.bin', 'r');
const off = new Uint32Array(n + 1); fs.readSync(fd, off, 0, 4 * (n + 1), 0);
const ids = new Map(J.facts.map((f, i) => [f, i])), ends = [0], body = fs.openSync(OUT + '.body', 'w'), key = c => c.kind + '|' + String(c.label || '').toLowerCase().trim();
let at = 0, rows = 0, file = null, tasks = null, next = 0, r = null, st = null, used = null;
for (const p of J.pages) {
  if (p.file !== file) { file = p.file; next = 0; r = null; tasks = zlib.gunzipSync(fs.readFileSync(path.join(DIR, file))).toString('utf8').split('\n').filter(Boolean); }
  if (p.k === 0) { r = JSON.parse(tasks[next++]); st = gbxLikeStart(r.task); used = r.steps.map(s => new Set(s.gold.filter(g => s.cands[g].label).map(g => key(s.cands[g])))); }
  if (r.id !== p.id) throw new Error('the pages do not match at ' + p.id);
  const s = r.steps[p.k];
  if (!s.gold.length) { p.a = rows; continue; }
  if (s.cands.length !== p.n) throw new Error('controls: ' + s.cands.length + ' and ' + p.n);
  const more = gbxLikeFacts(gbxLike(st, s.cands)); gbxLikeUsed(st, s.cands[s.gold[0]]);
  const flat = new Uint16Array(off[p.a + p.n] - off[p.a]); fs.readSync(fd, flat, 0, flat.byteLength, 4 * (n + 1) + 2 * off[p.a]);
  const out = new Uint16Array(flat.length + 40 * p.n); let k = 0;
  for (let i = 0; i < p.n; i++) {
    for (let j = off[p.a + i]; j < off[p.a + i + 1]; j++) out[k++] = flat[j - off[p.a]];
    for (const f of more[i]) { if (!ids.has(f)) { ids.set(f, J.facts.length); J.facts.push(f); } out[k++] = ids.get(f); }
    ends.push(at + k);
  }
  fs.writeSync(body, out, 0, 2 * k); at += k; p.a = rows; rows += p.n;
  const same = new Set([...s.gold, ...(p.same || [])]);
  p.later = s.cands.map((c, i) => i).filter(i => !same.has(i) && s.cands[i].label && !used[p.k].has(key(s.cands[i])) && used.slice(p.k + 1).some(g => g.has(key(s.cands[i]))));
}
fs.closeSync(body); J.rows = rows; fs.writeFileSync(OUT + '.json', JSON.stringify(J));
const h = fs.openSync(OUT + '.bin', 'w'), from = fs.openSync(OUT + '.body', 'r'), buf = Buffer.alloc(1 << 24); fs.writeSync(h, new Uint32Array(ends));
for (let m; (m = fs.readSync(from, buf, 0, buf.length, null)) > 0;) fs.writeSync(h, buf, 0, m);
fs.closeSync(h); fs.closeSync(from); fs.unlinkSync(OUT + '.body');
console.log(J.pages.length, 'pages,', rows, 'controls,', J.facts.length, 'facts,', J.pages.reduce((s, p) => s + (p.later || []).length, 0), 'controls used later');
