// The ranker's clauses on a whole page, 32 controls at a time. Plain JavaScript, exact.
//   const M = gbxRankLoad({facts: [names], clauses: [{p: [facts], n: [facts], v: votes}]})      facts are numbered from the rarest on
//   gbxRankScores(M, rows)        rows[i] = numbers of the facts that hold for control i   ->  Float64Array, one score for every control
//   gbxRankWhy(M, rows, i, j)     the clauses that speak for control i and not for control j, heaviest first
// Controls with the same facts get the same score, so every set of facts is decided once. The sets are taken 32 at a time: one word
// for every fact, bit r says that the fact holds for set r. A clause is the AND of its words. It hangs under its rarest fact: only
// clauses under facts that occur are looked at, and a clause is left as soon as nobody is left. Where a clause holds for most of the
// 32, its votes are given to all and taken back from the others.
globalThis.gbxRankLoad = ({facts, clauses}) => {
  const F = facts.length, under = Array.from({length: F + 1}, () => []); for (const c of clauses) if (c.p.length + c.n.length) under[c.p.length ? Math.min(...c.p) : F].push(c);
  const list = under.flat(), from = new Int32Array(F + 2), at = new Int32Array(list.length + 1), votes = new Float64Array(list.length), lits = [];
  for (let f = 0; f <= F; f++) from[f + 1] = from[f] + under[f].length;
  list.forEach((c, k) => { votes[k] = c.v; lits.push(...c.p.slice().sort((a, b) => a - b).slice(1), ...c.n.slice().sort((a, b) => b - a).map(j => ~j)); at[k + 1] = lits.length; });   // ~j: fact j must not hold
  return {F, facts, list, from, at, votes, lits: Int32Array.from(lits), word: new Int32Array(F), seen: new Int32Array(F), number: new Map(facts.map((n, i) => [n, i]))};
};
const gbxBits = x => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };
globalThis.gbxRankScores = (M, rows) => {
  const {F, from, at, votes, lits, word, seen} = M, n = rows.length, of = new Int32Array(n), sets = [], known = new Map(), out = new Float64Array(n);
  for (let i = 0; i < n; i++) { const f = rows[i], len = f.length; let h = len; for (let k = 0; k < len; k++) h = (Math.imul(h, 16777619) ^ f[k]) | 0;
    for (;; h = (h + 1) | 0) { const q = known.get(h); if (q === undefined) { known.set(h, sets.length); of[i] = sets.length; sets.push(f); break; } const g = sets[q]; let k = g.length === len ? 0 : len + 1; while (k < len && g[k] === f[k]) k++; if (k === len) { of[i] = q; break; } } }
  const s = new Float64Array(sets.length);
  for (let a = 0; a < sets.length; a += 32) {
    const m = Math.min(32, sets.length - a), all = m === 32 ? -1 : (1 << m) - 1; let ns = 0, base = 0;
    for (let r = 0; r < m; r++) { const f = sets[a + r], b = 1 << r; for (let i = 0; i < f.length; i++) { const j = f[i]; if (word[j] === 0) seen[ns++] = j; word[j] |= b; } }
    for (let q = 0; q <= ns; q++) { const f = q < ns ? seen[q] : F, start = q < ns ? word[f] : all;
      for (let c = from[f], e = from[f + 1]; c < e; c++) { let x = start;
        for (let t = at[c], u = at[c + 1]; t < u; t++) { const j = lits[t]; x &= j >= 0 ? word[j] : ~word[~j]; if (x === 0) break; }
        if (x === 0) continue; let v = votes[c]; if (2 * gbxBits(x) > m) { base += v; v = -v; x = all & ~x; }
        while (x !== 0) { const b = x & -x; s[a + 31 - Math.clz32(b)] += v; x ^= b; } } }
    for (let r = 0; r < m; r++) s[a + r] += base;
    for (let q = 0; q < ns; q++) word[seen[q]] = 0;
  }
  for (let i = 0; i < n; i++) out[i] = s[of[i]];
  return out;
};
globalThis.gbxRankWhy = (M, rows, i, j) => { const A = new Set(rows[i]), B = new Set(j === undefined ? [] : rows[j]), on = (c, S) => c.p.every(f => S.has(f)) && !c.n.some(f => S.has(f)); return M.list.map(c => ({c, d: ((on(c, A) ? 1 : 0) - (j !== undefined && on(c, B) ? 1 : 0)) * c.v})).filter(x => x.d).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).map(({c, d}) => ({says: [...c.p.map(f => M.facts[f]), ...c.n.map(f => 'not ' + M.facts[f])].join(' & '), votes: d})); };
