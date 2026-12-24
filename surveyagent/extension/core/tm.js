// Tsetlin Machine inference over an exported clause list. A clause fires when every literal it includes is
// true; its vote (polarity times weight) is added to its class. Same arithmetic as Model.scores in agent.py.
globalThis.gbxScores = (model, featNames) => {
  if (!model._index) { model._index = new Map(model.features.map((n, i) => [n, i])); }
  const x = new Uint8Array(model.features.length);
  for (const n of featNames) { const j = model._index.get(n); if (j !== undefined) x[j] = 1; }
  const s = new Array(model.K).fill(0);
  for (const c of model.clauses) {
    let ok = true;
    for (const j of c.p) if (!x[j]) { ok = false; break; }
    if (ok) for (const j of c.n) if (x[j]) { ok = false; break; }
    if (ok) s[c.k] += c.v;
  }
  return s;
};
// Why this answer: the shortest list of rules that wins even when everything that speaks for any rival is counted and none of the
// other rules for the answer is. The heaviest rule alone often does not decide, so to call it the reason would be untrue.
globalThis.gbxExplain = (model, featNames, cls = 1, most = 3) => {
  const r = gbxReceipt(model, featNames, cls), say = q => (q.of === cls ? '+' : '-') + q.votes + ': ' + [...q.has, ...q.not.map(x => 'NOT ' + x)].join(' AND ');
  return r.length ? r.slice(0, most).map(say).join('\n') + (r.length > most ? '\n(the strongest ' + most + ' of ' + r.length + ' rules that decide)' : '') : '';
};
globalThis.gbxReceipt = (model, featNames, cls = 1) => {
  if (!model._index) model._index = new Map(model.features.map((n, i) => [n, i]));
  const x = new Uint8Array(model.features.length); for (const n of featNames) { const j = model._index.get(n); if (j !== undefined) x[j] = 1; }
  const on = model.clauses.filter(c => { for (const j of c.p) if (!x[j]) return false; for (const j of c.n) if (x[j]) return false; return true; });
  const rivals = [...Array(model.K).keys()].filter(k => k !== cls), pull = (c, r) => (c.k === cls ? c.v : 0) - (c.k === r ? c.v : 0);
  const need = rivals.map(r => on.reduce((a, c) => a + Math.max(0, -pull(c, r)), 0) + (r < cls ? 1e-9 : 0)), left = on.slice(), out = [], one = !rivals.length || model.K === 1;
  if (one) return left.filter(c => c.v > 0).sort((a, b) => b.v - a.v).slice(0, 3).map(c => ({votes: c.v, of: c.k, has: c.p.map(j => model.features[j]), not: c.n.map(j => model.features[j])}));
  for (;;) {
    let w = -1; for (let r = 0; r < need.length; r++) if (need[r] > 0 && (w < 0 || need[r] > need[w])) w = r;
    if (w < 0) break;
    let b = -1; for (let i = 0; i < left.length; i++) if (pull(left[i], rivals[w]) > 0 && (b < 0 || pull(left[i], rivals[w]) > pull(left[b], rivals[w]))) b = i;
    if (b < 0) break;
    const c = left.splice(b, 1)[0]; out.push(c); rivals.forEach((r, i) => { const d = pull(c, r); if (d > 0) need[i] -= d; });
  }
  if (!out.length) { const c = on.filter(c => c.k === cls && c.v > 0).sort((a, b) => b.v - a.v)[0]; if (c) out.push(c); }
  return out.map(c => ({votes: Math.abs(c.v), of: c.k, has: c.p.map(j => model.features[j]), not: c.n.map(j => model.features[j])}));
};
// The neural baseline (one hidden layer), kept only so the two kinds of model can be compared on the same job.
globalThis.gbxNNScores = (model, featNames) => {
  if (!model._index) model._index = new Map(model.features.map((n, i) => [n, i]));
  const h = model.b1.slice();
  for (const n of featNames) { const j = model._index.get(n); if (j === undefined) continue; const w = model.W1[j]; for (let i = 0; i < h.length; i++) h[i] += w[i]; }
  return model.W2.map((row, k) => { let s = model.b2[k]; for (let i = 0; i < h.length; i++) if (h[i] > 0) s += row[i] * h[i]; return s; });
};
// Which model decides: 'tm' (the Tsetlin Machines, the default) or 'nn' (the baseline, when it is loaded and asked for).
globalThis.gbxBrainName = () => globalThis.GBX_BRAIN === 'nn' && globalThis.GBX_NN ? 'nn' : 'tm';
globalThis.gbxBrain = (name, featNames) => gbxBrainName() === 'nn' ? gbxNNScores(GBX_NN[name], featNames) : gbxScores(GBX_AGENT[name], featNames);
