// Eyes for the general agent: every control a person could use on this page, with the name a person would call it by.
// gbxScan() returns {cands, title, url, dialog}; the elements are kept in globalThis.__gbxScanEls by id.
// Unlike the form reader (form.js) this lists the whole page,
// open shadow roots included. Frames are scanned one by one by the engine.
// Web components: words that are written outside a component and shown through its slots belong to it. Airlines, banks and big office
// programs draw their forms that way. gbxWoven(el): does el show such words? gbxFlat(el): the text as a person sees it. gbxWithin(el, sel): what lies in it.
globalThis.gbxWoven = el => !!globalThis.__gbxSlots && (el.tagName === 'SLOT' || !!el.shadowRoot || !!el.querySelector('slot'));
globalThis.gbxFlat = (n, out = []) => { if (n.nodeType === 3) { out.push(n.data); return out; } if (n.nodeType !== 1 && n.nodeType !== 11) return out;
  if (n.nodeType === 1 && (/^(?:SCRIPT|STYLE|TEMPLATE|svg|OPTION|SELECT|TEXTAREA)$/.test(n.tagName) || (n.tagName !== 'SLOT' && n.checkVisibility && !n.checkVisibility()))) return out;
  const a = n.tagName === 'SLOT' ? n.assignedNodes({flatten: true}) : []; for (const k of a.length ? a : (n.shadowRoot || n).childNodes) gbxFlat(k, out); out.push(' '); return out; };
