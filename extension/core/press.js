// A press and a key by script that component libraries take for the real thing (used when the browser's own mouse cannot be used).
//   await gbxPress(el, {x, y, button, hold})   pointer, mouse and click events with every field set, in the order a browser sends them
//   gbxKey(el, 'Enter')                        keydown, keypress, keyup with keyCode; what the browser itself would do (send the form, tick the box, press the button) is done too
//   await gbxType(el, text)                    replaces what a field holds, letter by letter as far as pages can tell
// Order and fields follow the UI Events and Pointer Events standards and @testing-library/user-event 14 (MIT).
(() => {
  const FOCUS = 'input,textarea,select,button,a[href],summary,[tabindex],[contenteditable=""],[contenteditable=true],iframe,audio[controls],video[controls]';
  const own = Object.getOwnPropertyDescriptor, set = (el, v) => { const P = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement, d = own(P.prototype, 'value'); d.set.call(el, v); };
  const up = e => e.parentElement || (e.getRootNode().host || null), deep = (x, y) => { let e = document.elementFromPoint(x, y); while (e && e.shadowRoot) { const i = e.shadowRoot.elementFromPoint(x, y); if (!i || i === e) break; e = i; } return e; };
  const active = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
  globalThis.gbxPress = async (el, o = {}) => {
    const r = el.getBoundingClientRect(), x = o.x ?? r.left + Math.min(r.width / 2, 60), y = o.y ?? r.top + r.height / 2, hit = deep(x, y), t = hit && el.contains(hit) ? hit : el;   // the innermost element under the point, as a browser does
    const base = {bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x + screenX, screenY: y + screenY, button: 0, detail: 0}, P = {pointerId: 1, width: 1, height: 1, pointerType: 'mouse', isPrimary: true};
    const ptr = (type, buttons, more) => t.dispatchEvent(new PointerEvent(type, {...base, ...P, button: /down|up/.test(type) ? 0 : -1, buttons, pressure: buttons ? .5 : 0, ...more})), mou = (type, buttons, detail, more) => t.dispatchEvent(new MouseEvent(type, {...base, buttons, detail, ...more}));
    for (const [p, m] of [['pointerover', 'mouseover'], ['pointerenter', 'mouseenter'], ['pointermove', 'mousemove']]) { const b = !/enter/.test(p); if (b) { ptr(p, 0); mou(m, 0, 0); } else for (let e = t; e; e = up(e)) { e.dispatchEvent(new PointerEvent(p, {...base, ...P, bubbles: false, cancelable: false})); e.dispatchEvent(new MouseEvent(m, {...base, bubbles: false, cancelable: false})); } }
    if (o.hover) return true;
    const quiet = !ptr('pointerdown', 1), go = quiet || mou('mousedown', 1, 1);   // a page that stops pointerdown gets no mouse events after it
    if (go) { let f = t; while (f && !(f.matches && f.matches(FOCUS) && !f.disabled)) f = up(f); const l = t.closest && t.closest('label'); if (!f && l && l.control) f = null; if (f) f.focus({preventScroll: true}); else if (active() && active() !== document.body && !l) active().blur(); }
    if (o.hold) await new Promise(k => setTimeout(k, o.hold)); else await Promise.resolve();
    const at = t.isConnected ? t : deep(x, y) || el; if (at !== t && !el.contains(at)) return true;   // gone after the press: it has done its work
    ptr('pointerup', 0); if (!quiet) mou('mouseup', 0, 1);
    if (t.disabled) return false; const C = new PointerEvent('click', {...base, ...P, detail: 1}); return t.dispatchEvent(C) || true; };
  const CODE = {Enter: 13, ' ': 32, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35, PageUp: 33, PageDown: 34};
  const code = k => k === ' ' ? 'Space' : /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : /^\d$/.test(k) ? 'Digit' + k : CODE[k] ? k : '', num = k => CODE[k] || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0);
  const kev = (el, type, k) => { const c = type === 'keypress' ? (k === 'Enter' ? 13 : k.charCodeAt(0)) : num(k); return el.dispatchEvent(new KeyboardEvent(type, {key: k, code: code(k), keyCode: c, which: c, charCode: type === 'keypress' ? c : 0, bubbles: true, cancelable: true, composed: true, view: window})); };
  const edits = e => e && (e.isContentEditable || (e.matches && e.matches('textarea,input') && !/^(checkbox|radio|button|submit|reset|file|image|range|color|hidden)$/.test(e.type) && !e.readOnly && !e.disabled));
  // execCommand sends no beforeinput, and date fields and editors listen to it: it is sent first, and the page may answer for itself
  const asks = (e, data, inputType = 'insertText') => e.dispatchEvent(new InputEvent('beforeinput', {bubbles: true, cancelable: true, composed: true, data, inputType}));
  const native = (el, k) => {   // what the browser does with the key when the page lets it
    if (k.length === 1 && edits(active())) { if (asks(active(), k)) document.execCommand('insertText', false, k); return; }   // a trusted input event, maxlength and undo as with a person
    if (k === 'Backspace' && edits(active())) { if (asks(active(), null, 'deleteContentBackward')) document.execCommand('delete'); return; }
    if (k === 'Enter') { if (el.matches('button,a[href],summary,input[type=button],input[type=submit],input[type=reset]')) el.click();
        else if (el.form && el.tagName === 'INPUT') { const f = el.form, b = [...f.elements].find(e => (e.type === 'submit' || e.type === 'image')); if (b) { if (!b.disabled) b.click(); } else if ([...f.elements].filter(e => e.tagName === 'INPUT' && !/^(hidden|checkbox|radio|button|submit|reset|file|image|range|color)$/.test(e.type)).length <= 1) f.requestSubmit(); } return; }
    if (el.type === 'range' && /^(Arrow|Home|End|Page)/.test(k)) { const v = el.value; if (/Right|Up/.test(k)) k === 'PageUp' ? el.stepUp(10) : el.stepUp(); else if (/Left|Down/.test(k)) k === 'PageDown' ? el.stepDown(10) : el.stepDown(); else el.value = k === 'Home' ? el.min || 0 : el.max || 100; const n = el.value; set(el, v); set(el, n); el.dispatchEvent(new Event('input', {bubbles: true, composed: true})); el.dispatchEvent(new Event('change', {bubbles: true})); } };
  globalThis.gbxKey = (el, k) => { el = el || active() || document.body; if (kev(el, 'keydown', k)) { const go = k === 'Enter' || k.length === 1 ? kev(el, 'keypress', k) : true; if (go) native(el, k); } const e = active() || el; const u = kev(e.isConnected ? e : document.body, 'keyup', k); if (k === ' ' && u && e.matches && e.matches('button,summary,input[type=checkbox],input[type=radio],input[type=button],input[type=submit]')) e.click(); return true; };
  globalThis.gbxType = async (el, text, o = {}) => {
    if (active() !== el) await gbxPress(el); let e = active() && active().matches('input,textarea,[contenteditable=""],[contenteditable=true]') ? active() : el;   // a list box may have moved the cursor to a field of its own
    if (e.isContentEditable) { document.execCommand('selectAll'); return !asks(e, text) || document.execCommand('insertText', false, text); }
    if (/^(date|time|month|week|datetime-local|color|range|number)$/.test(e.type) || !e.setSelectionRange) { set(e, text); e.dispatchEvent(new InputEvent('input', {bubbles: true, composed: true, inputType: 'insertReplacementText', data: text})); e.dispatchEvent(new Event('change', {bubbles: true})); return e.value === text; }
    if (e.readOnly || e.disabled) return false;
    const put = t => { const had = e.value; if (!asks(e, t)) return; if (document.execCommand('insertText', false, t) && (e.value !== had || !t)) return; const s = e.selectionStart ?? e.value.length, n = e.selectionEnd ?? s;   // a page can hold the cursor elsewhere: then the value is set directly
      set(e, e.value.slice(0, s) + t + e.value.slice(n)); try { e.setSelectionRange(s + t.length, s + t.length); } catch (x) {} e.dispatchEvent(new InputEvent('input', {bubbles: true, composed: true, data: t, inputType: 'insertText'})); };
    if (e.value) { try { e.select(); } catch (x) {} if (!document.execCommand('delete') && e.value) { set(e, ''); e.dispatchEvent(new InputEvent('input', {bubbles: true, composed: true, inputType: 'deleteContentBackward'})); } }
    const all = [...text], slow = all.length <= 60; if (!slow) put(all.slice(0, -1).join(''));   // long texts at once, the last letter as a key
    for (const c of slow ? all : all.slice(-1)) { if (kev(e, 'keydown', c) && kev(e, 'keypress', c)) put(c); kev(e, 'keyup', c); if (o.pace) await new Promise(k => setTimeout(k, o.pace)); }
    if (o.done !== false) e.dispatchEvent(new Event('change', {bubbles: true})); return e.value === text; };
})();
