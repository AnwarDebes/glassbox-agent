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
  // What a question asks for, read from its words in English or Norwegian. The Tsetlin Machine chooses the
  // field; this only corrects the kind of text where the wording is plain (an age, an e-mail, something to fix).
  const HINTS = [
    ['email', /\be-?mail\b|\be-?post\b/],
    ['year', /birth ?year|year of birth|year were you born|f[\u00f8o]dsels[\u00e5a]r|hvilket [\u00e5a]r (er|ble) du f[\u00f8o]dt/],
    ['age', /\bage\b|how old|\balder\b|hvor gammel/],
    ['zip', /postnummer|postnr/], ['city', /poststed|hvilken by\b|\bbosted\b/], ['name', /\bfornavn\b/],
    ['count', /hvor mange (personer|bor|mennesker)/],
    ['improve', /\bfix(ed|es)?\b|\bimprove|do better|be better|should (we )?change|would you change|forbedr|gj[\u00f8o]re? bedre|b[\u00f8o]r (vi )?endre/],
  ];
  globalThis.gbxKindHint = (c, tkind) => {
    const q = ((c.qtext || '') + ' ' + (c.label || '')).toLowerCase();
    const h = HINTS.find(([, rx]) => rx.test(q));
    if (!h) return tkind;
    // "what should we fix" only redirects a free-text answer; it never turns a name or a number into a comment
    if (h[0] === 'improve') return GBX_FREE_TEXT[tkind] && (c.kind === 'textarea' || c.kind === 'text') ? 'improve' : tkind;
    return h[0];
  };
  // Matching for the rules a person wrote: whole words, any letter case.
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  const rxEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hasWord = (hay, alt) => !!alt && new RegExp('(?<![\\p{L}\\p{N}])' + rxEsc(norm(alt)) + '(?![\\p{L}\\p{N}])', 'iu').test(norm(hay));
  const hit = (hay, alts) => (alts || []).some(a => hasWord(hay, a));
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
    // A request for human verification ends the run before anything else is looked at, rules included.
    if (obs.stop && obs.stop.reason === 'verification') return {done: true, ...obs.stop};
    const rules = (opts.rules || []).filter(r => r && r.on !== false);
    const stopRule = rules.find(r => r.type === 'stop' && hit(document.body ? document.body.innerText : '', r.q));
    if (stopRule) return {done: true, reason: 'rule', ruleId: stopRule.id, why: 'Your rule stopped the run: \u201c' + stopRule.src + '\u201d'};
    if (obs.stop) return {done: true, ...obs.stop};
    const feats = gbxFeaturize(obs, persona, memory);
    const score = feats.map(f => { const s = gbxScores(GBX_POLICY, f); return s[1] - s[0]; });
    const isBtn = x => x.kind === 'button' || x.kind === 'link';
    const tried = i => memory[gbxMemKey(obs, cands[i])] || 0;
    // Guard 1: a field that was tried twice and is still not answered is left alone, so the run moves on.
    // A drop-down that already holds a choice is not opened again.
    // A field that asks for an identity or payment number is never typed into.
    // Rules written by the person. "never" and "skip" take controls away; "answer" and "always choose" pick
    // the answer of a question and close that question to the model; "click" presses a named button.
    const qOf = c => (c.qtext || '') + ' ' + (c.kind === 'radio' || c.kind === 'checkbox' || c.kind === 'option' ? '' : (c.label || '')) + ' ' + (c.name || '');
    const banned = new Set(), locked = new Set();
    let forced = null, clickForced = null;
    const pickOpt = (idx, r) => {
      const lab = i => norm(cands[i].label);
      let j = idx.find(i => r.v.some(v => lab(i) === norm(v)));
      if (j === undefined) j = idx.find(i => hit(cands[i].label, r.v));
      const n = parseFloat(r.say);
      if (j === undefined && /^\d+(\.\d+)?$/.test(String(r.say).trim())) j = idx.find(i => {  // "25" fits "25-34" and "18 or older"
        const m = (cands[i].label.match(/\d+/g) || []).map(Number), l = lab(i);
        return m.length >= 2 ? m[0] <= n && n <= m[1] : m.length === 1 && (/\+|or (older|more|over)|eller (eldre|mer)|og over/.test(l) ? n >= m[0] : /under|below|less than|yngre/.test(l) ? n < m[0] : false); });
      return j === undefined ? -1 : j;
    };
    if (rules.length) {
      cands.forEach((c, i) => {
        if (rules.some(r => r.type === 'avoid' && hit(c.label, r.q))) banned.add(i);
        else if (!isBtn(c) && rules.some(r => r.type === 'skip' && hit(qOf(c), r.q))) banned.add(i);
      });
      const byGroup = new Map();
      cands.forEach((c, i) => { if (c.group && !isBtn(c)) { if (!byGroup.has(c.group)) byGroup.set(c.group, []); byGroup.get(c.group).push(i); } });
      for (const r of rules) {
        if (r.type !== 'answer' && r.type !== 'prefer') continue;
        for (const idx of byGroup.values()) {
          const c0 = cands[idx[0]];
          if (idx.some(i => locked.has(i) || banned.has(i))) continue;
          if (r.type === 'answer' && !hit(qOf(c0), r.q)) continue;
          if (['radio', 'checkbox', 'option'].includes(c0.kind)) {
            const j = pickOpt(idx, r);
            if (j < 0) continue;
            idx.forEach(i => locked.add(i));
            if (!cands[j].checked && tried(j) < 2 && !forced) forced = {i: j, rule: r};
          } else if (r.type === 'answer' && !c0.combo && !c0.sens) {
            locked.add(idx[0]);
            if (String(c0.text || '').trim() !== String(r.say).trim() && tried(idx[0]) < 2 && !forced) forced = {i: idx[0], text: String(r.say), rule: r};
          }
        }
      }
      for (const r of rules) {
        if (r.type !== 'click' || clickForced) continue;
        const btn = allI => allI.filter(i => isBtn(cands[i]) && !banned.has(i) && tried(i) < 1);
        const pool = btn(cands.map((_, i) => i));
        let j = pool.find(i => r.q.some(v => norm(cands[i].label) === norm(v)));
        if (j === undefined) j = pool.find(i => hit(cands[i].label, r.q));
        if (j !== undefined) clickForced = {i: j, rule: r};
      }
    }
    const spent = i => banned.has(i) || locked.has(i) || !isBtn(cands[i]) && (tried(i) >= 2 || !!cands[i].sens || (cands[i].combo && !!String(cands[i].text || '').trim()));
    const top = idx => { let a = -1; idx.forEach(i => { if (a < 0 || score[i] > score[a]) a = i; }); return a; };
    const allIdx = cands.map((_, i) => i);
    let a = top(allIdx.filter(i => !spent(i)));
    if (a < 0) a = top(allIdx.filter(i => !banned.has(i) && !locked.has(i)));
    if (a < 0 && forced) a = forced.i;
    if (a < 0) return {done: true, reason: 'unconfirmed', why: 'Nothing is left on this page that your rules allow the agent to use'};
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
    // Guard 4: before going on, an answer that contradicts the respondent profile is put right. The gender
    // that was ticked must be the profile's, and an age or birth year that was typed must be the profile's.
    if (!popOpen && isBtn(cands[a]) && gbxIsForward(cands[a].label || '')) {
      let fix = allIdx.find(i => !isBtn(cands[i]) && !spent(i) && !cands[i].checked && feats[i].includes('pm_match') &&
        ['radio', 'option'].includes(cands[i].kind) &&
        allIdx.some(j => cands[j].group === cands[i].group && cands[j].checked && feats[j].includes('pm_mismatch')));
      if (fix === undefined) fix = allIdx.find(i => TEXTK.includes(cands[i].kind) && !cands[i].combo && !spent(i) && String(cands[i].text || '').trim() &&
        ['age', 'year'].includes(gbxKindHint(cands[i], '')) && String(cands[i].text).trim() !== gbxTextFor(gbxKindHint(cands[i], ''), persona));
      if (fix !== undefined) { a = fix; guard = 'An answer did not match the respondent profile, so it is corrected before going on.'; }
    }
    // A page with nothing but buttons: the model's favourite way forward is taken, or the one button there is.
    if (cands.every(isBtn) && !gbxIsForward(cands[a].label || '') && !(clickForced)) {
      const usable = allIdx.filter(i => !banned.has(i) && !gbxIsBackOrQuit(cands[i].label || ''));
      const fwd = usable.filter(i => gbxIsForward(cands[i].label || ''));
      const lone = usable.filter(i => cands[i].kind === 'button');
      if (fwd.length) a = top(fwd);
      else if (lone.length === 1 && (!String(cands[lone[0]].label || '').trim() || cands[lone[0]].submit)) {
        a = lone[0]; guard = 'It is the only button on the page, so it is used to go on.'; }
      else return {done: true, reason: 'unconfirmed', why: 'Only buttons or links found, and none of them clearly leads on. Completion is unconfirmed'};
    }
    // The person's rules have the last word on what is done, inside the limits above.
    let byRule = null;
    if (forced && (!popOpen || cands[forced.i].popup)) { a = forced.i; byRule = forced.rule; guard = null; }
    if (clickForced && (!gbxIsForward(cands[clickForced.i].label || '') || (!byRule && isBtn(cands[a])))) { a = clickForced.i; byRule = clickForced.rule; guard = null; }
    const best = score[a];
    const c = cands[a];
    // such a field, still empty and demanded by the page, ends the run: a person has to fill it in
    const idField = allIdx.find(i => cands[i].sens && !String(cands[i].text || '').trim() && (cands[i].required || cands[i].gerror));
    if (idField !== undefined && isBtn(c))
      return {done: true, reason: 'sensitive', why: 'This page asks for an identity or payment number (“' +
        (cands[idField].qtext || cands[idField].label || '').replace(/\s*\*\s*$/, '').slice(0, 50) + '”). The agent leaves that to you'};
    const key = gbxMemKey(obs, c);
    if ((memory[key] || 0) >= 3) {
      const left = [...new Set(allIdx.filter(i => !isBtn(cands[i]) && feats[i].includes('g_unanswered')).map(i => (cands[i].qtext || cands[i].label || cands[i].kind).slice(0, 50)))];
      return {done: true, stuck: true, reason: 'stuck', why: 'The page did not change after “' + (c.label || c.kind).slice(0, 40) + '” was used four times' +
        (left.length ? '. Still open: ' + left.slice(0, 3).join(' / ') : '')};
    }
    let text = null, value = null, tkind = null;
    if (c.combo) { /* opened below, not typed into */ }
    else if (TEXTK.includes(c.kind)) {
      if (byRule && forced && forced.i === a && forced.text !== undefined) { text = forced.text; tkind = 'rule'; }
      else {
        const s = gbxScores(GBX_TEXT, feats[a]); tkind = gbxKindHint(c, GBX_TEXT_KINDS[s.indexOf(Math.max(...s))]); text = gbxTextFor(tkind, persona);
        const fit = gbxTyped(c, persona, text);
        if (fit !== text) { text = fit; tkind = c.itype && c.itype !== 'text' ? c.itype : 'date'; }
      }
    } else if (c.kind === 'range' && byRule && forced && forced.i === a && forced.text !== undefined) { value = forced.text;
    } else if (c.kind === 'range') {
      const lo = parseFloat(c.min || 0), hi = parseFloat(c.max || 100);
      value = String(Math.round(lo + (hi - lo) * {pos: 0.85, neu: 0.55, neg: 0.15}[persona.disposition]));
    }
    const entry = {what: c.combo ? 'open list' : text !== null ? 'type' : value !== null ? 'set slider' : 'click', kind: c.kind, label: (c.label || '').slice(0, 90),
                   question: (c.qtext || '').slice(0, 140), text: text !== null ? text : (value || ''), textKind: tkind,
                   rule: byRule ? 'YOUR RULE: ' + byRule.text : gbxExplain(GBX_POLICY, feats[a]), score: best,
                   submit: (c.kind === 'button' || c.kind === 'link') && SUBMIT_RX.test(c.label || '')};
    if (guard) entry.guard = guard;
    if (byRule) entry.ruleId = byRule.id;
    const rec = __gbxEls[c.id], el = rec.el, t = rec.target;
    if (opts.dry) {
      if (opts.mark) mark(t);
      if (!opts.lean) return {done: false, key, entry, feats, obs};
      // where the control is on screen, for the pointer the panel draws before acting
      if (!opts.quiet) try { t.scrollIntoView({block: 'center'}); } catch (e) {}
      const r = t.getBoundingClientRect();
      return {done: false, key, entry, at: {x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2}};
    }
    unmark();
    if (opts.real && globalThis.gbxSpot && ['radio', 'checkbox', 'button', 'link'].includes(c.kind)) {
      try { t.scrollIntoView({block: 'center', behavior: 'instant'}); } catch (e) {}
      const spot = gbxSpot(t);
      if (spot) gbxAim(t);
      if (spot) return {done: false, key, entry, real: {do: 'click', ...spot}};
    }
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
