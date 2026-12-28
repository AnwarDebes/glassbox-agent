// Likeness between the words of an instruction and the words of a control, with equal words only: a word that is rare in instructions (or in labels) counts more.
// Gives numbers per control; gbxLikeFacts turns them into yes/no facts for the machine that chooses the next control. Counts of words: GBX_RARE (made by gen_like.cjs).
(() => {
  const words = s => String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [], NAMES = ['mean', 'recall', 'precision', 'best', 'left:mean', 'left:recall', 'left:best', 'sec:mean', 'sec:recall', 'last'];
  const R = () => globalThis.GBX_RARE, rareT = w => Math.log((R().tasks + 1) / ((R().t[w] || 0) + 1)) + .1, rareL = w => Math.log((R().labels + 1) / ((R().l[w] || 0) + 1)) + .1;
  const text = c => [c.label || '', Array.isArray(c.alts) ? c.alts.join(' ') : c.alts || '', Array.isArray(c.options) ? c.options.slice(0, 40).join(' ') : ''].join(' ').slice(0, 400), around = c => ((c.sec || '') + ' ' + (c.ctx || '')).slice(0, 300);
  const kept_ = (max, f) => { const m = new Map(); return s => { let r = m.get(s); if (r === undefined) { if (m.size > max) m.clear(); m.set(s, r = f(s)); } return r; }; };
  const bag = ws => { const m = new Map(); let sum = 0, sq = 0; for (const w of ws) { const v = rareL(w); m.set(w, (m.get(w) || 0) + v); sum += v; } for (const v of m.values()) sq += v * v; return {m, sum, len: Math.sqrt(sq) || 1e-6}; }, bagOf = kept_(6000, s => bag(words(s)));
  // what is asked: the different words of the instruction, how rare each is, and which of them no used control has covered yet
  globalThis.gbxLikeStart = task => { const t = [...new Set(words(task))]; return {t: new Map(t.map(w => [w, rareT(w)])), done: new Set(), last: null}; };
  globalThis.gbxLikeUsed = (st, c) => { const b = bagOf(text(c)); for (const w of b.m.keys()) if (st.t.has(w)) st.done.add(w); st.last = b; };
  const side = (T, b) => { let hit = 0, all = 0, sq = 0, dot = 0, best = 0; for (const [w, r] of T) { all += r; sq += r * r; const v = b.m.get(w); if (v !== undefined) { hit += r; dot += r * v; if (r > 1) best = 1; } } return [all ? dot / (Math.sqrt(sq) * b.len) : 0, all ? hit / all : 0, best]; };
  globalThis.gbxLike = (st, cands) => { const T = st.t, left = new Map([...T].filter(([w]) => !st.done.has(w))), memo = new Map(), memoS = new Map();
    return cands.map(c => { const k = text(c), q = around(c); let a = memo.get(k), s = memoS.get(q);
      if (!a) { const b = bagOf(k), [mean, recall, best] = side(T, b), [lm, lr, lb] = side(left, b); let p = 0; for (const [w, v] of b.m) if (T.has(w)) p += v; let la = 0; if (st.last) { for (const [w, v] of b.m) la += v * (st.last.m.get(w) || 0); la /= b.len * st.last.len; } a = [mean, recall, b.sum ? p / b.sum : 0, best, lm, lr, lb, la]; memo.set(k, a); }
      if (!s) { const [m, r] = side(T, bagOf(q)); s = [m, r]; memoS.set(q, s); }
      return [...a.slice(0, 7), s[0], s[1], a[7]]; }); };
  // facts: highest on the page, in the first 3, in the first 10 (equal numbers share a place; a control without any likeness has no place), above fixed heights
  globalThis.gbxLikeFacts = rows => { const out = rows.map(() => []), H = R().heights; NAMES.forEach((n, j) => { const o = rows.map(r => r[j]).sort((a, b) => b - a), place = new Map(); o.forEach((v, i) => { if (!place.has(v)) place.set(v, i); });
      rows.forEach((r, i) => { const v = r[j], p = place.get(v); if (v > 0) { if (p < 1) out[i].push(`like:${n}:first`); if (p < 3) out[i].push(`like:${n}:in3`); if (p < 10) out[i].push(`like:${n}:in10`); } for (const h of H[n] || []) if (v > h) out[i].push(`like:${n}>${h}`); }); }); return out; };
  globalThis.gbxLikeNames = NAMES; globalThis.gbxLikeWords = {words, text, around};
})();
