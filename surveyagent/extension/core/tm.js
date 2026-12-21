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
// The heaviest clause voting for class `cls` that fires on these facts, as a readable rule.
globalThis.gbxExplain = (model, featNames, cls = 1) => {
  const have = new Set(featNames);
  let best = null;
  for (const c of model.clauses) {
    if (c.k !== cls || c.v <= 0) continue;
    if (c.p.every(j => have.has(model.features[j])) && !c.n.some(j => have.has(model.features[j])))
      if (!best || c.v > best.v) best = c;
  }
  if (!best) return '';
  const lits = [...best.p.map(j => model.features[j]), ...best.n.map(j => 'NOT ' + model.features[j])];
  return '+' + best.v + ': ' + lits.slice(0, 8).join(' AND ') + (lits.length > 8 ? ' ...' : '');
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
