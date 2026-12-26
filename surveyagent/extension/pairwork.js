// Orders that name a field and its value (core/pairs.js reads them against the labels of the page): each value goes into its field, one after the
// other, and what is left of the sentence goes on. "Set" and "change" also press the page's Save button when it has one; "enter" and "choose" only fill in.
//   E.pairWork(t, M, H, text)  ->  null (no such order, or the page has no such fields) | {ok: true, rest, said} | {ok: false, why, rest}
E.pairWork = async (t, M, H, text) => {
  const X = H.X, quote = s => '\u201c' + String(s).replace(/\s+/g, ' ').trim().slice(0, 60) + '\u201d', here = L => L.F.fields.filter(f => !f.disabled && !(f.c && f.c.disabled));
  if (!globalThis.gbxPairs || !X.L || !X.L.F || !X.L.F.fields.length) return null;
  const read = (F, L) => gbxPairs(text, F, {langs: L.langs, now: H.now()}), first = read(here(X.L), X.L); if (!first) return null;
  const S = E.solver(t, M, H, {}), off = new Set(X.L.cands.filter(c => c.disabled).map(c => c.k + '#' + (c.n || 0))), want = first.set.length, done = [];

  // a day: into a field of the browser's own, out of the calendar that opens, or written the way the field shows it
  const day = async (f, p, why) => { const iso = p.iso, now = () => X.L && X.L.F.fields.find(x => x.key === f.key), good = () => { const g = now(), d = g && g.value ? gbxDays(String(g.value), X.L.langs, H.now())[0] : null; return !!d && d.iso === iso; };
    if (f.type === 'date' || f.type === 'month' || f.type === 'datetime-local') return f.type === 'datetime-local' ? H.putWhen(X.L, f, {value: iso}, null) : H.put(f, f.type === 'month' ? iso.slice(0, 7) : iso, why);
    if (/^(?:day|month|year)$/.test(f.part || '')) return false;
    const typed = f.kind === 'text' && !f.readonly;
    if (typed && (/[dmy\u00e5jta]{1,4}[./\-\s][dmy\u00e5jta]{1,4}/i.test(f.place || '') || /\d[./-]\d/.test(String(f.value || '')))) { const v = gbxDayLike(iso, f.place) || gbxDayAs(iso, f.value || f.place, p.v) || p.v; if (await H.put(f, v, why)) { await H.see(); if (good()) { if (X.L.cals.length && X.L.front) await H.key('Escape'); return true; } } }
    if (f.c || !X.L.cals.length) { if (!X.L.cals.length && f.c) { await H.press(X.L, f.c, 'Open ' + quote(f.label || 'the calendar'), why, {sure: true, quick: true}); for (let k = 0; k < 4 && X.L && !X.L.cals.length; k++) { await sleep(90 + 60 * k); await H.see(); } } if (X.L && X.L.cals.length && await H.pickDay({type: 'date', value: iso})) { await H.see(); return true; } }
    return typed ? H.put(f, gbxDayLike(iso, f.place) || p.v, why) : false; };

  // the form is read again after each value: a choice can bring new fields, and a list tells its choices only when it was opened
  const given = (F, L, seen) => { const r = read(F.filter(f => !f.disabled), L); return r ? r.set.filter(p => !seen.has(p.f.key)).map(p => ({f: p.f, v: p.v, iso: p.iso, s: p.s, at: [[p.a, p.b]], kind: p.iso ? 'date' : ''})) : []; };
  // a password is written unseen, and the notes do not show it
  for (const p of first.set) if (p.f.type === 'password' && p.f.c) { const r = await H.type(X.L, p.f.c, String(p.v), {secret: true, rule: 'From your instruction'}); if (!r.ok) return {ok: false, why: 'The field ' + quote(p.name) + ' took nothing'}; done.push(p); await H.see(); }
  if (done.length < want) { const r = await S.fill(text, {given: (F, L, seen) => given(F, L, seen).filter(p => p.f.type !== 'password'), day, edit: true}); done.push(...r.put.map(p => ({f: p.f, v: p.v, name: p.name})));
    if (!r.put.length && !done.length) return null; if (done.length < want) { const miss = first.set.filter(p => !done.some(d => d.f.key === p.f.key || d.name === p.name)); return {ok: false, why: miss.length ? miss.map(p => quote(p.name) + ' did not take ' + quote(p.asked || p.v)).join(', ') : 'Not every field took its value', rest: first.rest}; } }
  // what was changed is kept: the page's own Save button, when there is one for this form
  if (/^(?:set|change|update|edit|correct|replace)$/.test(first.verb) && !first.rest && X.L) { const last = done[done.length - 1].f, f = X.L.F.fields.find(x => x.key === last.key) || last, b = S.keep(X.L, gbxDeed(text), {c: f.c, off, at: 0}); if (b && /^\W*(?:save|update|apply|done|ok(?:ay)?|confirm|set|lagre|speichern|enregistrer|guardar|salvar|salva|opslaan|spara|gem)(?!\p{L})/iu.test(H.label(b)) || (b && (gbxMeaning(H.label(b), X.L.langs).save || 0) > 1)) { const r = await H.press(X.L, b, 'Press ' + quote(H.label(b)), 'It keeps the change'); if (r.stop) return r; if (r.ok) t.kept = {say: H.label(b), at: Date.now()}; } }
  return {ok: true, rest: first.rest, said: done.map(p => quote(p.name || p.f.label) + ' is ' + (p.f.type === 'password' ? 'filled in' : quote(p.v))).join(', ')}; };
