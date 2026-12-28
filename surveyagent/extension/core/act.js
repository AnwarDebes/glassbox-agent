// Hands for the general agent: carry out one step on this page.
// gbxAct(step, opts) scans the page, lets the grounding model choose the control the step means, and uses it.
//   opts.dry     only say what would be done (and where), change nothing
//   opts.human   go at a pace a person can follow: outline the control, type letter by letter
//   opts.secret  the value is a secret from memory: it is typed but never written into the returned record
//   opts.avoid   names the person said never to use
// Returns {ok, entry, at, on} or {ok: false, why, seen}. on: what would be handed in by it, for the engine to judge (riskOf).
//   gbxHuman()   '', 'page' when the whole page is a check for humans, 'box' when a box to tick stands on it unticked. Neither is ever
//                touched: that is the website's own lock, and a person opens it
(() => {
  const VERIFY = /\b(?:verify|confirm|prove) (?:that )?you(?: are|'re|\u2019re) (?:a )?human\b|\b(?:human verification|i(?: am|'m|\u2019m) not a robot|bekreft at du er et menneske|(?:made|done|sent) by a human|unusual traffic from your|performing security verification|(?:verif\w+|confirm|check\w*) (?:that )?you(?: are|'re|\u2019re) not a (?:ro)?bot|checking your browser)\b/i;
  const CHECKS = /\/recaptcha\/|\.?recaptcha\.net|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs\.com|captcha-delivery\.com/;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fire = (el, type, init) => el.dispatchEvent(new Event(type, {bubbles: true, ...init}));
  const mouse = (el, type, o = {}) => el.dispatchEvent(new MouseEvent(type, {bubbles: true, cancelable: true, view: window, ...o}));
  const low = s => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  const pageText = () => (document.body ? document.body.innerText : '') || '';
  const has = text => low(pageText()).includes(low(text));
  globalThis.gbxHuman = () => { if (!document.body || (CHECKS.test(location.href) && top !== self)) return '';
    const big = (e, w, h) => { const r = e.getBoundingClientRect(); return r.width > w && r.height > h && r.bottom > 0 && r.right > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0'; };
    const text = pageText().replace(/\s+/g, ' '), locks = [...document.querySelectorAll('iframe')].filter(f => CHECKS.test(f.src));
    if (VERIFY.test(text) && (text.length < 2500 || [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]')].some(d => big(d, 80, 40) && VERIFY.test(d.innerText)))) return 'page';
    if (locks.some(f => /bframe|challenge/i.test(f.src) && big(f, 200, 240))) return 'page';
    return locks.some(f => big(f, 120, 40)) && ![...document.querySelectorAll('[name=g-recaptcha-response],[name=h-captcha-response],[name=cf-turnstile-response]')].some(x => x.value) ? 'box' : ''; };
  // What stands on a button, and what is in the form round it.
  const wordsOn = b => b ? String(b.innerText || b.value || b.getAttribute('aria-label') || b.title || '').replace(/\s+/g, ' ').trim().slice(0, 90) : '';
  const formOf = el => { const f = el.form || (el.closest && el.closest('form,[role=search],[role=form],dialog,[role=dialog]')); if (!f) return null;
    const i = [...f.querySelectorAll('input,textarea,select')].filter(x => !['hidden', 'submit', 'button', 'image', 'reset'].includes(x.type) && x.getClientRects().length), hint = x => [x.name, x.id, x.autocomplete, x.placeholder, x.getAttribute('aria-label')].join(' '), pw = i.filter(x => x.type === 'password');
    return {password: pw.length + (pw.some(x => /new-password/.test(x.autocomplete)) ? 1 : 0), card: i.some(x => /cc-(?:number|csc|exp)|card.{0,4}(?:number|no\b)|\bcvv|\bcvc/i.test(hint(x))), search: f.getAttribute('role') === 'search' || i.some(x => x.type === 'search') || (i.length <= 2 && i.some(x => /search|query|(?:^| )q(?: |$)|s\u00f8k|suche|buscar|recherche|cerca|zoek|szukaj|hledat|ara\b/i.test(hint(x)))), login: pw.length === 1 && i.filter(x => x.type !== 'checkbox').length <= 3, n: i.length}; };
  // The main button right under a line with the word "total" and a sum orders or pays, whatever is written on it and in whatever language.
  const TOTAL_ = /(?<![\p{L}])(?:totale?n?|totalt|totaal|gesamt\p{L}*|summe?|suma|somme|sum|\u00e0 payer|a pagar|da pagare|zu zahlen|te betalen|\u00e5 betale|att betala|at betale|yhteens\u00e4|maksettavaa|razem|do zap\u0142aty|celkem|spolu|\u00f6sszesen|skupaj|ukupno|\u0438\u0442\u043e\u0433\u043e|\u0432\u0441\u0435\u0433\u043e|\u043a \u043e\u043f\u043b\u0430\u0442\u0435|\u0440\u0430\u0437\u043e\u043c|\u0443\u0441\u044c\u043e\u0433\u043e|\u043e\u0431\u0449\u043e|\u03c3\u03cd\u03bd\u03bf\u03bb\u03bf|toplam|kokku|kop\u0101|i\u0161 viso|jumlah|t\u1ed5ng(?: c\u1ed9ng)?)(?![\p{L}])|\u0627\u0644\u0645\u062c\u0645\u0648\u0639|\u0627\u0644\u0625\u062c\u0645\u0627\u0644\u064a|\u05e1\u05d4"\u05db|\u0644\u05de\u062c\u0645\u0648\u0639|\u0645\u062c\u0645\u0648\u0639|\u0915\u0941\u0932|\u0e23\u0e27\u0e21|\u5408\u8ba1|\u603b\u8ba1|\u7e3d\u8a08|\u5408\u8a08|\ud569\uacc4|\ucd1d/iu, paysHere = el => { if (el.closest('nav,header,[role=menu],[role=tablist],table')) return false; const r = el.getBoundingClientRect(); if (r.width < 90 || r.height < 24) return false;
    for (let b = el.parentElement, k = 0; b && b !== document.body && k < 6; b = b.parentElement, k++) { const t = b.innerText || ''; if (t.length > 1800) return false; const L_ = t.split('\n').map(x => x.trim()).filter(Boolean); if (!L_.some((x, i) => x.length < 60 && TOTAL_.test(x) && /\d/.test(x + ' ' + (L_[i + 1] || '').slice(0, 24)))) continue;
      const l = [...b.querySelectorAll('button,[role=button],input[type=submit]')].filter(x => { const q = x.getBoundingClientRect(); return q.width >= 90 && q.height >= 24; }); return l.length > 0 && (l[l.length - 1] === el || !l.some(x => x !== el && x.getBoundingClientRect().width >= r.width)); }
    return false; };
  const sender = el => { const f = el && el.form; return f ? [...f.elements, ...f.querySelectorAll('input[type=image]')].find(b => (b.type === 'submit' || b.type === 'image') && !b.disabled) : null; };
  // The lines that put a sum beside a few words ("Total $12").
  globalThis.gbxTotals = () => { const out = [], lang = document.documentElement.lang || '', w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), was = new Set(); let n = 0;
    for (let x; (x = w.nextNode()) && n < 8000 && out.length < 200;) { n++; const s = x.textContent; if (s.length > 60 || !/\p{Nd}/u.test(s)) continue;
      for (let p = x.parentElement, i = 0; p && i < 5 && p !== document.body; i++, p = p.parentElement) { const t = (p.innerText || '').replace(/\s+/g, ' ').trim(); if (t.length > 110 || was.has(p)) break; const head = t.replace(/[^\p{L} ]+/gu, ' ').replace(/ +/g, ' ').trim(); if (head.length > 3) { was.add(p); out.push({text: t, head, lang}); break; } } }
    return out; };
  const setValue = (el, v) => {
    if (el.isContentEditable) { el.focus(); document.execCommand('selectAll', false, null); if (!document.execCommand('insertText', false, v)) el.textContent = v; fire(el, 'input'); return; }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, 'value');
    d && d.set ? d.set.call(el, v) : (el.value = v);
    fire(el, 'input');
  };
  const outline = (t, ms) => { const o = t.style.outline, off = t.style.outlineOffset;
    t.style.outline = '3px solid #0d6b5a'; t.style.outlineOffset = '2px'; setTimeout(() => { t.style.outline = o; t.style.outlineOffset = off; }, ms || 500); };
  const center = t => { const r = t.getBoundingClientRect(); return {x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2}; };
  const held = mods => { const o = {}; for (const k of mods || []) o[k === 'Control' ? 'ctrlKey' : k.toLowerCase() + 'Key'] = true; return o; };
  const click = (t, mods) => { if (mods && mods.length) { const o = held(mods); for (const ev of ['pointerdown', 'mousedown']) mouse(t, ev, o); if (t.focus) t.focus({preventScroll: true}); for (const ev of ['pointerup', 'mouseup', 'click']) mouse(t, ev, o); return; } for (const ev of ['pointerdown', 'mousedown']) mouse(t, ev); if (t.focus) t.focus({preventScroll: true}); for (const ev of ['pointerup', 'mouseup']) mouse(t, ev); t.click(); };
  const key = (el, k, type) => el.dispatchEvent(new KeyboardEvent(type, {key: k, code: k === ' ' ? 'Space' : k.length === 1 ? 'Key' + k.toUpperCase() : k, bubbles: true, cancelable: true}));
  const enter = el => { const go = key(el, 'Enter', 'keydown'); key(el, 'Enter', 'keypress'); key(el, 'Enter', 'keyup');
    if (go && el.form) el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); };
  // Where the browser's own mouse should press: a spot in view where this control is really on top, in the
  // coordinates of the whole tab. Null when it is covered, or in a frame whose place on the page cannot be read.
  // where something is let go: on another thing, before or after it, or some pixels away
  const dropSpot = (to, from) => { if (!to) return null; if (to.dx !== undefined || to.dy !== undefined) return from && {x: from.x + (to.dx || 0), y: from.y + (to.dy || 0)}; const e = globalThis.gbxEyesEl && gbxEyesEl(to); if (!e) return null; let r = e.target.getBoundingClientRect(); const at = () => (to.x !== undefined ? {x: r.left + to.x, y: r.top + to.y} : {x: r.left + r.width / 2, y: to.side === 'before' ? r.top + 3 : to.side === 'after' ? r.bottom - 3 : r.top + r.height / 2}), out = p => p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight;
    // a tall column: its middle may lie below the window, and nothing can be let go there. The part of it that is in sight will do
    let p = at(); if (out(p)) { if (r.bottom < 24 || r.top > innerHeight - 24 || r.right < 24 || r.left > innerWidth - 24) return p; const l = Math.max(r.left, 0), t = Math.max(r.top, 0), w = Math.min(r.right, innerWidth), h = Math.min(r.bottom, innerHeight); p = {x: p.x < 0 || p.x > innerWidth ? (l + w) / 2 : p.x, y: p.y < 0 || p.y > innerHeight ? (t + h) / 2 : p.y}; } return p; };
  // the same by script: for pages that listen to the pointer, and for those that use the browser's own drag and drop
  const carry = async (el, a, b) => { const at = (type, p, on, o = {}) => (on || el).dispatchEvent(new (/^pointer/.test(type) ? PointerEvent : /^drag|^drop/.test(type) ? DragEvent : MouseEvent)(type, {bubbles: true, cancelable: true, composed: true, view: window, clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y, buttons: 1, ...o})), wait = ms => new Promise(r => setTimeout(r, ms)), over = p => document.elementFromPoint(p.x, p.y) || document.body, own = el.closest('[draggable=true]');
    at('pointerdown', a); at('mousedown', a); if (own) { const d = new DataTransfer(), o = {dataTransfer: d}; at('dragstart', a, own, o); await wait(30); const x = over(b); at('dragenter', b, x, o); at('dragover', b, x, o); await wait(30); at('dragover', b, x, o); at('drop', b, x, o); at('dragend', b, own, o); return; }
    for (let i = 1; i <= 8; i++) { const p = {x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8}, x = over(p); at('pointermove', p, x); at('mousemove', p, x); await wait(16); } const x = over(b); at('pointerup', b, x, {buttons: 0}); at('mouseup', b, x, {buttons: 0}); };
  // the same press by script, at one place inside a thing
  const pressAt = p => { const el = document.elementFromPoint(p.x, p.y) || document.body, at = (k, o = {}) => el.dispatchEvent(new (/^pointer/.test(k) ? PointerEvent : MouseEvent)(k, {bubbles: true, cancelable: true, composed: true, view: window, clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y, ...o})); at('pointermove'); at('mousemove'); at('pointerdown', {buttons: 1}); at('mousedown', {buttons: 1}); at('pointerup'); at('mouseup'); at('click'); };
  const inside = (t, p) => { const r = t.getBoundingClientRect(); return {x: r.left + p.x, y: r.top + p.y}; };
  globalThis.gbxSpot = t => {
    let dx = 0, dy = 0;
    try { for (let w = window; w !== w.top; w = w.parent) { const f = w.frameElement; if (!f) return null; const r = f.getBoundingClientRect(); dx += r.left + f.clientLeft; dy += r.top + f.clientTop; } } catch (e) { return null; }
    const root = t.getRootNode().elementFromPoint ? t.getRootNode() : document, says = e => String(e.innerText || e.value || '').replace(/\s+/g, ' ').trim();
    // a press on a whole row must not land on a button that stands in it: that one does something else
    const other = e => { const b = e.closest('a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=switch],[role=tab],[role=menuitem],[contenteditable=true]'); return !!b && b !== t && t.contains(b) && says(b) !== says(t); };
    // the words are pressed, not the little arrow that stands beside them: some pages only listen to what was hit
    const word = t.firstElementChild && (() => { for (const n of t.childNodes) if (n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.data)) { const g = document.createRange(); g.selectNodeContents(n); const q = g.getClientRects()[0]; if (q && q.width > 4 && q.height > 4) return {x: q.left + q.width / 2, y: q.top + q.height / 2}; } return null; })();
    for (const r of [...t.getClientRects()].slice(0, 4)) {
      const l = Math.max(r.left, 0), u = Math.max(r.top, 0), w = Math.min(r.right, innerWidth) - l, h = Math.min(r.bottom, innerHeight) - u;
      if (w < 2 || h < 2) continue;
      for (const [fx, fy] of [[.5, .5], [.25, .5], [.75, .5], [.5, .25], [.5, .75], [.1, .5], [.9, .5], [.03, .5], [.97, .5], [.5, .06], [.5, .94]]) {
        const x = l + w * fx, y = u + h * fy, hit = root.elementFromPoint(x, y);
        if (hit && hit !== t && word && t.contains(hit) && word.x > 0 && word.y > 0 && word.x < innerWidth && word.y < innerHeight && root.elementFromPoint(word.x, word.y) === t) return {x: word.x + dx, y: word.y + dy};
        if (hit && (hit === t || (t.contains(hit) && !other(hit)))) return {x: x + dx, y: y + dy};
      }
    }
    return null;
  };
  // Did the press land where it was meant to? The page is asked afterwards; when it moved in between, the control
  // is pressed by script instead, once. A page that has already gone elsewhere answers nothing, which is fine.
  // And it only ever reaches the thing it was meant for. Between the look and the press a page may draw its list anew; then something else lies under
  // the mouse, or the same box shows another thing: then nobody hears of the press, and the agent looks again. The same control drawn anew is let through.
  const kin = (a, b) => { if (a === b || !a || !b) return true; const x = a.split(' '), y = b.split(' '), [s, l] = x.length > y.length ? [y, x] : [x, y], have = new Set(l); return s.filter(w => have.has(w)).length >= s.length * 0.75; };
  const saysOn = e => String(e.getAttribute('aria-label') || (/^(?:INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && !/^(?:button|submit|reset)$/.test(e.type) ? e.getAttribute('placeholder') || e.name || e.id || e.type : typeof e.value === 'string' && e.value) || e.textContent || e.title || e.id || e.getAttribute('class') || '').replace(/\(\d+\)/g, '(#)').replace(/\s+/g, ' ').trim().slice(0, 160);
  // The thing a control belongs to is the smallest box round it that says the name of the thing. When no name is known: its row, or the smallest box
  // that says more than its buttons do. So many steps up, and what stands there.
  const bare = s => String(s || '').replace(/[\s\u00a0\u2026]+/g, '').toLowerCase(), up = (e, k) => { while (e && k-- > 0) e = e.parentElement; return e && e !== document.body && e !== document.documentElement ? e : null; };
  const talks = e => { const w = document.createTreeWalker(e, 4); for (let n; (n = w.nextNode());) if (/\p{L}/u.test(n.data) && n.parentElement && !n.parentElement.closest('button,a,[role=button],[role=menuitem],script,style,svg')) return true; return false; };
  const boxOf = (e, name) => { if (name) for (let k = 1, a; k < 10 && (a = up(e, k)); k++) if (bare(a.textContent).includes(name)) return {k, named: true}; const li = e.parentElement && e.parentElement.closest('tr,li,[role=row],[role=listitem],[role=option],article'); for (let k = 1, a; k < 8 && (a = up(e, k)); k++) if (li ? a === li : talks(a)) return {k}; return {k: 0}; };
  globalThis.gbxAim = (t, name) => { if (globalThis.__gbxLand) globalThis.__gbxLand.over.abort(); const l = globalThis.__gbxLand = {t, hit: false, click: false, missed: false, over: new AbortController()}, o = {capture: true, signal: l.over.signal}, word = bare(name).slice(0, 40), row = boxOf(t, word), me = [t.tagName, saysOn(t), row.k ? saysOn(up(t, row.k)) : ''], hosts = []; let down = false;
    const twins = () => [...document.getElementsByTagName(me[0])].filter(x => saysOn(x) === me[1]).length, alone = twins() === 1, holds = (e, strict) => { if (!row.k) return !strict; const b = up(e, row.k); return !!b && (row.named ? bare(b.textContent).includes(word) : strict ? saysOn(b) === me[2] : kin(saysOn(b), me[2])); };
    for (let r = t.getRootNode(); r && r.host; r = r.host.getRootNode()) hosts.push(r.host);
    const same = e => { for (let k = 0; e && e.nodeType === 1 && k < 8; e = e.parentElement, k++) if (e.tagName === me[0] && saysOn(e) === me[1]) return holds(e, true) || (alone && !row.named && twins() === 1); return false; };
    const guard = e => { if (!e.isTrusted || down) return; const p = e.composedPath(), on = p.includes(t) || hosts.some(h => p.includes(h)); if (!l.missed && (on ? kin(saysOn(t), me[1]) && holds(t) : !t.isConnected && same(p[0]))) { down = true; return; } if (on) l.other = true; l.missed = true; e.preventDefault(); e.stopImmediatePropagation(); };
    for (const k of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu']) addEventListener(k, guard, o); setTimeout(() => l.over.abort(), 3000);
    addEventListener('mousedown', e => { if (e.isTrusted && e.composedPath().includes(t)) l.hit = true; }, {...o, once: true}); addEventListener('click', e => { if (e.composedPath().includes(t)) l.click = true; }, o); };
  // Did the press arrive? Leaving a field can move the page (a fault is shown, a line is added) or bring up a box, and the button is gone from under
  // the mouse before it is let go: then it is pressed once more by script. A box that asks whether to leave the page is told to stay first.
  const LEAVE = /(?<!\p{L})(?:leave|exit|unsaved|not (?:been )?saved|discard|lose (?:your|all|any|the)|abandon|forlat\w*|ulagre\w+|ikke (?:er )?lagret|l\u00e4mna|ospara\w+|inte sparad\w*|verlassen|ungespeichert\w*|nicht gespeichert\w*|verwerfen|verlaten|niet opgeslagen|quitter|non enregistr\w+|abandonner|salir|sin guardar|descartar|perder\w*|sair|n\u00e3o (?:foram )?(?:salv|guard)\w+|uscire|non (?:\w+ )?salvat\w+|abbandonare)(?!\p{L})/iu;
  const STAY = /^(?:cancel|no|no,? thanks?|stay.{0,24}|keep \p{L}+|go back|continue editing|avbryt|nei|nej|bli .{0,16}|fortsett .{0,16}|abbrechen|nein|(?:hier )?bleiben|annuler|non|rester.{0,16}|cancelar|quedar\w*.{0,16}|permanecer.{0,16}|seguir .{0,16}|annulla|resta.{0,16}|rimani.{0,16}|n\u00e3o|ficar.{0,16}|continuar .{0,16}|annuleren|nee|blijven)$/iu;
  globalThis.gbxLanded = async () => { const l = globalThis.__gbxLand; globalThis.__gbxLand = null; if (!l) return true; const end = x => { l.over.abort(); return x; }; if (l.missed && (l.other || !l.t.isConnected)) return end('gone'); if (!l.t.isConnected || (l.hit && l.click)) return end(true); if (!l.hit) { end(); l.t.click(); return false; }
    await new Promise(f => setTimeout(f, 30)); if (l.click || !l.t.isConnected || l.t.disabled) return end(true); const free = () => { const r = l.t.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, e = r.width && document.elementFromPoint(x, y); return !!e && (l.t.contains(e) || (e.contains(l.t) && !e.matches('body,html'))); }; end();
    if (!free()) { let stay = null; for (const b of document.querySelectorAll('button,[role=button],a,input[type=button],input[type=submit]')) { if (!STAY.test(String(b.value || b.innerText || '').trim())) continue; const r = b.getBoundingClientRect(), e = r.width && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!e || !b.contains(e)) continue; for (let a = b.parentElement, k = 0; a && k < 5 && a !== document.body; a = a.parentElement, k++) { const s = String(a.innerText || ''); if (s.length > 500) break; if (LEAVE.test(s)) { stay = b; break; } } if (stay) break; }
      if (!stay) return true; stay.click(); for (let k = 0; k < 15 && !free(); k++) await new Promise(f => setTimeout(f, 20)); if (!free()) return true; l.t.click(); return 'stayed'; }
    l.t.click(); return false; };
  // Is a cookie question lying over this control? The person decides that before the agent goes on.
  globalThis.gbxWall = t => { if (gbxSpot(t)) return ''; const r = t.getBoundingClientRect(); if (r.width < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 1 || r.left > innerWidth) return '';
    let e = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
    if (!e || t.contains(e)) return '';
    if (e.tagName === 'IFRAME' && /cookie|consent|gdpr|cmp|privacy|trustarc|sourcepoint/i.test(e.src + ' ' + e.title + ' ' + e.id)) return 'cookies';
    // the strip about cookies is only in the way of what lies under it: a menu that has slid over the button is no cookie question
    const c = gbxCookieBox(); if (!c || c.el.contains(t)) return ''; let own = false; for (let x = e; x; x = x.parentElement || (x.getRootNode && x.getRootNode().host) || null) if (x === c.el) { own = true; break; } const q = c.el.getBoundingClientRect(), z = t.getBoundingClientRect(), meets = q.left < z.right && q.right > z.left && q.top < z.bottom && q.bottom > z.top; return own || meets || q.height > innerHeight * 0.55 ? 'cookies' : ''; };
  // Before real typing: the field has the cursor and what it holds is selected, so typing replaces it.
  globalThis.gbxSelectIn = id => { const r = globalThis.__gbxScanEls && __gbxScanEls[id]; if (!r) return false; let el = r.el; const at = el.getBoundingClientRect(); if (el.isConnected) r.at = {left: at.left, top: at.top, right: at.right, bottom: at.bottom, width: at.width, height: at.height, x: at.x, y: at.y};
    if (document.activeElement !== el) { el.focus({preventScroll: true}); const x = globalThis.gbxSameField ? gbxSameField(el, at) : el; if (x && x !== el) { el = r.el = x; if (document.activeElement !== el) el.focus({preventScroll: true}); } }
    if (el.isContentEditable) document.execCommand('selectAll', false, null); else if (el.select) el.select();
    return (el.getRootNode().activeElement || document.activeElement) === el; };
  // Some pages draw a field anew with every change, and the rest of what is typed is lost. Then the new field is taken, with all it holds selected; true when it has to be written once more, all at once.
  globalThis.gbxRedrawn = (id, v) => { const r = globalThis.__gbxScanEls && __gbxScanEls[id]; if (!r || !r.at || r.el.isConnected || !globalThis.gbxSameField) return false; const x = gbxSameField(r.el, r.at); if (!x || x === r.el || !x.isConnected || !('value' in x)) return false; r.el = x; if (v !== undefined && String(x.value) === v) return false; if (document.activeElement !== x) x.focus({preventScroll: true}); if (x.select) x.select(); return true; };
  globalThis.gbxHolds = (id, v) => { const r = globalThis.__gbxScanEls && __gbxScanEls[id]; return !r || !r.el.isConnected || !('value' in r.el) || String(r.el.value) === v; };
  // A misspelt word in the name asked for is read as the closest word on the page, when nothing matched as written.
  const near = (a, b) => { const lim = a.length >= 8 ? 2 : a.length >= 5 ? 1 : 0; if (!lim || Math.abs(a.length - b.length) > lim) return 99;
    let p = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; }
    return p[b.length] <= lim ? p[b.length] : 99; };
  const respell = (text, cands) => { const vocab = new Set(cands.flatMap(c => gbxWords(c.label)));
    return gbxWords(text).map(w => { if (vocab.has(w)) return w; let b = w, d = 99; vocab.forEach(v => { const k = near(w, v); if (k < d) { d = k; b = v; } }); return b; }).join(' '); };
  const textEl = text => {  // the smallest element whose text holds these words
    const want = low(text), walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let first = null, n = 0;
    for (let node; (node = walker.nextNode());) { if (!low(node.textContent).includes(want)) continue;
      const p = node.parentElement; if (!p || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName) || !p.getClientRects().length) continue;
      n++; if (!first) first = p; }
    return {el: first, n};
  };
  const scrollable = () => { if (document.scrollingElement && document.scrollingElement.scrollHeight > innerHeight + 4) return document.scrollingElement;
    let best = null; for (const el of document.querySelectorAll('main,div,section,article,ul')) { if (el.scrollHeight > el.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(el).overflowY) && (!best || el.clientHeight > best.clientHeight)) best = el; }
    return best || document.scrollingElement || document.documentElement; };

  function direct(step, o) {
    if (step.type === 'pagehas') return {ok: true, hit: (step.texts || []).find(has) || ''};
    if (step.type === 'waitfor') return {ok: has(step.phrase), why: 'The page does not say \u201c' + step.phrase + '\u201d yet', retry: true, entry: {what: 'saw', kind: 'text', label: step.phrase}};
    if (step.type === 'press') {
      const el = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body, k = step.key;
      if (!o.dry) { const parts = k.split(/\+(?=.)/), last = parts.pop();
        if (parts.length) { const m = {ctrlKey: parts.includes('Control'), altKey: parts.includes('Alt'), metaKey: parts.includes('Meta'), shiftKey: parts.includes('Shift')}; for (const type of ['keydown', 'keyup']) el.dispatchEvent(new KeyboardEvent(type, {key: last, code: /^[a-z]$/i.test(last) ? 'Key' + last.toUpperCase() : last, bubbles: true, composed: true, cancelable: true, ...m})); if ((m.ctrlKey || m.metaKey) && /^a$/i.test(last)) { if (el.select) el.select(); else document.execCommand('selectAll'); } }
        else if (k === 'Enter') enter(el);
        else { const go = key(el, k, 'keydown'); key(el, k, 'keyup');
          if (go) { const s = scrollable();
            if (k === 'PageDown' || k === ' ') s.scrollBy(0, innerHeight * 0.85); else if (k === 'PageUp') s.scrollBy(0, -innerHeight * 0.85);
            else if (k === 'ArrowDown') s.scrollBy(0, 60); else if (k === 'ArrowUp') s.scrollBy(0, -60); else if (k === 'Home') s.scrollTo(0, 0); else if (k === 'End') s.scrollTo(0, s.scrollHeight);
            else if (k === 'Tab') { const f = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"])')].filter(e => !e.disabled && e.getClientRects().length);
              const next = f[(f.indexOf(el) + 1) % f.length]; if (next) next.focus(); }
            else if (k === 'Backspace' && 'value' in el) setValue(el, String(el.value).slice(0, -1));
            else if (k === 'Escape' && el.blur) el.blur(); } } }
      const box = el !== document.body ? el : null, on = !box ? null : k === 'Enter' && box.form && !['TEXTAREA', 'BUTTON'].includes(box.tagName) ? {label: wordsOn(sender(box)), sub: true, form: formOf(box)} : (k === 'Enter' || k === ' ') && box.matches('button,[role=button],input[type=submit],a') ? {label: wordsOn(box), sub: box.type === 'submit' && !!box.form, form: formOf(box)} : null;
      return {ok: true, entry: {what: 'press', kind: 'key', label: k === ' ' ? 'Space' : k}, on, lang: document.documentElement.lang || ''};
    }
    if (step.type === 'scroll' && step.a !== 'scrollto') {
      const s = scrollable(), n = step.times || 1;
      if (!o.dry) { if (step.dir === 'top') s.scrollTo(0, 0); else if (step.dir === 'bottom') s.scrollTo(0, s.scrollHeight); else s.scrollBy(0, (step.dir === 'up' ? -1 : 1) * innerHeight * 0.85 * n); }
      return {ok: true, entry: {what: 'scroll', kind: 'page', label: step.dir + (n > 1 ? ' \u00d7' + n : '')}};
    }
    if (step.type === 'find') { const {el, n} = textEl(step.phrase);
      if (!el) return {ok: false, why: '\u201c' + step.phrase + '\u201d is not on this page', retry: true};
      if (!o.dry) { gbxBring(el); outline(el, 2500); }
      return {ok: true, entry: {what: 'find', kind: 'text', label: step.phrase}, out: 'Found \u201c' + step.phrase + '\u201d ' + n + (n === 1 ? ' time' : ' times'), at: center(el)};
    }
    if (step.type === 'read') {
      const lines = a => a.filter(Boolean).slice(0, 300).join('\n');
      let out;
      if (step.what === 'title') out = document.title;
      else if (step.what === 'url') out = location.href;
      else if (step.what === 'selection') out = String(getSelection());
      else if (step.what === 'links') out = lines([...new Map([...document.querySelectorAll('a[href]')].filter(a => a.getClientRects().length).map(a => [a.href, (a.innerText || a.title || '').replace(/\s+/g, ' ').trim() + '\t' + a.href])).values()]);
      else if (step.what === 'headings') out = lines([...document.querySelectorAll('h1,h2,h3,h4,[role=heading]')].filter(h => h.getClientRects().length).map(h => h.innerText.replace(/\s+/g, ' ').trim()));
      else if (step.what === 'table') out = lines([...document.querySelectorAll('table')].slice(0, 5).flatMap(t => [...t.rows].map(r => [...r.cells].map(c => c.innerText.replace(/\s+/g, ' ').trim()).join('\t')).concat([''])));
      else if (step.what === 'page') out = pageText().replace(/\n{3,}/g, '\n\n').trim();
      else {  // a named thing: a field's value, else the line of text that holds the words
        const page = gbxScan(), want = gbxWords(step.phrase);
        const f = page.cands.find(c => ['text', 'textarea', 'select', 'combo'].includes(c.kind) && gbxLevel(want, c.label) >= 3);
        if (f) { const el = __gbxScanEls[f.id].el; out = f.kind === 'select' ? (el.selectedOptions[0] || {}).text || '' : el.value !== undefined ? el.value : el.textContent; }
        else { const {el} = textEl(step.phrase);
          if (!el) return {ok: false, why: 'Nothing on this page is called \u201c' + step.phrase + '\u201d', retry: true};
          let box = el; while (box.parentElement && box.parentElement !== document.body && (box.innerText || '').trim().length <= step.phrase.length + 3 && (box.parentElement.innerText || '').length < 400) box = box.parentElement;
          out = (box.innerText || '').replace(/\s+/g, ' ').trim(); }
      }
      return {ok: true, entry: {what: 'read', kind: step.what === 'target' ? 'text' : 'page', label: step.what === 'target' ? step.phrase : step.what}, out: String(out || '').slice(0, 20000)};
    }
    return null;
  }

  globalThis.gbxAct = async (step, o = {}) => {
    if (!document.body) return {ok: false, why: 'The page has no content yet', retry: true};
    if (CHECKS.test(location.href) && top !== self) return {ok: false, retry: true};  // the check itself, in a frame of its own
    const human = gbxHuman(); if (step.type === 'walls') { const w = gbxSkill(step, o); return {...w, human: human === 'page'}; }
    if (human === 'page') return {ok: false, verify: true, why: 'This page asks for human verification'};
    const k = globalThis.gbxSkill && gbxSkill(step, o);
    if (k) return k;
    const d = direct(step, o);
    if (d) return d;
    // a control that has already been chosen (mission.js looked at the page with core/eyes.js): nothing is searched for
    const aim = step.at ? globalThis.gbxEyesEl && gbxEyesEl(step.at) : null; if (step.at && !aim) return {ok: false, gone: true, why: 'This control is no longer on the page'};
    const page = aim ? {cands: [aim.c], modal: false} : gbxScan({ctx: !!(step.target && step.target.near) || step.a === 'select' || step.type === 'select'}); if (aim) globalThis.__gbxScanEls = {[aim.c.id]: {el: aim.el, target: aim.target}};
    const avoid = (o.avoid || []).map(gbxWords).filter(w => w.length);
    const banned = c => avoid.some(w => gbxLevel(w, c.label) >= 4 || (c.alts || []).some(a => gbxLevel(w, a) >= 5));
    const cands = page.cands.filter(c => !banned(c));
    if (!cands.length) return aim ? {ok: false, why: 'You said never to use \u201c' + aim.c.label + '\u201d'} : {ok: false, why: 'This page has no controls the agent may use', retry: true};
    const a = step.type === 'submit' ? 'click' : step.type === 'download' ? 'click' : step.a || step.type;
    const g = {a, target: step.type === 'submit' ? {text: 'submit'} : step.target, value: step.value, vk: step.vk || ''};
    let respelt = '';
    if (g.target && g.target.text && step.type !== 'submit') { const w = gbxWords(g.target.text);
      if (!cands.some(c => gbxLevel(w, c.label) >= 3 || (c.alts || []).some(x => gbxLevel(w, x) >= 3))) {
        const other = (globalThis.gbxSame ? gbxSame(g.target.text) : []).find(x => cands.some(c => gbxLevel(gbxWords(x), c.label) >= 4));
        const fixed = other || respell(g.target.text, cands);
        if (fixed !== w.join(' ')) { respelt = 'Read \u201c' + g.target.text + '\u201d as \u201c' + fixed + '\u201d. '; g.target = {...g.target, text: fixed}; } } }
    const feats = aim ? [[]] : gbxGroundFeatures(g, cands, page);
    let best = -1, bs = -Infinity;
    const score = aim ? [10] : feats.map(f => { const s = gbxBrain('ground', f); return s[1] - s[0]; });
    if (step.type === 'submit' && !aim) {  // the button that hands the form in: the one in the form being worked on, else what the model finds
      const subs = cands.map((c, i) => i).filter(i => cands[i].submit && !cands[i].disabled);
      const here = document.activeElement && document.activeElement.form;
      best = subs.find(i => here && __gbxScanEls[cands[i].id].el.form === here);
      if (best === undefined) best = subs.length ? subs.reduce((x, y) => (cands[y].dlg || (cands[y].inView && !cands[x].inView) ? y : x)) : -1;
      if (best >= 0) bs = Math.max(1, score[best]);
    }
    if (best < 0) score.forEach((s, i) => { if (s > bs) { bs = s; best = i; } });
    // Guard: the model turned everything down although a usable control carries exactly the words asked for (it is
    // shy of twins, and of the page behind a cookie banner). The best-scored of those is used, and the log says so.
    // A cookie banner does not block the page; a real dialog does, and what lies behind one stays refused.
    let guard = '';
    if (step.type !== 'submit' && bs <= 0 && g.target && g.target.text) {
      const no = ['unfit', 'role_no', 'ord_no', 'near_no', 'disabled', 'sem_no'].concat(page.modal ? ['dlg_out'] : []);
      const sure = feats.map((f, i) => i).filter(i => feats[i].includes('best') && (feats[i].includes('m:exact') || (feats[i].includes('m:phrase') && cands[i].kind === 'link')) && !no.some(n => feats[i].includes(n)));
      if (sure.length) { best = sure.reduce((x, y) => score[y] > score[x] ? y : x); bs = 1;
        guard = 'The model was unsure, but this control carries the name asked for' + (sure.length > 1 ? ' (one of ' + sure.length + ')' : '') + '.'; }
    }
    // A control is only used when its name holds every word asked for. Anything less is a guess, and the person is asked.
    if (best >= 0 && bs > 0 && step.type !== 'submit' && a !== 'scrollto' && g.target && g.target.text && !(a === 'select' && ['radio', 'option', 'checkbox', 'menuitem', 'switch'].includes(cands[best].kind))) {
      const w = gbxWords(g.target.text), c = cands[best];
      if (w.length && Math.max(gbxLevel(w, c.label), ...(c.alts || []).map(x => gbxLevel(w, x))) < 3) { best = -1; bs = 0; }
    }
    if (a === 'scrollto' && g.target && g.target.text) {  // a heading or a line of text is as good a place to scroll to as a control
      const lv = best >= 0 && bs > 0 ? gbxLevel(gbxWords(g.target.text), cands[best].label) : 0, hit = lv < 4 ? textEl(g.target.text) : {};
      if (hit.el) { if (!o.dry) { gbxBring(hit.el); outline(hit.el, 1500); }
        return {ok: true, entry: {what: 'scroll to', kind: 'text', label: g.target.text, rule: '', score: 1}, at: center(hit.el)}; }
    }
    if ((best < 0 || bs <= 0) && a === 'click' && g.target && g.target.text) {  // a link of that name inside a closed menu
      const w = gbxWords(g.target.text), hid = [...document.querySelectorAll('a[href]')].find(x => /^https?:|^file:/.test(x.href) && x.href.split('#')[0] !== location.href.split('#')[0] && gbxLevel(w, x.textContent) === 5 && !avoid.some(v => gbxLevel(v, x.textContent) >= 4));
      if (hid) return {ok: true, entry: {what: 'click', kind: 'link', label: hid.textContent.replace(/\s+/g, ' ').trim().slice(0, 90), text: '', rule: '', score: 1, href: hid.href, note: 'It is inside a closed menu, so its page was opened directly.'}, on: {label: wordsOn(hid) || hid.textContent.trim(), link: true}, lang: document.documentElement.lang || '', goHere: hid.href};
    }
    if (best < 0 || bs <= 0) {
      const want = gbxWords((g.target && g.target.text) || g.value || '');
      const seen = cands.map(c => [Math.max(gbxLevel(want, c.label), ...(c.alts || []).map(x => gbxLevel(want, x) - 0.5)), c.label || c.alts[0] || c.kind]).filter(x => x[0] > 0).sort((x, y) => y[0] - x[0]).map(x => x[1].slice(0, 60)).filter((x, i, l) => l.indexOf(x) === i).slice(0, 5);
      const what = g.target && (g.target.text || g.target.role) ? '\u201c' + (g.target.text || g.target.role) + '\u201d' : g.value ? 'a place for \u201c' + (o.secret ? '\u2022\u2022\u2022' : g.value) + '\u201d' : 'a control';
      return {ok: false, retry: true, typed: page.cands.some(c => ['text', 'textarea', 'password'].includes(c.kind) && c.value && __gbxScanEls[c.id].el.defaultValue !== undefined && __gbxScanEls[c.id].el.value !== __gbxScanEls[c.id].el.defaultValue), why: 'Could not find ' + what + ' on this page' + (seen.length ? '. Closest: ' + seen.join(', ') : ''), seen, lang: document.documentElement.lang || '',
        names: a === 'click' ? [...new Set(cands.map(c => (c.label || c.alts[0] || '').replace(/\s+/g, ' ').trim()).filter(x => x && x.length < 61))].slice(0, 400) : []};
    }
    const c = cands[best], {el, target} = __gbxScanEls[c.id], isSel = c.kind === 'select';
    const shownValue = o.secret ? '\u2022\u2022\u2022\u2022\u2022\u2022' : g.value;
    // what the page's code calls a thing ("1739928974865", "button") is no name for a person: then it goes by what stands on it or beside it
    const dull = x => !x || x === c.kind || /^[\w-]*\d{6,}[\w-]*$/.test(x) || /^(?:button|link|text|input|select|combo|other|field|icon|image|span|div)$/i.test(x), name = [c.label, step.at && step.at.s, ...(c.alts || [])].find(x => !dull(x)) || c.label || c.alts[0] || c.kind;
    const entry = {what: a === 'type' && isSel ? 'select' : a, kind: c.kind, label: name.slice(0, 90), text: a === 'type' || a === 'select' ? String(shownValue == null ? '' : shownValue).slice(0, 140) : '',
      rule: aim ? step.rule || '' : gbxBrainName() === 'tm' ? gbxExplain(GBX_AGENT.ground, feats[best]) : '', score: bs,
      secretField: c.kind === 'password', href: c.href || ''};
    if (guard || respelt) entry.guard = (respelt + guard).trim();
    // sending a search is not handing in a form
    entry.search = ['text', 'combo', 'textarea'].includes(c.kind) && (c.itype === 'search' || /search|s\u00f8k|query/i.test([c.label, ...(c.alts || [])].join(' ')));
    // a link of the website's own menu to one of its pages ("#pay") only leads there, whatever it is called; "#" alone is a button
    const goes = c.kind === 'link' && /^(?:https?|file):/.test(c.href) && (c.href.split('#')[0] !== location.href.split('#')[0] || (/#[!\/]?[\p{L}\p{N}][^#]*$/u.test(c.href) && !document.getElementById(c.href.split('#').pop()) && !!el.closest('nav,aside,header,[role=navigation]'))), hands = a === 'type' && step.enter && !entry.search;
    const on = a === 'click' ? {label: c.label || c.alts[0] || '', sub: c.submit || step.type === 'submit', link: goes, form: formOf(el), pays: c.kind === 'button' && paysHere(el)} : hands ? {label: wordsOn(sender(el)), sub: true, form: formOf(el)} : null;
    if (on && on.link) entry.way = 1;  // it only led somewhere
    const tongue = {lang: document.documentElement.lang || '', names: on ? cands.filter(x => x.label && x.label.length < 40).slice(0, 80).map(x => x.label) : []};
    if (!o.quiet) try { gbxBring(target); } catch (e) {}
    const at = center(target);
    if (o.dry) return {ok: true, entry, at, on, ...tongue, box: !!on && human === 'box', wall: gbxWall(target)};
    try {
      if (o.human) { outline(target, 700); await sleep(120); }
      // Real input: say where to press, and the engine presses there with the browser's own mouse and keyboard.
      const hard = isSel || (a === 'type' && /^(date|time|month|week|datetime-local|color|range)$/.test(c.itype));
      if (o.real && !hard && a !== 'scrollto') {
        // a menu that slides in, a section that opens: pressed is what stands still
        if (!document.hidden) { let r0 = target.getBoundingClientRect(); for (let k = 0; k < 28; k++) { await sleep(k ? 30 : 17); const r1 = target.getBoundingClientRect(); if (Math.abs(r0.left - r1.left) + Math.abs(r0.top - r1.top) + Math.abs(r0.width - r1.width) + Math.abs(r0.height - r1.height) < 0.6) break; r0 = r1; } }
        const spot = step.spot ? inside(target, step.spot) : gbxSpot(target), what = a === 'check' || a === 'uncheck' ? (c.checked !== (a === 'check') ? 'click' : '') : a === 'select' ? (c.checked && c.kind !== 'combo' ? '' : 'click') : a;
        if (a === 'draw') return {ok: true, entry, at, real: {do: 'draw', path: step.path.map(p => inside(target, p)), id: c.id}};
        if (a === 'drag') { const b = dropSpot(step.to, spot); if (spot && b && !el.closest('[draggable=true]')) return {ok: true, entry, at, real: {do: 'drag', ...spot, to: b, id: c.id}}; }
        else if (spot && what && what !== 'hover') gbxAim(target, step.at && (step.at.p || step.at.r));
        if (spot && what && a !== 'drag') return {ok: true, entry, at, real: {do: what, ...spot, id: c.id, pick: a === 'select' && c.kind === 'combo', blank: !!(el.closest && el.closest('a[target=_blank]'))}};
        if (what && !(a === 'drag' && el.closest('[draggable=true]'))) entry.note = 'Something covers this control, so it was used by script instead of the mouse.';
      }
      const link = a === 'click' && (el.closest ? el.closest('a[href]') : null);
      if (link && link.target === '_blank' && /^https?:|^file:/.test(link.href)) return {ok: true, entry, at, openTab: link.href};
      if (a === 'draw') { const p = step.path.map(p => inside(target, p)), at = (k, q, on, b) => (document.elementFromPoint(q.x, q.y) || on).dispatchEvent(new MouseEvent(k, {bubbles: true, cancelable: true, composed: true, view: window, clientX: q.x, clientY: q.y, buttons: b})); at('mousedown', p[0], target, 1); for (const q of p.slice(1)) { at('mousemove', q, target, 1); await sleep(4); } at('mouseup', p[p.length - 1], target, 0); }
      else if (a === 'click' && step.spot) pressAt(inside(target, step.spot));
      else if (a === 'click') click(target, step.mods);
      else if (a === 'doubleclick') { click(target); click(target); mouse(target, 'dblclick'); }
      else if (a === 'rightclick') { const r = target.getBoundingClientRect(); target.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, view: window, button: 2, buttons: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2})); }
      else if (a === 'drag') { const from = step.spot ? inside(target, step.spot) : center(target), to = dropSpot(step.to, from); if (!to) return {ok: false, why: 'I do not see where to drop it'}; await carry(target, from, to); }
      else if (a === 'hover') { for (const ev of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'mousemove']) mouse(target, ev); }
      else if (a === 'scrollto') outline(target, 1500);
      else if (a === 'check' || a === 'uncheck') { if (c.checked !== (a === 'check')) click(el.tagName === 'INPUT' && target === el ? el : target); else entry.note = 'It was already ' + (c.checked ? 'ticked' : 'unticked') + '.'; }
      else if (a === 'clear') { el.focus(); setValue(el, ''); fire(el, 'change'); }
      else if (isSel) {
        const want = gbxWords(g.value); let oi = -1, ol = 0;
        [...el.options].forEach((op, i) => { const l = gbxLevel(want, op.text) || (low(op.value) === low(g.value) ? 5 : 0); if (l > ol) { ol = l; oi = i; } });
        if (oi < 0) return {ok: false, why: '\u201c' + c.label + '\u201d has no option \u201c' + g.value + '\u201d. It offers: ' + [...el.options].map(x => x.text.trim()).filter(Boolean).slice(0, 8).join(', ')};
        el.focus(); el.selectedIndex = oi; fire(el, 'input'); fire(el, 'change'); entry.text = el.options[oi].text.trim();
      } else if (a === 'select') {
        if (c.kind === 'combo') {  // a list built by script: open it, then take the option by name
          click(target); await sleep(300);
          const p2 = gbxScan(), want = gbxWords(g.value);
          const opt = p2.cands.filter(x => ['option', 'menuitem', 'radio'].includes(x.kind)).map(x => [gbxLevel(want, x.label), x]).sort((x, y) => y[0] - x[0])[0];
          if (!opt || opt[0] < 3) return {ok: false, why: 'The list \u201c' + c.label + '\u201d has no option \u201c' + g.value + '\u201d'};
          click(__gbxScanEls[opt[1].id].target);
        } else if (!c.checked) click(target);
      } else if (a === 'type') {
        const v = String(g.value == null ? '' : g.value);
        el.focus();
        if (o.human && v.length <= 80 && !el.isContentEditable) { setValue(el, ''); for (let i = 1; i <= v.length; i++) { setValue(el, v.slice(0, i)); await sleep(28); } }
        else setValue(el, v);
        fire(el, 'change');
        if (!o.secret && 'value' in el && String(el.value) !== v && el.type !== 'number' && el.type !== 'date') entry.note = 'The field did not keep the value as typed.';
        if (step.enter) enter(el);
      }
    } catch (e) { return {ok: false, why: 'The action failed: ' + String(e).slice(0, 140), entry}; }
    return {ok: true, entry, at};
  };
  globalThis.gbxOption = value => { const want = gbxWords(value);
    const opt = gbxScan().cands.filter(x => ['option', 'menuitem', 'radio'].includes(x.kind)).map(x => [gbxLevel(want, x.label), x]).sort((x, y) => y[0] - x[0])[0];
    if (!opt || opt[0] < 3) return null; const t = __gbxScanEls[opt[1].id].target; gbxBring(t, 1); return gbxSpot(t); };
  // What the agent sees on this page, for the "Browser" view: counts and the names of the controls.
  globalThis.gbxSee = () => { const p = gbxScan();
    return {title: p.title, url: p.url, dialog: p.dialog, cands: p.cands.map(c => ({id: c.id, kind: c.kind, label: c.label || c.alts[0] || '', region: c.region, inView: c.inView}))}; };
  globalThis.gbxPoint = id => { const r = globalThis.__gbxScanEls && __gbxScanEls[id]; if (r) { gbxBring(r.target); outline(r.target, 1800); } };
})();
