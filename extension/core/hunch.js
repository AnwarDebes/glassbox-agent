// What would a person press now? A list of some four thousand readable rules, found by Tsetlin automata on the recorded work of people on 137 web sites
// (train/README.md), gives every control of a page a score. It knows no site and no app; it knows that one searches at the start, that a field comes
// before the button beside it, that the heading above a control counts. core/deed.js asks it where several ways look equally good.
//   const R = gbxHunchStart('book a table for two', {langs, now})     once for an order
//   gbxHunch(R, L) -> Map(control id -> 0..1)                          on every look
//   gbxHunchUsed(R, c, 'click' | 'type' | 'select', value, L)          after every step
//   gbxHunchWhy(R, c, other) -> [{says, votes}]                        the rules that spoke for this one and not for the other
(() => {
  let M = null; const model = () => M || (globalThis.GBX_RANK && globalThis.gbxRankLoad ? (M = gbxRankLoad(GBX_RANK)) : null);
  // a control as the recorded pages describe it
  const as = c => ({...c, label: c.label || c.shown || '', alts: c.alts || [], ctx: c.ctx || c.near || '', region: c.f ? 'dialog' : c.region || 'main', options: c.options || null, sec: c.sec || '', form: c.form || 0, value: c.value || ''});
  globalThis.gbxHunchStart = (text, o = {}) => !model() ? null : {m: gbxMission(text, {langs: o.langs || ['en'], now: o.now || new Date()}), mem: gbxFreshMem(), like: gbxLikeStart(text), langs: o.langs || ['en'], rows: new Map()};
  globalThis.gbxHunch = (R, L) => { const out = new Map(); if (!R || !L.cands.length) return out; const l = L.cands.filter(c => !c.disabled).slice(0, 700), cands = l.map(as), a = gbxRankPage(R.m, cands, R.mem, R.langs), b = gbxLikeFacts(gbxLike(R.like, cands)); R.rows = new Map();
    const rows = a.map((x, i) => { const r = []; for (const f of x) { const j = M.number.get(f); if (j !== undefined) r.push(j); } for (const f of b[i]) { const j = M.number.get(f); if (j !== undefined) r.push(j); } R.rows.set(l[i].id, r); return r; }), s = gbxRankScores(M, rows), top = Math.max(...s); let all = 0; for (const v of s) all += Math.exp((v - top) / 100); l.forEach((c, i) => out.set(c.id, Math.exp((s[i] - top) / 100) / all)); return out; };
  globalThis.gbxHunchUsed = (R, c, op, value, L) => { if (!R || !c) return; const x = as(c); gbxRankDone(R.m, R.mem, x, op, value || '', L ? L.cands.slice(0, 700).map(as) : []); gbxLikeUsed(R.like, x); };
  globalThis.gbxHunchWhy = (R, c, other) => { const a = R && R.rows.get(c.id), b = other && R.rows.get(other.id); return a ? gbxRankWhy(M, b ? [a, b] : [a], 0, b ? 1 : undefined).slice(0, 4) : []; };
})();
