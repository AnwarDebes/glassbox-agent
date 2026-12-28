// A Tsetlin Machine that learns on the person's own computer, from their own yes and no. Nothing is sent anywhere.
//   gbxTeach(examples)     [{f: [facts], y: 1 | 0}]  ->  clauses, in the same form as the machines that came with the agent
//   gbxTrust(examples)     how often it would have been right about examples it had not seen
// Learning is always done from the start, over the examples there are, with fixed chance numbers: take an example away and teach again,
// and the machine is, clause for clause, the one that never saw it. That is what makes forgetting exact.
(() => {
  const CL = 16, T = 5, S = 3, STATES = 60, ROUNDS = 40, MOST = 400;
  const chance = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  globalThis.gbxTeach = list => {
    const ex = list.slice(-MOST), count = new Map(); for (const e of ex) for (const f of new Set(e.f)) count.set(f, (count.get(f) || 0) + 1);
    const names = [...count].filter(([, n]) => n > 1 && n < ex.length).map(([f]) => f).sort(), F = names.length, ix = new Map(names.map((n, i) => [n, i])), C = 2 * CL;  // the first half votes for, the second against
    const X = ex.map(e => { const x = new Uint8Array(2 * F); x.fill(1, F); for (const f of e.f) { const j = ix.get(f); if (j !== undefined) { x[j] = 1; x[F + j] = 0; } } return x; }), Y = ex.map(e => e.y ? 1 : 0), rnd = chance(20261), st = new Int16Array(C * 2 * F).fill(STATES);  // above STATES: the literal is in the clause
    if (!F) return {K: 2, features: [], clauses: []};
    const fires = (c, x) => { const o = c * 2 * F; for (let k = 0; k < 2 * F; k++) if (st[o + k] > STATES && !x[k]) return false; return true; };
    // examples of the rarer answer are shown more often, so that thirty times no does not drown three times yes
    const yes = Y.reduce((a, b) => a + b, 0), order = []; Y.forEach((y, i) => { const w = y ? Math.max(1, Math.round((Y.length - yes) / Math.max(1, yes))) : Math.max(1, Math.round(yes / Math.max(1, Y.length - yes))); for (let k = 0; k < Math.min(5, w); k++) order.push(i); });
    const first = (c, x) => { const o = c * 2 * F, on = fires(c, x); for (let k = 0; k < 2 * F; k++) { const v = st[o + k]; if (on && x[k]) { if (v < 2 * STATES && rnd() < (S - 1) / S) st[o + k]++; } else if (v > 1 && rnd() < 1 / S) st[o + k]--; } };
    const second = (c, x) => { if (!fires(c, x)) return; const o = c * 2 * F; for (let k = 0; k < 2 * F; k++) if (!x[k] && st[o + k] < 2 * STATES) st[o + k]++; };
    for (let r = 0; r < ROUNDS; r++) { for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (const i of order) { const x = X[i], y = Y[i]; let v = 0; for (let c = 0; c < C; c++) if (fires(c, x)) v += c < CL ? 1 : -1; v = Math.max(-T, Math.min(T, v)); const p = y ? (T - v) / (2 * T) : (T + v) / (2 * T); if (!p) continue;
        for (let c = 0; c < C; c++) { if (rnd() >= p) continue; if ((c < CL) === !!y) first(c, x); else second(c, x); } } }
    // a condition that keeps no wrong example out is dropped, the "not"s first: what is left is short enough to read
    const wrong = (lits, against) => { let q = 0; X.forEach((x, i) => { if (Y[i] !== against && lits.every(k => x[k])) q++; }); return q; };
    const seen = new Map(); for (let c = 0; c < C; c++) { const p = [], n = [], o = c * 2 * F, side = c < CL ? 1 : 0; let lits = []; for (let k = 0; k < 2 * F; k++) if (st[o + k] > STATES) lits.push(k); if (!lits.length) continue; const most = wrong(lits, side); for (const k of [...lits].reverse()) { if (lits.length < 2) break; const less = lits.filter(z => z !== k); if (wrong(less, side) <= most) lits = less; }
      lits.forEach(k => (k < F ? p : n).push(k < F ? k : k - F)); const k = c < CL ? 1 : 0, key = k + '|' + p + '|' + n, was = seen.get(key); if (was) was.v++; else seen.set(key, {k, v: 1, p, n}); }
    return {K: 2, features: names, clauses: [...seen.values()].sort((a, b) => b.v - a.v)};
  };
  // Is it worth listening to? Taught on four fifths, asked about the last, five times over.
  globalThis.gbxTrust = list => { const ex = list.slice(-MOST), n = {0: 0, 1: 0}, ok = {0: 0, 1: 0}; for (let k = 0; k < 5; k++) { const m = gbxTeach(ex.filter((_, i) => i % 5 !== k)); ex.forEach((e, i) => { if (i % 5 !== k) return; const s = gbxScores(m, e.f), y = e.y ? 1 : 0; n[y]++; if ((s[1] > s[0] ? 1 : 0) === y && s[1] !== s[0]) ok[y]++; }); } return n[0] && n[1] ? (ok[0] / n[0] + ok[1] / n[1]) / 2 : 0; };
})();
