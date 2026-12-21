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
  // A value the field will accept, when its type or its hint says what that is. The Tsetlin Machine still
  // chooses the field and the kind of text; this only puts the answer into the form the browser demands.
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const isoWeek = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    return t.getUTCFullYear() + '-W' + pad(Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)); };
  globalThis.gbxTyped = (c, p, text, now) => {
    now = now || new Date();
    const q = ((c.qtext || '') + ' ' + (c.label || '')).toLowerCase();
    const d = /birth|born|\bdob\b/.test(q) ? new Date(now.getFullYear() - (parseInt(p.age, 10) || 30), 0, 15) : now;
    const within = v => (c.min && v < c.min) ? c.min : (c.max && v > c.max) ? c.max : v;
    let v = text;
    if (c.itype === 'date') v = within(iso(d));
    else if (c.itype === 'datetime-local') v = within(iso(d) + 'T10:00');
    else if (c.itype === 'month') v = within(iso(d).slice(0, 7));
    else if (c.itype === 'week') v = within(isoWeek(d));
    else if (c.itype === 'time') v = within('10:00');
    else if (c.itype === 'color') v = '#336699';
    else if (c.itype === 'url') v = /^https?:\/\//i.test(text || '') ? text : 'https://example.com';
    else if (c.itype === 'email') v = /^\S+@\S+\.\S+$/.test(text || '') ? text : (p.email || text);
    else if (c.kind === 'number') {
      let n = /^-?\d+(\.\d+)?$/.test(String(text).trim()) ? parseFloat(text) : (c.min !== '' ? parseFloat(c.min) : 1);
      if (c.min !== '' && n < parseFloat(c.min)) n = parseFloat(c.min);
      if (c.max !== '' && n > parseFloat(c.max)) n = parseFloat(c.max);
      v = String(n);
    } else if (c.kind === 'text' && /\be-?mail\b/.test(q) && !/phone|name/.test(q) && p.email && !/^\S+@\S+\.\S+$/.test(text || '')) v = p.email;
    else if (c.kind === 'text') {
      const ph = (c.ph || '').toLowerCase().trim();  // a date asked for in a plain box: "dd/mm/yyyy"
      if (/^[dmy][dmy\/.\- ]+$/.test(ph) && /d/.test(ph) && /m/.test(ph) && /y/.test(ph))
        v = ph.replace(/y+/, m => m.length >= 3 ? String(d.getFullYear()) : pad(d.getFullYear() % 100)).replace(/m+/, pad(d.getMonth() + 1)).replace(/d+/, pad(d.getDate()));
    }
    if (c.maxlen && typeof v === 'string' && v.length > c.maxlen && (c.kind === 'text' || c.kind === 'textarea')) v = v.slice(0, c.maxlen);
    return v;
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
    const score = feats.map(f => { const s = gbxScores(GBX_POLICY, f); return s[1] - s[0]; });
    const isBtn = x => x.kind === 'button' || x.kind === 'link';
    const tried = i => memory[gbxMemKey(obs, cands[i])] || 0;
    // Guard 1: a field that was tried twice and is still not answered is left alone, so the run moves on.
    // A drop-down that already holds a choice is not opened again.
    // A field that asks for an identity or payment number is never typed into.
    const spent = i => !isBtn(cands[i]) && (tried(i) >= 2 || !!cands[i].sens || (cands[i].combo && !!String(cands[i].text || '').trim()));
    const top = idx => { let a = -1; idx.forEach(i => { if (a < 0 || score[i] > score[a]) a = i; }); return a; };
    const allIdx = cands.map((_, i) => i);
    let a = top(allIdx.filter(i => !spent(i)));
    if (a < 0) a = top(allIdx);
    // Guard 2: the model wants to go on while a question that must be answered is open, or the button was
    // already pressed here and the page stayed. The model's best option inside the first open question is
    // taken first. Which option is still the model's choice.
    let guard = null;
    // Guard 3: a drop-down list is open and nothing in it is chosen yet: the choice is made among its options.
    const pop = allIdx.filter(i => cands[i].popup && !spent(i));
    const popOpen = pop.length > 0 && !allIdx.some(i => cands[i].popup && cands[i].checked);
    if (popOpen) { a = top(pop); guard = 'A list is open, so one of its options is chosen.'; }
    else if (pop.length || cands[a].popup) { const rest = allIdx.filter(i => !cands[i].popup && !spent(i)); if (rest.length) a = top(rest); }
    const open = i => !isBtn(cands[i]) && feats[i].includes('g_unanswered') && !feats[i].includes('placeholder') && !spent(i);
    if (!popOpen && isBtn(cands[a]) && gbxIsForward(cands[a].label || '')) {
      const must = allIdx.filter(i => open(i) && (feats[i].includes('g_required') || feats[i].includes('g_error')));
      const pool = must.length ? must : (tried(a) >= 1 ? allIdx.filter(open) : []);
      if (pool.length) {
        let inQ = pool.filter(i => cands[i].group === cands[pool[0]].group);
        const plain = inQ.filter(i => !/^(other|none|prefer not|n\/?a)\b/i.test((cands[i].label || '').trim()));
        if (plain.length) inQ = plain;
        guard = must.length ? 'A question that must be answered was still open, so it is answered before “' + (cands[a].label || '').slice(0, 30) + '”.'
                            : 'The button did not move the page on, so an open question is answered first.';
        a = top(inQ);
      }
    }
    const best = score[a];
    const c = cands[a];
    // such a field, still empty and demanded by the page, ends the run: a person has to fill it in
    const idField = allIdx.find(i => cands[i].sens && !String(cands[i].text || '').trim() && (cands[i].required || cands[i].gerror));
    if (idField !== undefined && isBtn(c))
      return {done: true, reason: 'sensitive', why: 'This page asks for an identity or payment number (“' +
        (cands[idField].qtext || cands[idField].label || '').replace(/\s*\*\s*$/, '').slice(0, 50) + '”). The agent leaves that to you'};
    if (cands.every(x => x.kind === 'button' || x.kind === 'link') && !gbxIsForward(c.label))
      return {done: true, reason: 'unconfirmed', why: 'Only buttons or links found. Completion is unconfirmed'};
    const key = gbxMemKey(obs, c);
    if ((memory[key] || 0) >= 3) {
      const left = [...new Set(allIdx.filter(i => !isBtn(cands[i]) && feats[i].includes('g_unanswered')).map(i => (cands[i].qtext || cands[i].label || cands[i].kind).slice(0, 50)))];
      return {done: true, stuck: true, reason: 'stuck', why: 'The page did not change after “' + (c.label || c.kind).slice(0, 40) + '” was used four times' +
        (left.length ? '. Still open: ' + left.slice(0, 3).join(' / ') : '')};
    }
    let text = null, value = null, tkind = null;
    if (c.combo) { /* opened below, not typed into */ }
    else if (TEXTK.includes(c.kind)) {
      const s = gbxScores(GBX_TEXT, feats[a]); tkind = GBX_TEXT_KINDS[s.indexOf(Math.max(...s))]; text = gbxTextFor(tkind, persona);
      const fit = gbxTyped(c, persona, text);
      if (fit !== text) { text = fit; tkind = c.itype && c.itype !== 'text' ? c.itype : 'date'; }
    } else if (c.kind === 'range') {
      const lo = parseFloat(c.min || 0), hi = parseFloat(c.max || 100);
      value = String(Math.round(lo + (hi - lo) * {pos: 0.85, neu: 0.55, neg: 0.15}[persona.disposition]));
    }
    const entry = {what: c.combo ? 'open list' : text !== null ? 'type' : value !== null ? 'set slider' : 'click', kind: c.kind, label: (c.label || '').slice(0, 90),
                   question: (c.qtext || '').slice(0, 140), text: text !== null ? text : (value || ''), textKind: tkind,
                   rule: gbxExplain(GBX_POLICY, feats[a]), score: best,
                   submit: (c.kind === 'button' || c.kind === 'link') && SUBMIT_RX.test(c.label || '')};
    if (guard) entry.guard = guard;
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
      else if (c.combo) { el.focus && el.focus();
        for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) t.dispatchEvent(new MouseEvent(ev, {bubbles: true, cancelable: true, view: window}));
        t.click(); }
      else { setValue(el, text !== null ? text : value);
        if (!String(el.value || '').trim()) entry.note = 'The field did not keep the value.'; }
    } catch (e) { entry.error = String(e).slice(0, 120); }
    return {done: false, key, entry};
  };
})();
