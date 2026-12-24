// Eyes for the general agent: every control a person could use on this page, with the name a person would call it by.
// gbxScan() returns {cands, title, url, dialog}; the elements are kept in globalThis.__gbxScanEls by id.
// Unlike page.js (which keeps to the survey and leaves out menus and footers) this lists the whole page,
// open shadow roots included. Frames are scanned one by one by the engine.
globalThis.gbxScan = opts => {
  const wantCtx = !opts || opts.ctx !== false;  // the text around each control is slow to read on a long page; only some steps need it
  const SEL = 'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],' +
    '[role=switch],[role=option],[role=combobox],[role=textbox],[role=searchbox],[contenteditable=""],[contenteditable=true],[onclick],[tabindex]';
  const ROLEKIND = {button: 'button', link: 'link', tab: 'tab', menuitem: 'menuitem', checkbox: 'checkbox', radio: 'radio', switch: 'switch',
    option: 'option', combobox: 'combo', textbox: 'text', searchbox: 'text'};
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) : s; };
  const txt = (el, n = 120) => el ? clip(el.innerText || el.textContent, n) : '';
  const shown = el => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const vw = innerWidth, vh = innerHeight;
  const byId = ids => clip(ids.split(/\s+/).map(i => txt(document.getElementById(i))).join(' '), 120);
  const kindOf = el => {
    const tag = el.tagName, type = (el.getAttribute('type') || '').toLowerCase(), role = (el.getAttribute('role') || '').toLowerCase();
    if (tag === 'INPUT') {
      if (type === 'hidden' || type === 'file') return null;
      if (type === 'checkbox' || type === 'radio') return role === 'switch' ? 'switch' : type;
      if (['submit', 'button', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'password') return 'password';
      return role === 'combobox' ? 'combo' : 'text';
    }
    if (ROLEKIND[role]) return ROLEKIND[role];
    if (tag === 'TEXTAREA') return 'textarea';
    if (tag === 'SELECT') return 'select';
    if (tag === 'A') return 'link';
    if (tag === 'BUTTON' || tag === 'SUMMARY') return 'button';
    if (el.isContentEditable) return 'textarea';
    return 'other';
  };
  const before = el => {  // the words that stand in front of a field that has no label of its own
    for (let a = el, hops = 0; a && a !== document.body && hops < 3; a = a.parentElement, hops++) {
      const p = a.previousElementSibling;
      if (p && !p.querySelector('input,select,textarea,button') && shown(p)) { const t = txt(p, 80); if (t && t.length <= 60) return t; }
      if (a.tagName === 'TD' && p) { const t = txt(p, 80); if (t) return t; }
    }
    return ''; };
  const nameOf = (el, kind) => {
    const lby = el.getAttribute('aria-labelledby'), al = el.getAttribute('aria-label');
    if (lby && byId(lby)) return byId(lby);
    if (al) return clip(al, 120);
    const tag = el.tagName, field = ['text', 'password', 'textarea', 'select', 'combo', 'checkbox', 'radio', 'switch'].includes(kind) && tag !== 'BUTTON';
    if (field && (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')) {
      const lb = el.labels && [...el.labels].map(l => { const c = l.cloneNode(true); c.querySelectorAll('select,textarea,input,button').forEach(x => x.remove()); return txt(c); }).find(Boolean);
      if (lb) return lb;
      if (kind === 'checkbox' || kind === 'radio' || kind === 'switch') {  // loose text right after the box
        let s = el.nextSibling, acc = '';
        while (s && !(s.nodeType === 1 && /^(INPUT|BR|SELECT|TEXTAREA|BUTTON|DIV|P|LI|TR)$/.test(s.tagName))) { acc += s.textContent; s = s.nextSibling; }
        if (clip(acc, 120)) return clip(acc, 120);
      }
      return el.title || before(el) || '';
    }
    if (tag === 'INPUT') return el.value || (el.type === 'submit' ? 'Submit' : el.type === 'reset' ? 'Reset' : '') || el.alt || el.title || '';
    const own = txt(el);
    if (own) return own;
    const pic = el.querySelector('img[alt],[aria-label],[title]'), svgT = el.querySelector('svg title');
    return clip((pic && (pic.getAttribute('alt') || pic.getAttribute('aria-label') || pic.getAttribute('title'))) || (svgT && txt(svgT)) || el.title || el.getAttribute('alt') || '', 120);
  };
  const hint = el => clip([el.id, el.getAttribute('name'), el.getAttribute('data-testid'), el.getAttribute('data-action'),
    (el.getAttribute('class') || '').split(/\s+/).filter(c => /search|menu|close|next|prev|back|cart|login|user|account|settings|submit|send|play|share|like|edit|delete|add|remove/i.test(c)).join(' ')]
    .filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' '), 80);
  const BOX = 'li,tr,article,fieldset,[role=group],[role=radiogroup],[role=listitem],[role=row],[class*=card i],[class*=item i],[class*=product i],[class*=row i],[class*=question i]';
  const DLG = 'dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]';
  const banner = el => { const b = el.closest('[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i]');
    return !!b && /fixed|sticky/.test(getComputedStyle(b).position); };
  const regionOf = el => el.closest(DLG) || banner(el) ? 'dialog' : el.closest('nav,[role=navigation]') ? 'nav' : el.closest('header,[role=banner]') ? 'header'
    : el.closest('footer,[role=contentinfo]') ? 'footer' : el.closest('aside') ? 'aside' : el.closest('form') ? 'form' : 'main';

  const found = [], seen = new Set(), rows = new Set(), tip = e => e.getAttribute('aria-label') || e.getAttribute('title') || e.getAttribute('data-tooltip') || '';
  let budget = 12000;
  const walk = root => {
    for (const el of root.querySelectorAll('*')) {
      if (budget-- < 0) return;
      if (el.shadowRoot) walk(el.shadowRoot);
      if (el.matches(SEL)) { if (el.tagName !== 'INPUT' || el.type !== 'hidden') found.push(el); continue; }
      // something that only looks clickable: a pointer cursor on an element that is not inside a real control
      if (/^(DIV|SPAN|LI|IMG|svg|TD|P|I|LABEL)$/.test(el.tagName) && found.length < 1500 && el.childElementCount <= 4) {
        const cs = getComputedStyle(el);
        if (cs.cursor === 'pointer' && !el.closest(SEL) && !(el.tagName === 'LABEL' && (el.control || el.querySelector('input,select,textarea')))) {
          // several icons side by side, each with a name of its own, are several controls and not one
          if (!(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer')) { if (!tip(el) && [...el.children].filter(k => tip(k) && !k.matches(SEL)).length > 1) rows.add(el); else found.push(el); }
          else if (rows.has(el.parentElement) && (tip(el) || txt(el, 60))) found.push(el);
        }
      }
    }
  };
  walk(document);
  const dialogOpen = [...document.querySelectorAll(DLG)].some(shown);
  const cands = [], els = {};
  for (const el of found) {
    if (seen.has(el)) continue; seen.add(el);
    const kind = kindOf(el);
    if (!kind) continue;
    let target = el;
    if (!shown(el)) {  // a real box hidden behind a drawn one: its label is what gets clicked
      if (kind !== 'checkbox' && kind !== 'radio' && kind !== 'switch') continue;
      target = el.labels && [...el.labels].find(shown);
      if (!target) continue;
    }
    if (kind === 'other') { const up = el.parentElement && el.parentElement.closest('a[href],button,[role=button],[role=link]'); if (up) continue; if (!tip(el) && el.childElementCount && !txt(el, 60)) { const k = [...el.querySelectorAll('[aria-label],[title]')].filter(shown); if (k.length === 1) target = k[0]; } }
    if (el.tagName !== 'INPUT' && el.tagName !== 'SELECT' && el.tagName !== 'TEXTAREA' && ['checkbox', 'radio', 'switch', 'combo'].includes(kind) && el.querySelector('input,select')) continue;
    const r = target.getBoundingClientRect(), box = wantCtx || kind === 'radio' || kind === 'option' ? el.closest(BOX) : null, label = nameOf(el, kind);
    const boxText = box ? txt(box, 400) : '';
    const c = {id: cands.length, kind, label, itype: el.tagName === 'INPUT' ? (el.type || 'text') : '', auto: el.getAttribute('autocomplete') || '',
      alts: [el.getAttribute('placeholder'), hint(el), el.title, kind === 'link' ? (el.getAttribute('href') || '').split(/[?#]/)[0].split('/').filter(Boolean).pop() : '']
        .map(a => clip(a, 80)).filter(a => a && a !== label),
      ctx: boxText && boxText.length <= 300 ? boxText : '', region: regionOf(el),
      inView: r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
      checked: el.tagName === 'INPUT' ? !!el.checked : /^true$/.test(el.getAttribute('aria-checked') || el.getAttribute('aria-selected') || ''),
      value: kind === 'select' ? clip(el.selectedOptions && el.selectedOptions[0] && !/^\s*(-+|select|choose|please|velg)/i.test(el.selectedOptions[0].text) && el.value ? el.selectedOptions[0].text : '', 80)
        : ['text', 'password', 'textarea', 'combo'].includes(kind) ? clip(el.value !== undefined ? el.value : el.textContent, 200) : '',
      options: kind === 'select' ? [...el.options].map(o => clip(o.text, 80)) : null,
      submit: (el.tagName === 'INPUT' && el.type === 'submit') || (el.tagName === 'BUTTON' && el.type !== 'button' && el.type !== 'reset' && !!el.form),
      focused: document.activeElement === el, dlg: false, href: kind === 'link' ? el.href || '' : ''};
    c.dlg = c.region === 'dialog';
    if (c.kind === 'password') c.value = c.value ? '\u2022' : '';  // a typed password never leaves the page
    els[c.id] = {el, target};
    cands.push(c);
  }
  globalThis.__gbxScanEls = els;
  return {cands, title: document.title, url: location.href, dialog: dialogOpen || cands.some(c => c.dlg), modal: dialogOpen};
};
