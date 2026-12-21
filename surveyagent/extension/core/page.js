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
  const comboOf = lb => lb && (lb.id && document.querySelector('[aria-controls~="' + CSS.escape(lb.id) + '"],[aria-owns~="' + CSS.escape(lb.id) + '"]') ||
    document.querySelector('[role=combobox][aria-expanded=true],[aria-haspopup=listbox][aria-expanded=true]'));
  for (const el of document.querySelectorAll('input,textarea,select,button,a[href],[role=radio],[role=checkbox],[role=switch],[role=button],[role=combobox],[role=option]')) {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    const tag = el.tagName, type = (el.getAttribute('type') || '').toLowerCase(), r = role(el);
    let kind = null, combo = false, owner = null;
    if (tag === 'INPUT' && type === 'hidden') continue;
    if (r === 'option') {
      // an option of a list that is open on the page; the options of a closed list are not on offer yet
      const lb = el.closest('[role=listbox]');
      if (tag === 'OPTION' || !lb || !vis(lb) || !vis(el)) continue;
      kind = lb.getAttribute('aria-multiselectable') === 'true' ? 'checkbox' : 'radio';
      owner = comboOf(lb);
    } else if (r === 'combobox' || (el.getAttribute('aria-haspopup') === 'listbox' && tag !== 'SELECT')) {
      // a drop-down that is built from boxes and script: it reads as a field, and is opened instead of typed into
      if (tag === 'SELECT') kind = 'select'; else { kind = 'text'; combo = true; }
    }
    else if (r === 'radio') kind = 'radio';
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
      if (kind === 'radio' || kind === 'checkbox' || combo) continue;  // an ARIA wrapper around a real input: the input is listed
    }
    // where to click: the control itself, or what stands in for it when the real input is hidden behind a graphic
    let target = el;
    if (!vis(el)) {
      if (tag !== 'INPUT' || (kind !== 'radio' && kind !== 'checkbox')) continue;
      const lb = el.labels && [...el.labels].find(shown);
      // An input inside a part of the page that is not displayed (another step of the form) has no boxes at
      // all and is not on offer. One that is only drawn over by a graphic still has a box of its own.
      let anc = null;
      if (!lb && el.getClientRects().length) { let hops = 0; anc = el.parentElement;
        while (anc && !shown(anc) && hops++ < 4) anc = anc.parentElement;
        if (anc && anc.querySelectorAll('input,select,textarea').length !== 1) anc = null; }
      target = lb || (shown(el) ? el : anc);
      if (!target || !shown(target)) continue;
    }
    if (el.closest(CHROME)) continue;
    if ((kind === 'text') && !combo && /search|filter/i.test((el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.name || ''))) continue;
    ctrls.push({el, kind, target, type: combo && tag !== 'INPUT' ? 'text' : type, combo, owner, popup: r === 'option' && !!owner});
  }

  const inner = new Set();
  for (const c of ctrls) { if (!c.combo) continue;
    let box = c.el.parentElement, hops = 0;
    while (box && hops++ < 3 && box.parentElement && box.parentElement.querySelectorAll('input:not([type=hidden]),select,textarea,[role=combobox]').length <= 1) box = box.parentElement;
    if (box) ctrls.forEach(b => { if (b.kind === 'button' && b.el !== c.el && box.contains(b.el)) inner.add(b); }); }
  if (inner.size) ctrls = ctrls.filter(c => !inner.has(c));

  // 2. keep to the survey: when one form holds most of the questions, leave out what is outside it
  const answers = ctrls.filter(c => c.kind !== 'button' && c.kind !== 'link');
  if (answers.length >= 2) {
    const count = new Map();
    answers.forEach(c => { const f = c.el.closest('form'); if (f) count.set(f, (count.get(f) || 0) + 1); });
    let root = null, best = 0;
    count.forEach((n, f) => { if (n > best) { best = n; root = f; } });
    if (root && best >= 2 && best >= 0.6 * answers.length) {
      const near = [root, root.parentElement, root.parentElement && root.parentElement.parentElement].filter(Boolean);
      ctrls = ctrls.filter(c => root.contains(c.el) || c.popup ||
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
  const others = ctrls.filter(c => !['radio', 'checkbox', 'button', 'link'].includes(c.kind) && !c.combo).map(c => c.el);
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
    if (c.kind === 'button' || c.kind === 'link') {
      const own = (el.tagName === 'INPUT' ? el.value : txt(el)) || el.getAttribute('aria-label') || el.title || '';
      if (own) return own;
      if (el.tagName === 'INPUT' && c.type === 'submit') return 'Submit';
      // a button that is only a picture: the name its picture carries, else what its markup calls it
      const pic = el.querySelector('img[alt],[aria-label],[title]'), svgT = el.querySelector('svg title');
      const alt = (pic && (pic.getAttribute('alt') || pic.getAttribute('aria-label') || pic.getAttribute('title'))) || (svgT && txt(svgT)) || el.getAttribute('alt') || '';
      if (alt.trim()) return alt.trim();
      const cls = n => (n.getAttribute && n.getAttribute('class')) || '';
      const hint = [el.id, el.getAttribute('name'), cls(el), el.getAttribute('data-action'), el.getAttribute('data-testid'), el.getAttribute('rel'),
        ...[...el.querySelectorAll('[class]')].slice(0, 4).map(cls)].join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
      const word = rx => new RegExp('(^|[^a-z])(' + rx + ')([^a-z]|$)').test(hint);
      if (word('prev|previous|back|left|tilbake|forrige')) return 'Back';
      if (word('close|dismiss|cancel|lukk|avbryt')) return 'Close';
      if (word('next|forward|continue|proceed|right|neste|videre|submit')) return 'Next';
      return '';
    }
    const opt = c.kind === 'radio' || c.kind === 'checkbox';
    const cell = opt ? el.closest('td,th') : null;
    const lone = cell && cell.querySelectorAll('input[type=radio],input[type=checkbox],[role=radio],[role=checkbox]').length === 1;
    if (opt && lone) { const h = colHeader(el); if (h) { skip.add(cell); return h; } }
    if (c.combo) { const lby = el.getAttribute('aria-labelledby');
      return (lby && lby.split(/\s+/).map(i => txt(document.getElementById(i))).join(' ').trim()) || el.getAttribute('aria-label') ||
        (el.labels && el.labels[0] && txt(el.labels[0])) || ''; }
    if (role(el)) { skip.add(el); return txt(el) || el.getAttribute('aria-label') || ''; }
    const al = el.getAttribute('aria-label'); if (al && !opt) return al;
    if (el.labels && el.labels.length) { const t = txt(el.labels[0]); if (t) { if (opt) [...el.labels].forEach(l => skip.add(l)); return t; } }
    if (al && !(opt && cell && !lone)) return al;  // in a cell that holds a whole scale the aria-label names the row, not the option
    const lby = el.getAttribute('aria-labelledby');
    if (lby) { const t = lby.split(/\s+/).map(i => txt(document.getElementById(i))).join(' ').trim(); if (t) return t; }
    if (opt) {
      if (cell && lone) { const own = txt(cell); if (own) { skip.add(cell); return own; } }
      let s = el.nextSibling, acc = '';
      while (s && !(s.nodeType === 1 && /^(INPUT|BR|SELECT|TEXTAREA|BUTTON|DIV|P|LI|TR|LABEL)$/.test(s.tagName))) { acc += s.textContent; skip.add(s); s = s.nextSibling; }
      acc = acc.replace(/\s+/g, ' ').trim();
      if (acc) return acc;
      const lb = el.labels && el.labels[0];
      const tg = c.target !== el ? c.target : null;
      const alt = (lb && (lb.title || lb.getAttribute('aria-label'))) || el.title || (tg && (tg.title || tg.getAttribute('aria-label'))) || '';
      return alt || (/^[\w .,+-]{1,24}$/.test(el.value || '') && el.value !== 'on' ? el.value : '');
    }
    return el.getAttribute('placeholder') || '';
  };
  // A field that asks for an identity or payment number is left to a person: the agent never types into it.
  const SENS_RX = /social security|\bssn\b|national (id|identity|insurance)|\b(personal|identity|id) (number|no\b)|passport|f\u00f8dselsnummer|personnummer|\btax (id|number)|driv(er|ing)'?s? licen[cs]e|(credit|debit) ?card|card ?number|\bcvv\b|\bcvc\b|security code|\biban\b|(bank )?account (number|no\b)|routing number|sort code|password|\bpin( code)?\b/i;
  const errRe = /this (question|field) is required|please answer|must be answered|answer is required|is mandatory|response required/i;
  // an error mark is a class word such as "error", "has-error", "fieldError", "invalid-feedback", "warn-msg";
  // a class that merely contains the letters (for example "theme-overrides") is not one
  const errTok = t => /(^|[-_])(err|errors?|invalid|warn(ing)?s?)([-_]|$)/i.test(t) || /(^|[a-z])(Error|Invalid|Warning)([A-Z]|[-_]|$)/.test(t) || /^(error|invalid|warning)[A-Z]/.test(t);
  const errMark = e => e.getAttribute('role') === 'alert' || [...e.classList].some(errTok);
  const hasErr = n => !!n && ([...n.querySelectorAll('[role=alert],[class*=err i],[class*=invalid i],[class*=warn i]')].some(e => errMark(e) && vis(e) && txt(e)) || errRe.test(txt(n)));

  // 5. output
  const out = []; let id = 0;
  globalThis.__gbxEls = {};
  for (const c of ctrls) {
    const el = c.el;
    const base = {kind: c.kind, itype: c.type, group: c.g, name: el.name || el.dataset.name || '',
                  val: el.dataset.value !== undefined ? el.dataset.value : (typeof el.value === 'string' ? el.value : ''), text: '', checked: false, submit: false, optIndex: -1};
    c.first = out.length;
    c.target.setAttribute('data-gbx', id);
    globalThis.__gbxEls[id] = {el, target: c.target, kind: c.kind};
    if (c.kind === 'select') {
      [...el.options].forEach((o, oi) => out.push({...base, id, kind: 'option', label: txt(o), checked: oi === el.selectedIndex, optIndex: oi, val: o.value}));
    } else {
      const ar = role(el) === 'option' ? (el.getAttribute('aria-selected') || 'false') : el.getAttribute('aria-checked');
      const label = labelOf(c);
      // what a script-built drop-down holds: its own value, else the option marked as selected in its list,
      // else the text shown in its box when that is neither a prompt nor its own name
      const shownText = () => {
        if (el.tagName === 'INPUT' && el.value) return el.value;
        const lid = (el.getAttribute('aria-controls') || el.getAttribute('aria-owns') || '').split(/\s+/)[0];
        const sel = lid && document.getElementById(lid) && document.getElementById(lid).querySelector('[role=option][aria-selected=true]');
        if (sel) return txt(sel);
        const box = el.tagName === 'INPUT' ? el.parentElement : el;
        if (!box || box.tagName === 'LABEL' || box.querySelector('label')) return '';
        let t = '';  // the text in the box, leaving out its buttons and the field itself
        for (const n of box.childNodes) {
          if (n.nodeType === 3) t += ' ' + n.textContent;
          else if (n.nodeType === 1 && n !== el && !n.matches('button,input,[role=button]') && !n.querySelector('button,input,[role=button]')) t += ' ' + txt(n); }
        t = el.tagName === 'INPUT' ? t.replace(/\s+/g, ' ').trim() : txt(el);
        return (!/[\p{L}\p{N}]{2}/u.test(t) || t.length > 80 || t === label || /^(select|choose|please|pick|-+|\.\.\.|…)/i.test(t)) ? '' : t; };
      out.push({...base, id, label, combo: !!c.combo, popup: !!c.popup,
        checked: (role(el) && ar !== null) ? ar === 'true' : !!el.checked,
        text: ['text', 'textarea', 'number', 'range'].includes(c.kind) ? (c.combo ? shownText() : el.value) : '',
        submit: c.type === 'submit' || (el.tagName === 'BUTTON' && c.type !== 'button' && c.type !== 'reset' && !!el.form),
        min: el.min || '', max: el.max || '', step: el.step || '', ph: el.getAttribute('placeholder') || '',
        maxlen: el.maxLength > 0 ? el.maxLength : 0, pattern: el.getAttribute('pattern') || ''});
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
    if (!q && (m[0].kind === 'radio' || m[0].kind === 'checkbox')) {
      const td = m[0].el.closest('td,th');
      if (td && m.every(c => td.contains(c.el))) {
        const tr = td.parentElement, table = td.closest('table'), hr = table && table.querySelector('tr');
        const ci = [...tr.children].indexOf(td), parts = [];
        const first = tr.children[0];
        if (first && first !== td && !first.querySelector('input,select,textarea,[role=radio],[role=checkbox]')) parts.push(txt(first));
        if (hr && hr !== tr && hr.children[ci] && !hr.querySelector('input,select,textarea,[role=radio],[role=checkbox]')) parts.push(txt(hr.children[ci]));
        q = parts.filter(Boolean).join(' ');
      }
    }
    if (!q && m[0].kind !== 'radio' && m[0].kind !== 'checkbox') {
      let a = m[0].el, hops = 0;
      while (a && a !== document.body && a.tagName !== 'FORM' && hops++ < 8 && !q) {
        const p = a.previousElementSibling;
        if (p && shown(p) && !p.querySelector('input,select,textarea,button')) { const t = txt(p); if (t && t.length <= 200) q = t; }
        a = a.parentElement;
      }
    }
    const entries = []; m.forEach(c => { for (let i = c.first; i < c.last; i++) entries.push(out[i]); });
    if (m[0].combo && out[m[0].first].label) q = out[m[0].first].label;
    q = q.slice(0, 300);
    const req = m.some(c => c.el.required || c.el.getAttribute('aria-required') === 'true') || /\*|\(required\)/.test(q);
    const ge = hasErr(node);
    const sens = ['text', 'number', 'textarea'].includes(m[0].kind) && !m[0].combo &&
      (SENS_RX.test(q + ' ' + out[m[0].first].label + ' ' + (m[0].el.name || '')) || /^cc-/.test(m[0].el.getAttribute('autocomplete') || ''));
    entries.forEach(e => { e.qtext = q; e.required = req; e.gerror = ge; if (sens) e.sens = true; });
  }
  for (const c of ctrls) { if (!c.popup) continue;
    const o = ctrls.find(x => x.el === c.owner), src = o && out[o.first];
    if (src) for (let i = c.first; i < c.last; i++) { out[i].qtext = src.qtext; out[i].required = src.required; } }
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
    if (vis(receipt) && txt(receipt))
      return {reason: 'completed', why: 'SurveyJS displays its completion page'};
    const doneRx = /^(?:your (?:response|answers?|submission|feedback|form) (?:has|have) been (?:recorded|submitted|received|sent|saved)|all done, thanks|survey completed?|(?:thank you|thanks)(?: very much| so much)?(?:,? ?for (?:completing|taking|filling|your (?:time|feedback|response|responses|answers|participation|submission|input))\b.*)?|(?:thank you|thanks)[.!]? your (?:response|answers?|submission|feedback) (?:has|have) been .*|(?:tusen )?takk(?: skal du ha)?(?:,? ?for (?:at du (?:deltok|svarte|tok deg tid)|din deltakelse|deltakelsen|svarene|svaret|hjelpen|tiden|tilbakemeldingen|besvarelsen)(?:[ ,].*)?)?|(?:svarene dine|svaret ditt|besvarelsen(?: din)?) er (?:sendt|registrert|lagret|mottatt).*|unders[\u00f8o]kelsen er (?:fullf[\u00f8o]rt|ferdig|avsluttet))[.!]?$/i;
    // words of thanks on a page that still offers a way forward are a welcome, not a receipt
    const onward = out.some(c => (c.kind === 'button' || c.kind === 'link') && /\b(next|continue|start|begin|proceed|submit|send|neste|videre|fortsett|begynn)\b|>\s*$/i.test(c.label || ''));
    if (!onward && lines.some(s => s.length <= 160 && doneRx.test(s)))
      return {reason: 'completed', why: 'The page shows a completion message'};
    if (error) return {reason: 'error', why: 'The page reports an error and has no supported answer fields'};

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
  let sig = 0;
  for (const c of ctrls) { if (c.kind === 'button' || c.kind === 'link' || c.popup) continue;
    const k = c.kind + '|' + (c.el.name || c.el.id || c.el.getAttribute('aria-label') || '');
    for (let i = 0; i < k.length; i++) sig = (sig * 31 + k.charCodeAt(i)) >>> 0; }
  return {cands: out, error, url: location.pathname + '#' + sig.toString(36), stop: stopReason()};
};