globalThis.gbxWithin = (el, sel, out = [], most = 12) => { const a = el.tagName === 'SLOT' ? el.assignedElements({flatten: true}) : []; for (const k of a.length ? a : (el.shadowRoot || el).children) { if (out.length >= most) break; if (k.matches(sel)) out.push(k); gbxWithin(k, sel, out, most); } return out; };
globalThis.gbxScan = opts => { if (globalThis.gbxLetGo) gbxLetGo();
  const wantCtx = !opts || opts.ctx !== false;  // the text around each control is slow to read on a long page; only some steps need it
  const SEL = 'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],' +
    '[role=switch],[role=option],[role=combobox],[role=textbox],[role=searchbox],[contenteditable=""],[contenteditable=true],[role=menuitemcheckbox],[role=menuitemradio],[role=treeitem],[role=slider],[role=spinbutton],[role=gridcell][tabindex],[draggable=true]:not(a):not(img),[onclick],[tabindex]:not([tabindex="-1"]),' +
    // a link without an address that works all the same: "Prev" and "Next" of an older calendar, a drawn cross
    ['[title]', '[data-handler]', '[data-event]', '[data-action]', '[data-toggle]', '[class*=prev i]', '[class*=next i]', '[class*=btn i]', '[class*=close i]'].map(x => 'a:not([href]):not([name])' + x).join(',');
  const ROLEKIND = {button: 'button', link: 'link', tab: 'tab', menuitem: 'menuitem', checkbox: 'checkbox', radio: 'radio', switch: 'switch',
    option: 'option', combobox: 'combo', textbox: 'text', searchbox: 'text', menuitemcheckbox: 'menuitem', menuitemradio: 'menuitem', treeitem: 'menuitem'};
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) : s; };
  const TXT = new Map(), txt = (el, n = 120) => { if (!el) return ''; let t = TXT.get(el); if (t === undefined) { if (gbxWoven(el)) t = gbxFlat(el).join(''); else { const all = el.textContent || ''; t = all.length > 12000 && el.childElementCount && !/^(?:STYLE|SCRIPT)$/.test((el.firstElementChild || {}).tagName || '') ? all.slice(0, 6000) : el.innerText || all; } t = String(t || '').replace(/\s+/g, ' ').trim(); TXT.set(el, t); } return t.length > n ? t.slice(0, n) : t; };
  const shown = el => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || (el.checkVisibility && !el.checkVisibility())) return false; // what lies in a part that is folded up still has its size
    const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  // drawn only while the mouse is over its row: the control has no colour yet, but it is there and can be hit
  const faint = el => { const r = el.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return false; let clear = false; for (let e = el, n = 0; e && e !== document.body && n < 7; e = e.parentElement, n++) { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || (!n && s.pointerEvents === 'none')) return false; if (s.opacity === '0') clear = true; } if (!clear) return false; const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x > 0 && y > 0 && x < innerWidth && y < innerHeight) { const h = document.elementFromPoint(x, y); return !!h && (el === h || el.contains(h)); } return !!el.closest('li,tr,[class*=row i],[class*=item i],[class*=card i],[class*=field i]'); };
  // What the page's own rules show only while the mouse is on something: ".row:hover .actions { display: flex }", the links under an entry of a menu.
  // The rules are read once, as selectors without ":hover"; a hidden control that one of them would show is listed as well (hid), and is pressed by
  // pointing at its row first.
  const hovers = () => { const S = [...document.styleSheets, ...(document.adoptedStyleSheets || [])], old = globalThis.__gbxHovers; let len = 0; for (const s of S) { try { len += s.cssRules.length; } catch (e) { len += 0.5; } } if (old && old.n === S.length && old.len === len) return old.sel;
    const out = new Set(), probe = document.createElement('i'); let left = 30000;
    const parts = t => { const l = []; let deep = 0, at = 0; for (let i = 0; i < t.length; i++) { const c = t[i]; if (c === '(' || c === '[') deep++; else if (c === ')' || c === ']') deep--; else if (c === ',' && !deep) { l.push(t.slice(at, i)); at = i + 1; } } l.push(t.slice(at)); return l; };
    const take = (rules, above) => { for (const r of rules) { if (left-- < 0 || out.size > 400) return; const own = r.selectorText ? (above && r.selectorText.includes('&') ? r.selectorText.replace(/&/g, ':is(' + above + ')') : r.selectorText) : ''; if (own && own.includes(':hover') && r.style && ((r.style.display && r.style.display !== 'none') || r.style.visibility === 'visible')) for (const p of parts(own)) { if (!/:hover(?![\w-])[^]*?[\s>+~]\s*[^\s>+~)]/.test(p)) continue; const s = p.replace(/:hover(?![\w-])/g, '').trim().replace(/^(?=[>+~])/, '*').replace(/([>+~\s(])(?=\s*[>+~])/g, (m, a) => a === '(' || /[>+~]/.test(a) ? a + '*' : a); try { probe.matches(s); out.add(s); } catch (e) { /* not a selector any more */ } } if (r.cssRules && r.cssRules.length) take(r.cssRules, own || above); } };
    for (const s of S) { let l = null; try { l = s.cssRules; } catch (e) { continue; } if (l) take(l, ''); }
    const sel = [...out].join(','); globalThis.__gbxHovers = {n: S.length, len, sel}; return sel; };
  const HOV = opts && opts.hidden ? hovers() : '', revealed = el => { let any = false; for (let a = el, k = 0; a && a !== document.body && k < 8; a = a.parentElement, k++) { const s = getComputedStyle(a), off = s.display === 'none' || (s.visibility === 'hidden' && !!a.parentElement && getComputedStyle(a.parentElement).visibility !== 'hidden'); if (off) { if (!a.matches(HOV)) return false; any = true; } } return any; };
  let hidden = 0;
  const vw = innerWidth, vh = innerHeight;
  const byId = (ids, el) => clip(ids.split(/\s+/).map(i => { const r = el && el.getRootNode(); return txt((r && r !== document && r.getElementById && i ? r.getElementById(i) : null) || document.getElementById(i)); }).join(' '), 120);
  const kindOf = el => {
    const tag = el.tagName, type = (el.getAttribute('type') || '').toLowerCase(), role = (el.getAttribute('role') || '').toLowerCase();
    if (tag === 'INPUT') {
      if (type === 'hidden') return null;
      if (type === 'file') return 'file';
      if (type === 'checkbox' || type === 'radio') return role === 'switch' ? 'switch' : role === 'button' && type === 'checkbox' ? 'button' : type;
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
  // the words that say what a drawn control is for: the first line beside it in its row, or right above it
  // a link, a tab, a day in a strip of days beside it is a thing to press by itself, not the name of this one
  const pressed_ = s => s.matches('a[href],[role=tab],[role=link],[role=menuitem],[role=option],nav,[role=navigation]') || !!s.querySelector('a[href],[role=tab],[role=link],[role=menuitem]') || [s, ...s.querySelectorAll('*')].slice(0, 12).some(e => getComputedStyle(e).cursor === 'pointer');
  const lead = (el, both) => { const r = el.getBoundingClientRect();
    for (let a = el, k = 0; a && a !== document.body && k < 5; a = a.parentElement, k++) for (const s of both ? [a.previousElementSibling, a.nextElementSibling] : [a.previousElementSibling]) {
      if (!s || !shown(s) || s.matches(SEL) || s.querySelector('input,select,textarea,button') || pressed_(s)) continue; if (k && el.classList && el.classList.length && s.querySelector('.' + CSS.escape(el.classList[0]))) continue;
      const q = s.getBoundingClientRect(); if (!(q.top < r.bottom + 4 && q.bottom > r.top - 4) && !(q.bottom <= r.top + 6 && r.top - q.bottom < 46)) continue;
      const t = String(s.innerText || '').split('\n').map(x => x.trim()).find(x => /\p{L}{2}/u.test(x)); if (t && t.length < 120) return clip(t, 120); }
    return ''; };
  // A list that is only drawn: it shows the value of now beside an arrow, and words in front of it say what it is.
  const ARROW = /\s*[\u25BE\u25BC\u2304\u02C5\u23F7\uFE40\u{1F53D}\u{1F783}\u2193\u25BF]\s*$/u;
  // a box with a small calendar in it that shows a day or asks for one: a field for a date, however it is drawn
  const CAL = /\s*[\u{1F4C5}\u{1F4C6}\u{1F5D3}]\uFE0F?\s*$/u, DAYLIKE = /^(?:today|tomorrow|now|any ?(?:time|day)|no date|none|(?:select|choose|pick|set|add)\s.{0,20}(?:date|day).{0,10}|\D{0,14}\d.*)$/i;
  // The same without any sign: a framed box in a form that shows nothing but a whole day ("Tuesday 29 December") and stands alone, not in a strip of days
  const MON_ = /(?<!\p{L})(?:jan|feb|mar|apr|may|mai|maj|mei|jun|jul|aug|sep|oct|okt|out|nov|dec|des|dez|dic|d\u00e9c|ene|abr|ago|f\u00e9v|fev|avr|ao\u00fb|gen|mag|giu|lug|set|ott|m\u00e4r|mrt|sty|lut|kwi|maj|cze|lip|sie|wrz|pa\u017a|lis|gru|led|\u00fano|b\u0159e|dub|kv\u011b|\u010der|srp|z\u00e1\u0159|\u0159\u00edj|pro|oca|\u015fub|nis|haz|tem|a\u011fu|eyl|eki|kas|ara|\u044f\u043d\u0432|\u0444\u0435\u0432|\u043c\u0430\u0440|\u0430\u043f\u0440|\u043c\u0430[\u0439\u044f]|\u0438\u044e\u043d|\u0438\u044e\u043b|\u0430\u0432\u0433|\u0441\u0435\u043d|\u043e\u043a\u0442|\u043d\u043e\u044f|\u0434\u0435\u043a)/iu, WHOLE = /^(?:\p{L}{2,12}\.?,?\s+)?(?:\d{1,2}(?:\.|st|nd|rd|th)?\s+(?:de\s+)?\p{L}{3,12}\.?|\p{L}{3,12}\.?\s+\d{1,2}(?:st|nd|rd|th)?)(?:,?\s+(?:de\s+)?\d{4})?$|^\d{1,4}[.\/-]\s?\d{1,2}[.\/-]\s?\d{1,4}$/iu, isWhole = s => WHOLE.test(s) && (MON_.test(s) || /^\d/.test(s) && !/\p{L}/u.test(s));
  const dayBox = (el, own) => { if (!isWhole(own) || !/^(?:DIV|SPAN|BUTTON|P)$/.test(el.tagName)) return false; const c = getComputedStyle(el); if (!(parseFloat(c.borderTopWidth) > 0 || parseFloat(c.borderBottomWidth) > 0 || /picker|date|field|input|drop/i.test(el.getAttribute('class') || ''))) return false; const p = el.parentElement; if (!p || [...p.children].some(x => x !== el && x.tagName === el.tagName && x.className === el.className && isWhole(txt(x, 60)))) return false; for (let a = p, k = 0; a && a !== document.body && k < 4; a = a.parentElement, k++) if ([...a.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=search]),textarea,select')].filter(shown).length > (k ? 1 : 0)) return true; return false; };
  // The box shows one of the entries (or asks to choose one), and the entries themselves lie hidden inside it or right behind it: a list, whatever it is called.
  const folded = el => { if (el.matches('ul,ol,table,nav,form,fieldset,details,summary,label') || el.closest('nav,[role=navigation],[role=menu],[role=menubar]')) return null; const Q = 'ul,ol,[role=listbox]', n = el.nextElementSibling; let l = [...el.querySelectorAll(Q), ...(n && n.matches(Q) ? [n] : [])].filter(u => !shown(u) || el.__gbxInner === u);
    // the same made of plain boxes: a hidden box inside this one that holds nothing but short entries of one kind
    if (!l.length) { const h = [...el.querySelectorAll('div,span')].filter(u => (!shown(u) || el.__gbxInner === u) && u.children.length > 1 && [...u.children].every(x => x.tagName === u.children[0].tagName && x.childElementCount < 4 && (x.textContent || '').trim())); l = h.filter(u => !h.some(o => o !== u && o.contains(u))); } if (l.length !== 1) return null; const u = l[0]; if (u.children.length < 2 || u.children.length > 400 || u.querySelector('a[href],input,select,textarea,ul,ol,button')) return null; const opts = [...u.children].map(x => clip(x.textContent, 90)).filter(Boolean); if (opts.length < 2 || opts.some(o => o.length > 80)) return null;
    const own = clip([...el.childNodes].filter(x => !(x === u || (x.nodeType === 1 && x.contains(u)))).map(x => x.nodeType === 1 ? x.innerText || '' : x.nodeType === 3 ? x.data : '').join(' '), 90).replace(ARROW, '').trim(), on = opts.find(o => low(o) === low(own)), asks = !own || ASKS.test(own); if (on || asks) el.__gbxInner = u; return on || asks ? {name: clip(el.getAttribute('aria-label'), 90) || lead(el) || '', value: on && !(asks && !/^none$/i.test(own)) ? on : '', place: on && !(asks && !/^none$/i.test(own)) ? '' : own, opts, inner: u} : null; };
  const ASKS = /^(?:select|choose|pick|velg|w\u00e4hlen|bitte|choisir|elegir|seleccion\w*|selezion\w*|kies|v\u00e6lg|v\u00e4lj|--?|\u2014|\u2013)(?![\p{L}\p{N}]).{0,40}$/iu;
  // the words of a box without the list that hangs open in it
  const pops_ = el => [...el.children].filter(k => k.childElementCount > 0 && /absolute|fixed/.test(getComputedStyle(k).position) && shown(k));
  const face_ = el => { const pop = pops_(el); return pop.length ? clip([...el.childNodes].filter(n => !pop.includes(n)).map(n => n.nodeType === 1 ? n.innerText || '' : n.nodeType === 3 ? n.data : '').join(' ').replace(/\s+/g, ' ').trim(), 90) : txt(el, 90); };
  const drop = el => {
    if (/^(INPUT|SELECT|TEXTAREA|A|LI|TR|TD|TH)$/.test(el.tagName) || /^(tab|option|menuitem|link|switch|checkbox|radio)$/.test(el.getAttribute('role') || '') || el.getAttribute('aria-haspopup') === 'menu') return null;
    const own = face_(el), r = el.getBoundingClientRect(); if (own.length > 80 || r.height > 70 || r.width < 40 || el.closest('nav,[role=navigation]')) return null; const in_ = folded(el); if (in_) return in_; const mine = el.getAttribute('class') || ''; if (/accordion|expand|collaps|(?:^|[\s_-])(?:header|heading|section|panel|disclosure)(?:$|[\s_-])/i.test(mine + ' ' + (el.getAttribute('data-action') || '')) && !/drop-?down|select|combo/i.test(mine)) return null;
    const cls = (el.getAttribute('class') || '') + ' ' + (el.parentElement && el.parentElement.children.length < 4 && ![...el.parentElement.children].some(x => x !== el && ((x.tagName === el.tagName && x.textContent.trim()) || /drop-?down|select|combo/i.test(x.getAttribute('class') || '') || /^(?:SELECT|INPUT)$/.test(x.tagName))) ? el.parentElement.getAttribute('class') || '' : ''), arrow = ARROW.test(own) || !!el.querySelector('[class*=chevron i],[class*=caret i],[class*=arrow i],[class*=angle i],[data-icon*=chevron i],[data-lucide*=chevron i],[name*=chevron i],[icon*=chevron i],[name*=arrow-down i],[icon*=arrow-down i]') || (DAYLIKE.test(own.replace(CAL, '').trim()) && (CAL.test(own) || !!el.querySelector('[class*=calendar i],[data-icon*=calendar i],[data-lucide*=calendar i],[name*=calendar i],[icon*=calendar i]'))) || dayBox(el, own);
    if (/(?:item|option|entry|choice|row)(?:$|[\s_-])/i.test(el.getAttribute('class') || '') && !arrow) return null; if (!arrow && !/drop-?down(?!-?(?:item|menu|option|list|content|panel))|select(?!ed|able|ion|-?(?:item|menu|option|list|content))|combo-?box|picker/i.test(cls) && el.getAttribute('aria-haspopup') !== 'listbox') return null;
    if (el.querySelector('input:not([type=hidden]),select')) return null;
    let value = own.replace(ARROW, '').replace(CAL, '').trim(), said = el.hasAttribute('aria-labelledby') ? byId(el.getAttribute('aria-labelledby'), el) : clip(el.getAttribute('aria-label'), 90); if (said && value.length > said.length + 1 && low(value).startsWith(low(said)) && !/[\p{L}\p{N}]/u.test(value[said.length])) value = value.slice(said.length).replace(/^[\s:,-]+/, ''); else said = '';
    if (/^(?:(?:bulk |more |quick )?actions?|more|options?|menu|manage|tools|(?:add|create|insert)(?: new)?|new|export|import|share|view|edit|file|format|help|download)$/i.test(value)) return {menu: true};
    const empty = /^(?:select|choose|pick|velg|w\u00e4hlen|bitte|choisir|elegir|seleccion\w*|selezion\w*|none|--?|\u2014|\u2013)(?![\p{L}\p{N}]).{0,40}$/iu.test(value) && !/^none$/i.test(value) || !value, name = said || lead(el) || (empty ? value : '');
    const in2_ = pops_(el).filter(k => k.childElementCount > 1 && [...k.children].every(x => x.tagName === k.children[0].tagName && x.childElementCount < 4 && (x.innerText || '').trim().length < 90))[0];
    return name && low(name) !== low(value) || (empty && value) ? {name: name || value, value: empty ? '' : value, place: empty ? value : '', ...(in2_ ? {inner: in2_} : {})} : null; };
  const low = s => String(s).toLowerCase();
  // A box to tick that is only drawn: a small square or ring with checkbox or radio in its class, and words beside it.
  const TICKED = /(?:^|[-_ ])(?:check-?box|checkmark|tick-?box|radio)(?:[-_ ]|$)|check-?box/i, MARKED = /(?:^|[-_ ])(?:is-)?(?:checked|selected|active|ticked|on)(?:[-_ ]|$)/i;
  const HANDLE = /(?:^|[\s_-])(?:slider|handle|thumb|knob|scroll\w*|resiz\w*|drag\w*|splitter|track)(?:$|[\s_-])/i, isHandle = globalThis.gbxIsHandle = el => el.getAttribute('role') === 'slider' || HANDLE.test(el.getAttribute('class') || '') || (el.parentElement && el.parentElement.getAttribute('role') === 'slider');
  const tickBox = el => { if (!/^(?:DIV|SPAN|LI|LABEL|BUTTON|TR|TD)$/.test(el.tagName) || el.querySelector('input') || isHandle(el)) return null; const cls = e => e.getAttribute('class') || '', b = [el, ...el.querySelectorAll('*')].slice(0, 14).find(e => { if (!TICKED.test(cls(e))) return false; const r = e.getBoundingClientRect(); return r.width >= 10 && r.width <= 30 && Math.abs(r.width - r.height) < 6 && !/[\p{L}\p{N}]/u.test(e.textContent); }); if (!b || (el !== b && el.getBoundingClientRect().height > 90)) return null;
    const r = b.getBoundingClientRect(), css = getComputedStyle(b), round = /%/.test(css.borderRadius) ? parseFloat(css.borderRadius) >= 45 : parseFloat(css.borderRadius) >= r.width * 0.45, no = /(?:^|[-_ ])(?:un|not-?)(?:checked|selected|active|ticked)/i; return {kind: round && /radio/i.test(cls(b)) ? 'radio' : 'checkbox', on: (MARKED.test(cls(b)) && !no.test(cls(b))) || (el !== b && MARKED.test(cls(el)) && !no.test(cls(el)))}; };
  // The same without any name in the code of the page: a small square with a tick in it stands before the words, or an empty one beside others of its kind that have a tick
  const TICK_ = /^[\u2713\u2714\u2611\u2705\u2612\u2715]?$/u, squareOf = el => { if (!/^(?:DIV|SPAN|LI|LABEL|BUTTON|A|P)$/.test(el.tagName) || el.querySelector('input,button,a,select') || el.childElementCount > 6) return null; const b = [...el.querySelectorAll('span,i,div,b,em,svg')].slice(0, 6).find(e => { const r = e.getBoundingClientRect(); if (r.width < 9 || r.width > 26 || Math.abs(r.width - r.height) > 4) return false; const t = (e.textContent || '').trim(), c = getComputedStyle(e); return TICK_.test(t) && (parseFloat(c.borderTopWidth) > 0 || !/^(?:rgba\(0, 0, 0, 0\)|transparent)$/.test(c.backgroundColor)) && !/50%|999/.test(c.borderRadius); }); if (!b) return null; const t = (el.textContent || '').trim(), q = b.getBoundingClientRect(), r = el.getBoundingClientRect(); return r.height > 70 || q.left - r.left > 40 || !/\p{L}{2}/u.test(t) || t.length > 90 ? null : {b, on: /[\u2713\u2714\u2611\u2705\u2612\u2715]/u.test(b.textContent || '')}; };
  const ticked = el => { const s = squareOf(el); if (!s) return null; if (!s.on) { const k = el.parentElement ? [...el.parentElement.children].filter(x => x !== el && x.tagName === el.tagName && (x.getAttribute('class') || '') === (el.getAttribute('class') || '')) : []; if (!k.slice(0, 30).some(x => (squareOf(x) || {}).on)) return null; } return {kind: 'checkbox', on: s.on}; };
  // A switch that is only drawn: a small pill with a round knob in it. On when the page says so, when the knob lies to the right, or when the pill has a colour.
  const pill = el => {
    if (!/^(DIV|SPAN|BUTTON|LABEL|I)$/.test(el.tagName) || /^(checkbox|radio|tab|option|menuitem|link)$/.test(el.getAttribute('role') || '')) return null;
    const r = el.getBoundingClientRect(); if (r.width < 22 || r.width > 80 || r.height < 11 || r.height > 42 || r.width < r.height * 1.3 || r.width > r.height * 3.2) return null;
    if ((el.textContent || '').trim().length > 3) return null;
    const cls = el.getAttribute('class') || '', named = /toggle|switch/i.test(cls + ' ' + (el.id || '')), kids = [...el.querySelectorAll('*')], half = r.height * 0.4, css = getComputedStyle(el), round = (s, size) => /%/.test(s) ? parseFloat(s) >= 40 : parseFloat(s) >= size;
    if (kids.length > 6) return null;
    const knob = kids.find(k => { const q = k.getBoundingClientRect(); return q.width > 5 && q.width < r.width * 0.75 && Math.abs(q.width - q.height) < 4 && round(getComputedStyle(k).borderRadius, q.width * 0.4); });
    // the knob is often no element of its own but drawn by the style sheet (::after)
    let drawn = null; if (!knob) for (const x of ['::after', '::before']) { const p = getComputedStyle(el, x), w = parseFloat(p.width), h = parseFloat(p.height); if (!p.content || p.content === 'none' || !(w > 5 && w < r.width * 0.75 && Math.abs(w - h) < 4) || !round(p.borderRadius, w * 0.4)) continue; const m = /matrix\(([^)]+)\)/.exec(p.transform || ''), tx = m ? +m[1].split(',')[4] || 0 : 0, left = parseFloat(p.left); drawn = {mid: (Number.isFinite(left) ? left : 2) + tx + w / 2 - r.width / 2, sure: Number.isFinite(left)}; break; }
    if (!(round(css.borderRadius, half) && (knob || drawn || named)) && !(named && (knob || drawn))) return null;
    const said = el.getAttribute('aria-checked') || el.getAttribute('aria-pressed') || el.getAttribute('data-state') || el.getAttribute('data-checked');
    if (said) return {on: /^(true|on|checked|1)$/i.test(said)};
    const word = new RegExp('(?:^|[\\s_-])(active|on|checked|enabled|selected|toggled)(?=$|[\\s_-])', 'i');
    if (word.test(cls.replace(/toggle|switch/gi, ' '))) return {on: true};
    if (knob) { const q = knob.getBoundingClientRect(), mid = q.left + q.width / 2 - r.left - r.width / 2; if (Math.abs(mid) > 2) return {on: getComputedStyle(el).direction === 'rtl' ? mid < 0 : mid > 0}; }
    if (drawn && Math.abs(drawn.mid) > 2) return {on: css.direction === 'rtl' && !drawn.sure ? drawn.mid < 0 : drawn.mid > 0};
    const m = (css.backgroundColor.match(/[\d.]+/g) || []).map(Number); return {on: m.length > 2 && Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]) > 50};
  };
  const before = el => {  // the words that stand in front of a field that has no label of its own
    for (let a = el, hops = 0; a && a !== document.body && hops < 3; a = a.parentElement, hops++) {
      const p = a.previousElementSibling;
      if (p && !p.querySelector('input,select,textarea,button') && !p.matches('nav,[role=navigation],[role=menubar],[role=tablist]') && p.querySelectorAll('a[href]').length < 2 && shown(p)) { const t = txt(p, 80); if (/\p{L}\s*:\s*\S.*\p{L}\s*:/u.test(t)) return ''; if (t && t.length <= 60) return t; if (t && /^(?:checkbox|radio)$/.test(el.type || '')) { const l = String(p.innerText || '').split('\n').map(x => x.trim()).find(x => /\p{L}{2}/u.test(x)); if (l && l.length <= 90) return l; } }
      if (a.tagName === 'TD' && p) { const t = txt(p, 80); if (t) return t; }
    }
    return ''; };
  const nameOf = (el, kind) => {
    const lby = el.getAttribute('aria-labelledby'), al = el.getAttribute('aria-label');
    if (lby && byId(lby, el)) return byId(lby, el);
    if (al) return clip(al, 120);
    if (kind === 'switch' && el.tagName !== 'INPUT') {  // the first line of what stands beside it
      return lead(el, true) || el.title || ''; }
    const tag = el.tagName, field = ['text', 'password', 'textarea', 'select', 'combo', 'checkbox', 'radio', 'switch'].includes(kind) && tag !== 'BUTTON';
    if (field && (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')) {
      const lb = el.labels && [...new Set([...el.labels].map(l => { if (gbxWoven(l)) return txt(l); const c = l.cloneNode(true); c.querySelectorAll('select,textarea,input,button').forEach(x => x.remove()); return txt(c); }).filter(Boolean))].join(' ');
      if (lb) return clip(lb, 120);
      if (kind === 'checkbox' || kind === 'radio') { // a patch of colour or a picture: its name is the hint that comes up under the mouse, or the value that is sent
        const at = x => x.getAttribute('aria-label') || x.getAttribute('title') || x.getAttribute('alt') || x.getAttribute('data-title') || x.getAttribute('data-tooltip') || '', L_ = [...(el.labels || [])]; for (const l of L_) { const a = at(l) || [...l.querySelectorAll('[aria-label],[title],img[alt],[data-title],[data-tooltip]')].filter(x => x !== el).map(at).find(Boolean); if (a) return clip(a, 120); }
        const v = L_.length ? String(el.value || '').replace(/[_-]+/g, ' ').trim() : ''; if (v.length < 40 && /^\p{L}{2}/u.test(v) && !/^(?:on|off|true|false|yes|no|null|undefined)$/i.test(v) && !/\d{3}/.test(v)) return v; }
      if (kind === 'checkbox' || kind === 'radio' || kind === 'switch') {  // loose text right after the box
        let s = el.nextSibling, acc = '';
        while (s && !(s.nodeType === 1 && /^(INPUT|BR|SELECT|TEXTAREA|BUTTON|DIV|P|LI|TR)$/.test(s.tagName))) { acc += s.textContent; s = s.nextSibling; }
        if (clip(acc, 120)) return clip(acc, 120);
      }
      return el.title || before(el) || '';
    }
    if (tag === 'INPUT') return el.value || (el.type === 'submit' ? 'Submit' : el.type === 'reset' ? 'Reset' : '') || el.alt || el.title || '';
    let own = txt(el); if (pops.size && own) for (const p of pops) if (p !== el && el.contains(p)) { const x = txt(p, 400), s = txt(el, 600), i = x ? s.lastIndexOf(x) : -1; if (i >= 0) own = clip(s.slice(0, i) + ' ' + s.slice(i + x.length), 120); }
    // what is not drawn now "says" everything that is written inside it, also the entries of its closed menu: those have names of their own
    if (own.length > 1 && el.childElementCount && !el.getClientRects().length) { const M = '[role=menu],[role=listbox],menu,ul,ol,[class*=menu i],[class*=dropdown i]', deep = x => /^(?:MENU|UL|OL)$/.test(x.tagName) || /^(?:menu|listbox)$/.test(x.getAttribute('role') || '') || x.childElementCount > 1; if ([...el.querySelectorAll(M)].some(deep)) { const c = el.cloneNode(true); [...c.querySelectorAll(M)].filter(deep).forEach(x => x.remove()); own = clip(c.textContent, 120); } }
    // a row that can be pressed and holds buttons of its own: what those say is theirs, not the row's
    if (tag !== 'BUTTON' && own.length > 12) { const inside = [...el.querySelectorAll('button,[role=button],[role=menuitem],[role=switch]')].slice(0, 13); if (inside.length && inside.length < 13) { let s = ' ' + txt(el, 400) + ' '; for (const b of inside) { const x = txt(b, 60); if (!x || x.length > 40 || own.startsWith(x)) continue; const i = s.lastIndexOf(' ' + x + ' '); if (i >= 0) s = s.slice(0, i) + s.slice(i + x.length + 1); } if (/\p{L}\p{M}*\p{L}/u.test(s)) own = clip(s, 120); } }
    if (/\p{L}/u.test(own)) return own;
    const pic = el.querySelector('img[alt],[aria-label],[title]'), svgT = el.querySelector('svg title');
    const said = (pic && (pic.getAttribute('alt') || pic.getAttribute('aria-label') || pic.getAttribute('title'))) || (svgT && txt(svgT)) || el.title || el.getAttribute('alt') || drawn(el);
    return clip(own && said && !said.includes(own) ? said + ' ' + own : own || said || (kind === 'other' || kind === 'button' || kind === 'link' ? drawnOrder(el) : ''), 120);
  };
  // words that only the style sheet writes, before or after an element; the letters of icon fonts are none
  const drawn = el => { for (const p of ['::before', '::after']) { const m = /^"(.*)"$/.exec(getComputedStyle(el, p).content || ''); if (m && /\p{L}{2}/u.test(m[1]) && !/[\uE000-\uF8FF]/.test(m[1])) return m[1]; } return ''; };
  const hint = el => clip([el.id, el.getAttribute('name'), el.getAttribute('data-testid'), el.getAttribute('data-action'),
    (el.getAttribute('class') || '').split(/\s+/).filter(c => /search|menu|close|next|prev|back|cart|login|user|account|settings|submit|send|play|share|like|edit|delete|add|remove|trash|star|flag|archive|reply|forward|favou?rite|bookmark|pin(?![a-z])|download|copy|print|more|destroy|dismiss|discard/i.test(c)).join(' ').replace(/\bdestroy\b/gi, 'delete')]
    .filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' '), 80);
  const BOX = 'li,tr,article,fieldset,[role=group],[role=radiogroup],[role=listitem],[role=row],[class*=card i],[class*=item i],[class*=product i],[class*=row i],[class*=question i]';
  const DLG = 'dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]';
  const banner = el => { const b = el.closest('[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i]');
    return !!b && /fixed|sticky/.test(getComputedStyle(b).position); };
  // the head of a list or of a card (<section><header>) is not the head of the page: the field for a new entry stands there, and the filters stand in its foot
  const pageBar = globalThis.gbxPageBar = (el, sel) => { for (let b = el.closest(sel); b; b = b.parentElement && b.parentElement.closest(sel)) { if (!/^(?:HEADER|FOOTER)$/.test(b.tagName) || /^(?:banner|contentinfo|navigation)$/.test(b.getAttribute('role') || '') || !(b.parentElement && b.parentElement.closest('main,[role=main],article,section,dialog,[role=dialog]'))) return b; const r = b.getBoundingClientRect(); if (b.tagName === 'HEADER' && r.top + scrollY < 70 && r.width > innerWidth * 0.75 && b.querySelectorAll('a[href]').length > 2) return b; } return null; };
  const regionOf = el => el.closest(DLG) || banner(el) ? 'dialog' : el.closest('nav,[role=navigation]') ? 'nav' : pageBar(el, 'header,[role=banner]') ? 'header'
    : pageBar(el, 'footer,[role=contentinfo]') ? 'footer' : el.closest('aside') ? 'aside' : el.closest('form') ? 'form' : 'main';

  const found = [], seen = new Set(), rows = new Set(), lists = new Set(), LOOKS = /^(?:DIV|SPAN|LI|IMG|svg|TD|TH|TR|P|I|B|EM|STRONG|SMALL|LABEL|A|H[1-6]|ARTICLE|SECTION|DD|DT|FIGURE|VIDEO|CANVAS|UL|OL|NAV|MENU|TABLE|TBODY|DL|HEADER|SUP|SUB|MARK|TIME|CODE|S|U|DEL|BIG|ABBR|FONT)$/, tip = e => e.getAttribute('aria-label') || e.getAttribute('title') || e.getAttribute('data-tooltip') || '';
  const DOES = /(?<![a-z])(?:trash|bin|delete|remove|star|favou?rite|flag|pin|archive|reply|forward|send|close|cancel|back|edit|pencil|more|menu|dots|kebab|like|heart|share|retweet|repost|comment|bookmark|save|download|print|copy|snooze|mute|expand|collapse|plus|minus|add|cart|play|pause|next|prev|previous|search|settings|refresh|check|done|undo|redo|zoom|attach|info|help)(?![a-z])/i;
  // what the page's own code calls the act says more than the name of the picture, above all when it is the way back: "unsaveJob" on a bookmark
  const ORDER = /^(?:un)?(?:save|like|star|follow|pin|bookmark|favou?rite|flag|archive|mute|watch|subscribe|block|delete|remove|edit|share|reply|forward|copy|download|print|hide|show|close|dismiss)(?: \p{L}+)?$/iu;
  const drawnOrder = el => { if (el.childElementCount > 3 || (el.textContent || '').trim()) return ''; const r = el.getBoundingClientRect(); if (r.width < 7 || r.height < 7 || r.width > 60 || r.height > 60) return ''; const act = (el.getAttribute('data-action') || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim().toLowerCase(); if (ORDER.test(act)) return act; const s = [el.getAttribute('class') || '', el.id, el.getAttribute('data-icon') || '', el.getAttribute('data-testid') || '', tip(el)].join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' '), m = DOES.exec(s); return m ? {bin: 'trash', pencil: 'edit', dots: 'more', kebab: 'more'}[m[0].toLowerCase()] || m[0].toLowerCase() : ''; };
  // "Reply" and "Forward" side by side in one strip: each with a picture and a word, so each is a button
  // the frame of something that has come up (it has no size of its own, or floats over the page) with nothing but entries in it: the entries are pressed, not the frame
  const bag = (el, cs) => el.childElementCount > 0 && ![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && (el.offsetHeight < 3 || (/absolute|fixed/.test(cs.position) && [...el.children].every(k => k.tagName === el.children[0].tagName && k.childElementCount < 4 && (k.innerText || '').trim().length < 90) && (el.childElementCount > 1 || el.children[0].offsetHeight < el.offsetHeight + 1 && el.children[0].offsetHeight < 60)));
  // a menu that hangs inside the very thing that opens it (the picture of the person holds "Settings, Log out"): it floats out of its box, and its entries are controls of their own
  const pops = new Set(), hangs = (el, cs) => { if (!/absolute|fixed/.test(cs.position) || el.offsetHeight < 26 || el.offsetWidth < 60) return false; const k = [...el.children].filter(x => (x.innerText || '').trim()); if (!k.length || k.length > 14 || !k.every(x => (x.innerText || '').trim().length < 60)) return false; const p = el.parentElement.closest('*'), up = [...function* () { for (let e = p; e && getComputedStyle(e).cursor === 'pointer'; e = e.parentElement) yield e; }()].pop(); if (!up) return false; const a = el.getBoundingClientRect(), b = up.getBoundingClientRect(); return a.bottom > b.bottom + 12 || a.top < b.top - 12 || a.right > b.right + 24 || a.left < b.left - 24; };
  const strip = el => { const k = [...el.children]; if (k.length < 2 || k.length > 6 || el.closest('li,tr,article,[role=row],[role=option]')) return false; const r = k.map(x => x.getBoundingClientRect()); return k.every((x, i) => { const t = (x.innerText || '').trim(); return t && t.length < 22 && x.tagName === k[0].tagName && Math.abs(r[i].top - r[0].top) < 5 && [...x.querySelectorAll('svg,img,i,[class*=icon i]')].some(y => !(y.textContent || '').trim()); }); };
  // an element that listens for clicks is a control of its own, unless it is the box around many others and listens for all of them
  const ear = globalThis.gbxEar = el => { if (!(globalThis.gbxHears && gbxHears.has(el)) || el === document.body || el === document.documentElement) return false; const r = el.getBoundingClientRect(), a = r.width * r.height / (innerWidth * innerHeight); if (a < 0.1) return true; let n = 0; for (const e of el.querySelectorAll('*')) if ((e.matches(SEL) || gbxHears.has(e)) && ++n > 2) return false; return a < 0.6; };
  // "-  2  +": two signs around a number are two buttons, also when nothing marks them as such
  const sign = el => { const c = el.firstChild; if (!c || c.nodeType !== 3 || el.childElementCount || c.data.length > 12) return ''; const s = c.data.trim(); return s === '+' || s === '\uFF0B' ? '+' : /^[-\u2212\u2013\u2014]$/.test(s) ? '-' : ''; };
  const signs = el => { const s = sign(el); if (!s || el.closest(SEL)) return false; for (let p = el.parentElement, k = 0; p && k < 2; p = p.parentElement, k++) { const l = [...p.querySelectorAll('*')].slice(0, 12).filter(x => x !== el && sign(x)); if (l.length) return l.length === 1 && sign(l[0]) !== s; } return false; };
  let budget = 12000;
  const walk = root => {
    for (const el of root.querySelectorAll('*')) {
      if (budget-- < 0) return;
      const inner = el.shadowRoot || (el.tagName.includes('-') && globalThis.chrome && chrome.dom && chrome.dom.openOrClosedShadowRoot ? chrome.dom.openOrClosedShadowRoot(el) : null);
      if (inner) { if (!globalThis.__gbxSlots && inner.querySelector('slot')) globalThis.__gbxSlots = 1; walk(inner); }
      if (el.matches(SEL) || (ear(el) && !el.closest(SEL))) { if (el.tagName !== 'INPUT' || el.type !== 'hidden') found.push(el); continue; }
      if (signs(el)) { found.push(el); continue; }
      // something that only looks clickable: a pointer cursor on an element that is not inside a real control
      if ((LOOKS.test(el.tagName) || el.tagName.includes('-')) && found.length < 1500 && el.childElementCount <= 30) {
        const cs = getComputedStyle(el);
        // a list with a hand over all of it: its entries are the controls
        if (/^(UL|OL|NAV|MENU|TABLE|TBODY|DL)$/.test(el.tagName)) { if (cs.cursor === 'pointer') lists.add(el); continue; }
        if (cs.cursor === 'pointer' && !el.closest(SEL) && !(el.tagName === 'LABEL' && (el.control || el.querySelector('input,select,textarea')))) {
          // several icons side by side, each with a name of its own, are several controls and not one
          if (el.childElementCount > 4 && el.offsetHeight > innerHeight * 0.7) continue;
          if (!(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer') || lists.has(el.parentElement)) { if (strip(el) || bag(el, cs)) lists.add(el); else if (pops.has(el.parentElement) && !(el.innerText || '').trim()) continue; else if (!tip(el) && [...el.children].filter(k => tip(k) && !k.matches(SEL)).length > 1) rows.add(el); else found.push(el); }
          else if (hangs(el, cs)) { lists.add(el); pops.add(el); }
          else if (rows.has(el.parentElement) && (tip(el) || txt(el, 60))) found.push(el);
          // a link, or something with an order of its own, inside a row that can be pressed as well
          else if ((el.tagName === 'A' || el.hasAttribute('data-action') || el.hasAttribute('onclick')) && el.parentElement && (el.textContent || '').trim() !== (el.closest('tr,li,article') || el.parentElement).textContent.trim()) found.push(el);
          else if (/^(?:SPAN|I|DIV|svg|IMG|EM|B)$/.test(el.tagName) && !(el.parentElement && el.parentElement.closest('svg')) && drawnOrder(el)) found.push(el);
        }
      }
    }
  };
  walk(document);
  const dialogOpen = [...document.querySelectorAll(DLG)].some(shown);
  const cands = [], els = {}, drops = globalThis.__gbxDrops = new Map();
  // A list the page has drawn a face of its own over (Select2, Chosen, Selectric, Nice Select, what people draw themselves): the <select> is hidden, and a box
  // beside it shows the choice and opens the list. The box is the control, the hidden list says what can be chosen and what the field is called.
  const FACE = /select|chosen|choice|drop-?down|combo|picker/i, says = e => clip(e.innerText || '', 200).replace(/[\s\u25be\u25bc\u2304\u02c5\u2335\u25bf\u2bc6\ue000-\uf8ff]+$/u, '').trim(), faces = new Map(), facedBy = new Map();
  const sunk = el => { if (!shown(el)) return getComputedStyle(el).opacity !== '0' || el.getBoundingClientRect().width < 20; for (let a = el.parentElement, k = 0; a && k < 3; a = a.parentElement, k++) { const r = a.getBoundingClientRect(); if ((r.width < 4 || r.height < 4) && /hidden|clip/.test(getComputedStyle(a).overflow)) return true; } const r = el.getBoundingClientRect(); return r.right < 1 || r.bottom + scrollY < 1 || r.width < 4; };
  const faceIn = (b, cur) => { const fit = e => { const r = e.getBoundingClientRect(); return r.width >= 40 && r.height >= 14 && r.height <= 90 && shown(e); }; if (b.matches('label,select,option,script') || !shown(b)) return null; const role = b.matches('[role=combobox],[aria-haspopup]') ? b : b.querySelector('[role=combobox],button[aria-haspopup],button[data-toggle],button[data-bs-toggle]'); if (role && fit(role)) return role; const l = [b, ...b.querySelectorAll('*')].slice(0, 40).filter(fit), same = l.find(e => says(e) === cur && cur); if (same) return same; return FACE.test(String(b.className && b.className.baseVal === undefined ? b.className : '')) && l.length ? l.find(e => e !== b && e.matches('button,a,[tabindex],[class*=current i],[class*=selected i],[class*=label i]') && says(e).length < 90) || (says(b).length < 90 ? b : null) : null; };
  const faceOf = s => { const cur = clip(((s.selectedOptions || [])[0] || {}).text || '', 200); for (let p = s, k = 0; p && p !== document.body && k < 4; p = p.parentElement, k++) { for (const b of [p.nextElementSibling, p.previousElementSibling]) { const f = b && !b.querySelector('select') && faceIn(b, cur); if (f) return f; } if (p.parentElement && p.parentElement.querySelectorAll('select,textarea,input:not([type=hidden]):not([type=search])').length > 1) break; } return null; };
  for (const s of found.filter(e => e.tagName === 'SELECT')) { if (!s.options.length || !sunk(s)) continue; const f = faceOf(s); if (f && !faces.has(f)) { faces.set(f, s); facedBy.set(s, f); if (!found.includes(f)) found.push(f); } }
  const ofFace = el => { for (const [f, s] of faces) if (el !== f && (f.contains(el) || (el.contains(f) && !el.matches('form,label,li,tr') && el.contains(s) && el.querySelectorAll('select').length === 1 && ![...el.querySelectorAll('input:not([type=hidden]):not([type=search]),textarea')].some(shown)))) return true; return false; };
  for (const el of found) {
    if (seen.has(el)) continue; seen.add(el); if (faces.size && (facedBy.has(el) || (!faces.has(el) && ofFace(el)))) continue;
    if (faces.has(el)) { const s = faces.get(el), o = (s.selectedOptions || [])[0], r = el.getBoundingClientRect(), v = o && s.value && !/^\s*(-+|select|choose|please|velg)/i.test(o.text) ? clip(o.text, 80) : '', name = ((n, one) => n && !one(n) ? n : lead(el) || n)(nameOf(s, 'select'), n => low(n) === low(says(el)) || [...s.options].some(x => low(clip(x.text, 80)) === low(n))); drops.set(el, {name, value: v, place: v ? '' : clip((o || {}).text || '', 80), sel: s});
      const c = {id: cands.length, kind: 'combo', label: name, itype: '', auto: s.getAttribute('autocomplete') || '', alts: [hint(s), s.title].map(a => clip(a, 80)).filter(a => a && a !== name), ctx: '', region: regionOf(el), inView: r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw, disabled: !!s.disabled || el.getAttribute('aria-disabled') === 'true', checked: false, value: v, options: [...s.options].map(x => clip(x.text, 80)), submit: false, focused: document.activeElement === el, dlg: false, href: '', drawn: 1, faced: 1}; if (!v && o) c.place = clip(o.text, 80); c.dlg = c.region === 'dialog'; els[c.id] = {el, target: el}; cands.push(c); continue; }
    let kind = kindOf(el);
    if (!kind) continue;
    if (globalThis.__gbxSlots) { // the box round a field is no control of its own, and neither is what a button shows in its slot
      if (['combo', 'button', 'other'].includes(kind) && el.tagName !== 'INPUT' && gbxWoven(el) && gbxWithin(el, 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,select').some(shown)) continue;
      if (/^(?:other|option|button|image)$/.test(kind)) { let in_ = false; for (let a = el, k = 0, far = false; a && k < 9 && !in_; k++) { const p = a.assignedSlot || a.parentElement || (a.getRootNode().host || null); if (!p) break; if (a.assignedSlot || !a.parentElement) far = true; if (p.matches('[role=listbox],[role=menu],[role=dialog],dialog,form')) break; if (far && p.matches('button,[role=button],a[href],[role=combobox],[role=tab],[role=menuitem]') && p.getBoundingClientRect().height < 90) in_ = true; a = p; } if (in_) continue; } }
    const drawnOn = kind === 'other' || kind === 'button' || kind === 'switch' ? pill(el) : null;
    if (drawnOn) kind = 'switch'; const tick = !drawnOn && (kind === 'other' || kind === 'button') && !isHandle(el) ? tickBox(el) || ticked(el) : null; if (tick) kind = tick.kind;
    const list = !drawnOn && !tick && (kind === 'other' || kind === 'button') ? drop(el) : null;
    if (list && list.menu) { kind = 'button'; } else if (list) kind = 'combo';
    let target = el, dim = 0, hid = 0; const veiled = el.checkVisibility && !el.checkVisibility({opacityProperty: true, visibilityProperty: true});
    if (veiled && /^(?:button|link|menuitem|other|tab|option|combo)$/.test(kind)) { if (faint(el)) dim = 1; else if (HOV && hidden < 160 && revealed(el)) { hid = 1; hidden++; } else continue; }
    else if (!shown(el)) {  // a real box hidden behind a drawn one: its label is what gets clicked
      if (kind !== 'checkbox' && kind !== 'radio' && kind !== 'switch' && kind !== 'file') continue;
      target = (el.labels && [...el.labels].find(shown)) || (kind !== 'file' && faint(el) ? el : null);
      if (!target) continue;
    }
    if (kind === 'other') { const up = el.parentElement && el.parentElement.closest('a[href],button,[role=button],[role=link]'); if (up) continue; if (!tip(el) && el.childElementCount && !txt(el, 60)) { const k = [...el.querySelectorAll('[aria-label],[title]')].filter(shown); if (k.length === 1) target = k[0]; } }
    if (el.tagName !== 'INPUT' && el.tagName !== 'SELECT' && el.tagName !== 'TEXTAREA' && ['checkbox', 'radio', 'switch', 'combo'].includes(kind) && [...el.querySelectorAll('input,select')].some(i => i.type !== 'hidden' && (shown(i) || (kind !== 'combo' && i.labels && [...i.labels].some(shown))))) continue;
    const r = target.getBoundingClientRect(), box = wantCtx || kind === 'radio' || kind === 'option' ? el.closest(BOX) : null, label = tick ? nameOf(el, kind).replace(/^\s*[\u2713\u2714\u2611\u2705\u2612]\s*/u, '') : nameOf(el, kind);
    const boxText = box ? txt(box, 400) : '', cut_ = kind === 'link' && /^(.{4,}?)\s*(?:\.{3}|\u2026)$/.exec(label), full_ = cut_ && [el.title, el.getAttribute('aria-label')].map(x => clip(x, 200)).find(x => x && x.length > cut_[1].length + 2 && !/(?:\.{3}|\u2026)$/.test(x) && low(x).startsWith(low(cut_[1])));
    const c = {id: cands.length, kind, label, itype: el.tagName === 'INPUT' ? (el.type || 'text') : '', auto: el.getAttribute('autocomplete') || '',
      alts: [el.getAttribute('placeholder'), hint(el), el.title, kind === 'link' ? (el.getAttribute('href') || '').split(/[?#]/)[0].split('/').filter(Boolean).pop() : '']
        .map(a => clip(a, 80)).filter(a => a && a !== label),
      ctx: boxText && boxText.length <= 300 ? boxText : '', region: regionOf(el),
      inView: r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
      checked: drawnOn ? drawnOn.on : tick ? tick.on : (kind === 'other' || kind === 'button') && !(el.textContent || '').trim() && /(?:^|[\s_-])(?:star|flag|favou?rite|bookmark|like|heart|pin)(?:$|[\s_-])/i.test(el.getAttribute('class') || '') ? /(?:^|[\s_-])(?:clicked|active|on|selected|starred|filled|flagged|liked|marked|checked)(?:$|[\s_-])/i.test(el.getAttribute('class') || '') : el.tagName === 'INPUT' ? !!el.checked : /^true$/.test(el.getAttribute('aria-checked') || el.getAttribute('aria-selected') || ''),
      value: kind === 'select' ? clip(el.selectedOptions && el.selectedOptions[0] && !/^\s*(-+|select|choose|please|velg)/i.test(el.selectedOptions[0].text) && el.value ? el.selectedOptions[0].text : '', 80)
        : ['text', 'password', 'textarea', 'combo'].includes(kind) ? clip(el.value !== undefined ? el.value : el.textContent, 200) : '',
      options: kind === 'select' ? [...el.options].map(o => clip(o.text, 80)) : null,
      submit: (el.tagName === 'INPUT' && el.type === 'submit') || (el.tagName === 'BUTTON' && el.type !== 'button' && el.type !== 'reset' && !!el.form),
      focused: document.activeElement === el, dlg: false, href: kind === 'link' ? el.href || '' : ''};
    if (full_) { c.alts = [label, ...c.alts.filter(a => a !== full_)]; c.label = full_; }
    c.dlg = c.region === 'dialog'; if (dim) c.dim = 1; if (hid) { c.hid = 1; c.inView = true; }
    if (c.kind === 'password') c.value = c.value ? '\u2022' : '';  // a typed password never leaves the page
    if (list && list.menu) c.pop = 1; else if (list) { if (c.label && c.label !== list.name && low(c.label) !== low(list.value)) c.alts.push(c.label); c.label = list.name || (list.inner ? list.value || list.place : ''); c.value = list.value; c.drawn = 1; if (list.place) c.place = list.place; drops.set(el, list); }
    els[c.id] = {el, target};
    cands.push(c);
  }
  globalThis.__gbxScanEls = els;
  return {cands, title: document.title, url: location.href, dialog: dialogOpen || cands.some(c => c.dlg), modal: dialogOpen};
};
