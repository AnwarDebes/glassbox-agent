// Eyes: list the controls of the survey on this page.
// One file, used both by the Chrome extension and by the Python trainer (agent.py reads it).
// gbxObserve() returns {cands, error, url, stop}; the elements themselves are kept in window.__gbxEls by id.
globalThis.gbxObserve = function () {
  const txt = el => (el ? (el.innerText || el.textContent || '') : '').replace(/\s+/g, ' ').trim();
  const shown = el => { if (!el) return false; const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const vis = el => shown(el) && getComputedStyle(el).opacity !== '0';
  const role = el => (el.getAttribute('role') || '').toLowerCase();
  const CHROME = 'nav,header,footer,aside,[role=navigation],[role=banner],[role=contentinfo],[role=search],[role=menu],[role=menubar],[role=toolbar],[role=tablist],[role=dialog][aria-label*=cookie i]';
  document.querySelectorAll('[data-gbx]').forEach(e => e.removeAttribute('data-gbx'));

  // 1. every control that a person could use
  let ctrls = [];
  for (const el of document.querySelectorAll('input,textarea,select,button,a[href],[role=radio],[role=checkbox],[role=switch],[role=button]')) {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    const tag = el.tagName, type = (el.getAttribute('type') || '').toLowerCase(), r = role(el);
    let kind = null;
    if (tag === 'INPUT' && type === 'hidden') continue;
    if (r === 'radio') kind = 'radio';
    else if (r === 'checkbox' || r === 'switch') kind = 'checkbox';
    else if (tag === 'INPUT') {
      if (type === 'hidden' || type === 'file' || type === 'search' || type === 'password') continue;
      if (['radio', 'checkbox', 'range', 'number'].includes(type)) kind = type;
      else if (['submit', 'button', 'reset', 'image'].includes(type)) kind = 'button';
      else kind = 'text';
    } else if (tag === 'TEXTAREA') kind = 'textarea';
    else if (tag === 'SELECT') kind = 'select';
    else if (tag === 'BUTTON' || r === 'button') kind = 'button';
    else if (tag === 'A') kind = 'link';
    else continue;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && el.querySelector('input,select,textarea')) {
      if (kind === 'radio' || kind === 'checkbox') continue;  // an ARIA wrapper around a real input: the input is listed
    }
    // where to click: the control itself, or what stands in for it when the real input is hidden behind a graphic
    let target = el;
    if (!vis(el)) {
      if (tag !== 'INPUT' || (kind !== 'radio' && kind !== 'checkbox')) continue;
      const lb = el.labels && [...el.labels].find(shown);
      let anc = el.parentElement, hops = 0;
      while (anc && !shown(anc) && hops++ < 4) anc = anc.parentElement;
      target = lb || (shown(el) ? el : anc);
      if (!target || !shown(target)) continue;
    }
    if (el.closest(CHROME)) continue;
    if ((kind === 'text') && /search|filter/i.test((el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.name || ''))) continue;
    ctrls.push({el, kind, target, type});
  }

  // 2. keep to the survey: when one form holds most of the questions, leave out what is outside it
  const answers = ctrls.filter(c => c.kind !== 'button' && c.kind !== 'link');
  if (answers.length >= 2) {
    const count = new Map();
    answers.forEach(c => { const f = c.el.closest('form'); if (f) count.set(f, (count.get(f) || 0) + 1); });
    let root = null, best = 0;
    count.forEach((n, f) => { if (n > best) { best = n; root = f; } });
    if (root && best >= 2 && best >= 0.6 * answers.length) {
      const near = [root, root.parentElement, root.parentElement && root.parentElement.parentElement].filter(Boolean);
      ctrls = ctrls.filter(c => root.contains(c.el) ||
        (c.kind === 'button' && near.some(n => n !== document.body && n !== document.documentElement && n.contains(c.el))));
    }
  }

  // 3. group options into questions
  let uid = 0;
  const groups = new Map();
  const byName = new Map();
  ctrls.forEach(c => { if ((c.kind === 'radio' || c.kind === 'checkbox') && c.el.name) {
    const k = c.kind + '|' + c.el.name; byName.set(k, (byName.get(k) || 0) + 1); } });
  const optEls = ctrls.filter(c => c.kind === 'radio' || c.kind === 'checkbox');
  const others = ctrls.filter(c => !['radio', 'checkbox', 'button', 'link'].includes(c.kind)).map(c => c.el);
  const tagOf = new Map();
  for (const c of ctrls) {
    const el = c.el; c.g = null;
    if (c.kind === 'button' || c.kind === 'link') continue;
    if (c.kind === 'radio' || c.kind === 'checkbox') {
      if (el.name && byName.get(c.kind + '|' + el.name) >= 2) c.g = 'n:' + c.kind + el.name;
      else {
        // no shared name: the smallest box that holds this option and at least one more of its kind, and no
        // other sort of question, is the question (a table row, a radiogroup, a list)
        let box = el.closest('[role=radiogroup],[role=group],[role=listbox]');
        if (!box) {
          let a = el.parentElement, hops = 0;
          while (a && a !== document.body && a.tagName !== 'FORM' && hops++ < 6) {
            const same = optEls.filter(o => o.kind === c.kind && a.contains(o.el)).length;
            if (same >= 2) { if (!others.some(o => a.contains(o))) box = a; break; }
            a = a.parentElement;
          }
        }
        if (box) { if (!tagOf.has(box)) tagOf.set(box, 'b' + (++uid)); c.g = tagOf.get(box) + c.kind; }
        else c.g = 'e' + (++uid);
      }
    } else c.g = 'e' + (++uid);
    if (!groups.has(c.g)) groups.set(c.g, []);
    groups.get(c.g).push(c);
  }

  // 4. labels
  const all = ctrls.map(c => c.el);
  const skip = new Set();  // nodes that hold an option's own label, left out of the question text
  const qtextOf = node => { let acc = '';
    const walk = n => { for (const ch of n.childNodes) {
      if (skip.has(ch)) continue;
      if (ch.nodeType === 3) acc += ' ' + ch.textContent;
      else if (ch.nodeType === 1 && !/^(SCRIPT|STYLE|SELECT|OPTION|TEXTAREA)$/.test(ch.tagName)) {
        const cs = getComputedStyle(ch);
        if (cs.display !== 'none' && cs.visibility !== 'hidden') walk(ch); } } };
    walk(node); return acc.replace(/\s+/g, ' ').trim(); };
  const colHeader = el => {  // for an option in a table cell: the text at the top of its column
    const td = el.closest('td,th'); if (!td) return '';
    const tr = td.parentElement, table = td.closest('table'); if (!table) return '';
    const ci = [...tr.children].indexOf(td), hr = table.querySelector('tr');
    if (!hr || hr === tr || !hr.children[ci] || hr.querySelector('input,select,textarea,[role=radio],[role=checkbox]')) return '';
    return txt(hr.children[ci]);
  };
  const labelOf = c => { const el = c.el;
    if (c.kind === 'button' || c.kind === 'link') return (el.tagName === 'INPUT' ? el.value : txt(el)) || el.getAttribute('aria-label') || el.title || '';
    const opt = c.kind === 'radio' || c.kind === 'checkbox';
    if (opt) { const h = colHeader(el); if (h) { const td = el.closest('td,th'); if (td) skip.add(td); return h; } }
    if (role(el)) { skip.add(el); return txt(el) || el.getAttribute('aria-label') || ''; }
    const al = el.getAttribute('aria-label'); if (al && !opt) return al;
    if (el.labels && el.labels.length) { const t = txt(el.labels[0]); if (t) { if (opt) [...el.labels].forEach(l => skip.add(l)); return t; } }
    if (al) return al;
    const lby = el.getAttribute('aria-labelledby');
    if (lby) { const t = lby.split(/\s+/).map(i => txt(document.getElementById(i))).join(' ').trim(); if (t) return t; }
    if (opt) {
      const td = el.closest('td,th');
      if (td) { const own = txt(td); if (own) { skip.add(td); return own; } }
      let s = el.nextSibling, acc = '';
      while (s && !(s.nodeType === 1 && /^(INPUT|BR|SELECT|TEXTAREA|BUTTON|DIV|P|LI|TR|LABEL)$/.test(s.tagName))) { acc += s.textContent; skip.add(s); s = s.nextSibling; }
      return acc.replace(/\s+/g, ' ').trim();
    }
    return el.getAttribute('placeholder') || '';
  };
  const errRe = /this (question|field) is required|please answer|must be answered|answer is required|is mandatory|response required/i;
  const hasErr = n => !!n && ([...n.querySelectorAll('[role=alert],[class*=err],[class*=invalid],[class*=warn]')].some(e => vis(e) && txt(e)) || errRe.test(txt(n)));

  // 5. output
  const out = []; let id = 0;
  globalThis.__gbxEls = {};
  for (const c of ctrls) {
    const el = c.el;
    const base = {kind: c.kind, itype: c.type, group: c.g, name: el.name || el.dataset.name || '',
                  val: el.dataset.value !== undefined ? el.dataset.value : (el.value || ''), text: '', checked: false, submit: false, optIndex: -1};
    c.first = out.length;
    c.target.setAttribute('data-gbx', id);
    globalThis.__gbxEls[id] = {el, target: c.target, kind: c.kind};
    if (c.kind === 'select') {
      [...el.options].forEach((o, oi) => out.push({...base, id, kind: 'option', label: txt(o), checked: oi === el.selectedIndex, optIndex: oi, val: o.value}));
    } else {
      const ar = el.getAttribute('aria-checked');
      out.push({...base, id, label: labelOf(c),
        checked: (role(el) && ar !== null) ? ar === 'true' : !!el.checked,
        text: ['text', 'textarea', 'number', 'range'].includes(c.kind) ? el.value : '',
        submit: c.type === 'submit' || (el.tagName === 'BUTTON' && c.type !== 'button' && c.type !== 'reset' && !!el.form),
        min: el.min || '', max: el.max || ''});
    }
    c.last = out.length; id++;
  }
  for (const [k, m] of groups) {
    const mine = new Set(m.map(c => c.el));
    const foreign = n => all.some(e => !mine.has(e) && n.contains(e));
    let node = m[0].el.parentElement;
    while (node && !m.every(c => node.contains(c.el))) node = node.parentElement;
    let q = '';
    if (node && !foreign(node)) {
      while (node.parentElement && !['BODY', 'FORM', 'HTML'].includes(node.parentElement.tagName) && !foreign(node.parentElement)) node = node.parentElement;
      q = qtextOf(node);
    } else {
      let p = m[0].el.previousElementSibling; q = txt(p); node = null;
    }
    const entries = []; m.forEach(c => { for (let i = c.first; i < c.last; i++) entries.push(out[i]); });
    q = q.slice(0, 300);
    const req = m.some(c => c.el.required || c.el.getAttribute('aria-required') === 'true') || /\*|\(required\)/.test(q);
    const ge = hasErr(node);
    entries.forEach(e => { e.qtext = q; e.required = req; e.gerror = ge; });
  }
  const error = hasErr(document.body);
  // A page without fields is not evidence of submission. These observations can only
  // end a run. They never supply new actions or change the model's input features.
  function stopReason() {
    const text = document.body?.innerText || '';
    const human = /\b(?:verify|confirm|prove) (?:that )?you(?: are|'re|’re) (?:a )?human\b|\b(?:human verification|i(?: am|'m|’m) not a robot|bekreft at du er et menneske)\b/i;
    if (human.test(text.replace(/\s+/g, ' ')))
      return {reason: 'verification', why: 'This page asks for human verification'};
    if (out.some(c => c.kind !== 'button' && c.kind !== 'link')) return null;

    const lines = text.split('\n').map(s => s.trim());
    if (lines.some(s => /^(?:survey (?:closed|expired)|this survey is (?:closed|no longer available)|you (?:do not|did not) qualify(?: for this survey)?)[.!]?$/i.test(s)))
      return {reason: 'closed', why: 'The survey is closed or unavailable'};
    // Recognize a SurveyJS receipt before applying the generic error heuristic.
    const receipt = document.querySelector('.sd-completedpage');
    if (!out.length && vis(receipt) && /^Thanks for your feedback[.!]/i.test(txt(receipt)))
      return {reason: 'completed', why: 'SurveyJS displays its feedback confirmation'};
    if (error) return {reason: 'error', why: 'The page reports an error and has no supported answer fields'};
    if (lines.some(s => /^(?:your (?:response|answers?) (?:has|have) been (?:recorded|submitted)|all done, thanks|survey completed)[.!]?$/i.test(s)))
      return {reason: 'completed', why: 'The page shows a completion message'};

    if (!out.length) return {reason: 'unconfirmed', why: 'No visible controls or completion message found'};
    // A group of plain buttons under a question may represent choices. Report it
    // without treating the buttons as fields or guessing which one to press.
    if (lines.some(s => s.endsWith('?'))) {
      const siblings = new Map();
      for (const c of out) {
        if (c.kind !== 'button' || c.submit || !c.label) continue;
        const parent = globalThis.__gbxEls[c.id].el.parentElement;
        siblings.set(parent, (siblings.get(parent) || 0) + 1);
      }
      const size = Math.max(0, ...siblings.values());
      if (size >= 2) return {reason: 'unsupported',
        why: size + ' buttons may be answer choices. This layout needs manual review'};
    }
    return null;
  }
  return {cands: out, error, url: location.pathname, stop: stopReason()};
};
