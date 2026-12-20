// One step of the agent inside the page: look, let the Tsetlin Machine choose, act.
// Needs page.js, features.js, tm.js and model.js loaded first.
(() => {
  const TEXTK = ['text', 'textarea', 'number'];
  globalThis.gbxTextFor = (kind, p) => {
    if (GBX_FREE_TEXT[kind]) { const o = GBX_FREE_TEXT[kind][p.disposition];
      const sum = [...String(p.zip)].reduce((a, ch) => a + ch.charCodeAt(0), 0) + parseInt(p.age, 10);
      return o[sum % o.length]; }
    return {age: String(p.age), zip: String(p.zip), city: p.city, name: p.name, email: p.email,
            count: String(p.household), year: String(2026 - p.age), country: p.country, job: GBX_JOBS[p.employment]}[kind];
  };
  const fire = (el, type) => el.dispatchEvent(new Event(type, {bubbles: true}));
  const setValue = (el, v) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, 'value');
    el.focus && el.focus();
    d && d.set ? d.set.call(el, v) : (el.value = v);
    fire(el, 'input'); fire(el, 'change'); el.blur && el.blur();
  };
  const flash = t => { try { t.scrollIntoView({block: 'center'}); } catch (e) {}
    const o = t.style.outline, off = t.style.outlineOffset;
    t.style.outline = '3px solid #e5484d'; t.style.outlineOffset = '2px';
    setTimeout(() => { t.style.outline = o; t.style.outlineOffset = off; }, 500); };
  const isOn = el => el.tagName === 'INPUT' ? el.checked : el.getAttribute('aria-checked') === 'true';
  // a button that hands the answers in, as opposed to one that only moves to the next page
  const SUBMIT_RX = /\b(submit|send|finish|complete|done)\b/i;
  // "this is what I am about to do": a dashed outline that stays until the next step
  const unmark = () => { const m = globalThis.__gbxMarked; if (m) { m.el.style.outline = m.o; m.el.style.outlineOffset = m.off; globalThis.__gbxMarked = null; } };
  const mark = t => { unmark(); try { t.scrollIntoView({block: 'center'}); } catch (e) {}
    globalThis.__gbxMarked = {el: t, o: t.style.outline, off: t.style.outlineOffset};
    t.style.outline = '3px dashed #b26a00'; t.style.outlineOffset = '3px'; };

  // how many questions this frame holds; the side panel works in the frame with the most
  globalThis.gbxFrameState = () => {
    const {cands, stop} = gbxObserve();
    return {count: cands.filter(c => c.kind !== 'button' && c.kind !== 'link').length, stop};
  };
  globalThis.gbxCount = () => gbxFrameState().count;

  globalThis.gbxStep = (persona, memory, opts) => {
    opts = opts || {};
    const obs = gbxObserve(), cands = obs.cands;
    if (obs.stop) return {done: true, ...obs.stop};
    const feats = gbxFeaturize(obs, persona, memory);
    let a = 0, best = -Infinity;
    feats.forEach((f, i) => { const s = gbxScores(GBX_POLICY, f), d = s[1] - s[0]; if (d > best) { best = d; a = i; } });
    const c = cands[a];
    if (cands.every(x => x.kind === 'button' || x.kind === 'link') && !gbxIsForward(c.label))
      return {done: true, reason: 'unconfirmed', why: 'Only buttons or links found. Completion is unconfirmed'};
    const key = gbxMemKey(obs, c);
    if ((memory[key] || 0) >= 3) return {done: true, stuck: true, why: 'stuck: the same action came up four times (' + c.kind + ' "' + c.label.slice(0, 40) + '")'};
    let text = null, value = null, tkind = null;
    if (TEXTK.includes(c.kind)) {
      const s = gbxScores(GBX_TEXT, feats[a]); tkind = GBX_TEXT_KINDS[s.indexOf(Math.max(...s))]; text = gbxTextFor(tkind, persona);
    } else if (c.kind === 'range') {
      const lo = parseFloat(c.min || 0), hi = parseFloat(c.max || 100);
      value = String(Math.round(lo + (hi - lo) * {pos: 0.85, neu: 0.55, neg: 0.15}[persona.disposition]));
    }
    const entry = {what: text !== null ? 'type' : value !== null ? 'set slider' : 'click', kind: c.kind, label: (c.label || '').slice(0, 90),
                   question: (c.qtext || '').slice(0, 140), text: text !== null ? text : (value || ''), textKind: tkind,
                   rule: gbxExplain(GBX_POLICY, feats[a]), score: best,
                   submit: (c.kind === 'button' || c.kind === 'link') && SUBMIT_RX.test(c.label || '')};
    const rec = __gbxEls[c.id], el = rec.el, t = rec.target;
    if (opts.dry) {
      if (opts.mark) mark(t);
      if (!opts.lean) return {done: false, key, entry, feats, obs};
      // where the control is on screen, for the pointer the panel draws before acting
      try { t.scrollIntoView({block: 'center'}); } catch (e) {}
      const r = t.getBoundingClientRect();
      return {done: false, key, entry, at: {x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2}};
    }
    unmark();
    try {
      flash(t);
      if (c.kind === 'radio' || c.kind === 'checkbox') {
        const before = isOn(el);
        if (el.tagName === 'INPUT') { el.click(); if (isOn(el) === before && t !== el) t.click(); } else t.click();
      } else if (c.kind === 'button' || c.kind === 'link') t.click();
      else if (c.kind === 'option') { el.selectedIndex = c.optIndex; fire(el, 'input'); fire(el, 'change'); }
      else setValue(el, text !== null ? text : value);
    } catch (e) { entry.error = String(e).slice(0, 120); }
    return {done: false, key, entry};
  };
})();
