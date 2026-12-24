// Chrome's own view of a page (Page.getAnnotatedPageContent, Chrome 139+ through chrome.debugger), decoded without a library.
// gbxApc(base64) -> {url, title, focus, nodes, popup}; every node: {id, up, type, text, label, role, reasons, off, box, seen, z, control, href, form, ad, roles, frame, scroll}
//   box, seen   in the pixels of the screen, not of the page: divide by devicePixelRatio (which holds the zoom too); view is in the pixels of the page
//   id     the backend node id: DOM.resolveNode, DOM.focus, DOM.scrollIntoViewIfNeeded and DOM.getContentQuads take it directly
//   reasons  a set of why the node can be clicked (see WHY), off a set of why it cannot be used (see OFF): both are ready Boolean facts
// The field numbers are those of Chromium's components/optimization_guide/proto/features/common_quality_data.proto (BSD licence).
globalThis.gbxApc = (() => {
  const WHY = {0: 'control', 1: 'click', 2: 'mouse', 3: 'key', 4: 'edit', 5: 'pointer', 6: 'role', 7: 'popup', 8: 'open', 9: 'closed', 10: 'tab', 11: 'complete', 12: 'press', 13: 'hover', 14: 'hovercss', 15: 'toggle', 16: 'select', 17: 'enter', 18: 'over'};
  const OFF = {1: 'disabled', 2: 'ariadisabled', 3: 'notallowed', 4: 'ariahidden', 5: 'presentation', 6: 'nopointer', 7: 'unreachable'};
  const TYPE = {1: 'root', 2: 'box', 3: 'iframe', 4: 'p', 5: 'heading', 6: 'ol', 7: 'ul', 8: 'form', 9: 'image', 10: 'table', 11: 'cell', 20: 'text', 21: 'row', 22: 'link', 23: 'li', 24: 'control', 25: 'svg', 26: 'canvas', 27: 'video', 28: 'modal', 29: 'dialog', 31: 'label'};
  const ROLE = {5: 'header', 6: 'nav', 7: 'search', 8: 'main', 9: 'article', 10: 'section', 11: 'aside', 12: 'footer', 13: 'hidden', 14: 'paid'};
  const CONTROL = {1: 'edit', 2: 'checkbox', 3: 'email', 4: 'month', 5: 'number', 6: 'password', 7: 'radio', 8: 'search', 9: 'tel', 10: 'text', 11: 'url', 12: 'select', 13: 'multiple', 15: 'textarea', 16: 'button', 17: 'submit', 18: 'reset', 19: 'popover', 20: 'fieldset', 21: 'button', 22: 'color', 23: 'date', 24: 'datetime', 25: 'file', 26: 'image', 27: 'range', 28: 'reset', 29: 'submit', 30: 'time', 31: 'week'};
  // a message is read by a table: field number -> [name, kind]; kind: v number, s text, d double, or another table; a star means a list
  const Box = {1: ['x', 'v'], 2: ['y', 'v'], 3: ['w', 'v'], 4: ['h', 'v']};
  const Option = {1: ['value', 's'], 2: ['text', 's'], 3: ['on', 'v'], 4: ['off', 'v']};
  const Tool = {2: ['name', 's'], 3: ['about', 's'], 4: ['input', 's']};
  const Frame = {4: ['url', 's'], 5: ['title', 's'], 9: ['tools', Tool, '*']};
  const Attr = {2: ['id', 'v'], 3: ['type', 'v'], 4: ['geo', {1: ['all', Box], 2: ['seen', Box], 8: ['css', 'v']}], 9: ['frame', {3: ['data', Frame], 4: ['closed', 'v']}],
    10: ['text', {1: ['t', 's'], 3: ['style', {1: ['size', 'v'], 2: ['bold', 'v']}]}], 11: ['image', {2: ['alt', 's']}], 14: ['link', {1: ['url', 's']}], 15: ['roles', 'v', '*'], 16: ['label', 's'],
    19: ['form', {1: ['name', 's'], 2: ['action', 's']}], 20: ['control', {1: ['name', 's'], 2: ['value', 's'], 3: ['type', 'v'], 4: ['options', Option, '*'], 5: ['placeholder', 's'], 6: ['checked', 'v'], 7: ['required', 'v'], 9: ['fill', 'v', '*'], 11: ['readonly', 'v'], 12: ['datalist', 'v'], 13: ['complete', 'v']}],
    21: ['act', {7: ['focusable', 'v'], 12: ['scroll', {3: ['x', 'v'], 4: ['y', 'v']}], 13: ['z', 'v'], 15: ['why', 'v', '*'], 16: ['disabled', 'v'], 17: ['off', 'v', '*'], 18: ['tabbable', 'v']}],
    25: ['labelFor', 'v'], 26: ['aria', 'v'], 28: ['ad', 'v'], 29: ['redacted', 'v']};
  const Node = {2: ['a', Attr]}; Node[1] = ['kids', Node, '*'];
  const Page = {2: ['root', Node], 3: ['main', Frame], 4: ['info', {1: ['focus', 'v']}], 5: ['view', Box], 8: ['popup', {1: ['root', Node], 4: ['opener', 'v']}]};
  const utf = new TextDecoder();
  let b, p;
  const num = () => { let x = 0, m = 1, c; do { c = b[p++]; x += (c & 127) * m; m *= 128; } while (c > 127); return x > 0x7fffffffffff ? x - 18446744073709551616 : x; };
  const read = (T, end) => {
    const o = {};
    while (p < end) {
      const tag = num(), f = T[Math.floor(tag / 8)], wire = tag & 7;
      if (!f) { if (wire === 0) num(); else if (wire === 2) { const n = num(); p += n; } else p += wire === 1 ? 8 : 4; continue; }
      const [name, kind, many] = f; let v;
      if (wire === 2) { const n = num(), stop = p + n;
        if (kind === 's') { v = utf.decode(b.subarray(p, stop)); p = stop; } else if (kind === 'v') { while (p < stop) (o[name] || (o[name] = [])).push(num()); continue; } else v = read(kind, stop); }
      else if (wire === 0) v = num(); else { v = new DataView(b.buffer, b.byteOffset + p, 8).getFloat64(0, true); p += 8; }
      if (many) (o[name] || (o[name] = [])).push(v); else o[name] = v;
    }
    return o; };
  const pick = (list, names) => new Set((list || []).map(x => names[x]).filter(Boolean));
  return text => {
    const s = atob(text); b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); p = 0;
    const page = read(Page, b.length), nodes = [];
    const walk = (n, up, frame) => {
      const a = n.a || {}, act = a.act || {}, c = a.control, g = a.geo || {}, i = nodes.length;
      const node = {i, up, id: a.id || 0, type: TYPE[a.type] || '', text: a.text ? a.text.t || '' : a.image ? a.image.alt || '' : '', label: a.label || '', reasons: pick(act.why, WHY), off: pick(act.off, OFF), disabled: !!act.disabled,
        box: g.all || null, seen: g.seen || null, fixed: !!(g.css && g.css > 2), z: act.z || 0, tabbable: !!act.tabbable, scroll: act.scroll || null, href: a.link ? a.link.url || '' : '', form: a.form || null, labelFor: a.labelFor || 0, aria: a.aria || 0, ad: !!a.ad,
        roles: pick(a.roles, ROLE), size: a.text && a.text.style ? a.text.style.size || 0 : 0, bold: !!(a.text && a.text.style && a.text.style.bold), frame, tools: null,
        control: c ? {kind: CONTROL[c.type] || '', name: c.name || '', value: c.value || '', placeholder: c.placeholder || '', checked: !!c.checked, required: !!c.required, readonly: !!c.readonly, fill: c.fill || [], options: c.options || null, complete: !!(c.complete || c.datalist)} : null};
      nodes.push(node); let f = frame;
      if (a.frame) { f = a.frame.data ? a.frame.data.url || '' : ''; node.tools = a.frame.data && a.frame.data.tools || null; }
      for (const k of n.kids || []) walk(k, i, f); };
    if (page.root) walk(page.root, -1, (page.main || {}).url || '');
    const from = nodes.length; if (page.popup && page.popup.root) walk(page.popup.root, -1, 'popup');
    return {url: (page.main || {}).url || '', title: (page.main || {}).title || '', tools: (page.main || {}).tools || null, focus: (page.info || {}).focus || 0, view: page.view || null, nodes, popup: page.popup ? {from, opener: page.popup.opener || 0} : null}; };
})();
// what a person can press, type into or choose: the rules of Stagehand's actions.ts (MIT, Browserbase), as one test of a node
globalThis.gbxApcUse = n => {
  const c = n.control, HOLD = ['disabled', 'ariadisabled'], GONE = ['nopointer', 'unreachable'];
  if (HOLD.some(x => n.off.has(x)) || (n.disabled && !(c && c.readonly)) || n.roles.has('hidden')) return null;
  const reach = !GONE.some(x => n.off.has(x)), kind = c && c.kind;
  if (kind === 'select' || kind === 'multiple') return 'select';
  if (kind === 'file') return 'upload';
  if (!reach) return null;
  if (kind && kind !== 'fieldset') return /^(checkbox|radio)$/.test(kind) ? kind : /^(button|submit|reset|popover|image)$/.test(kind) ? 'press' : 'type';
  if (n.reasons.has('edit')) return 'type';
  if (n.type === 'link' && n.href) return 'press';
  return ['click', 'press', 'pointer', 'role', 'popup', 'open', 'closed', 'toggle', 'select'].some(x => n.reasons.has(x)) || (n.reasons.has('control') && kind !== 'fieldset' && !c) ? 'press' : null; };
// Elements that wait for a press though nothing about them shows it (no role, no tabindex, no pointer cursor): Chrome knows their listeners. For the service worker, with chrome.debugger attached.
//   await gbxHeard(tabId) -> {page, asked, marked, ms} or {error};   page: the decoded view, for further questions
//     Afterwards the page holds, in the world of the extension's own scripts, globalThis.gbxHears, a WeakSet of these elements. core/scan.js asks: globalThis.gbxHears && gbxHears.has(el)
// The elements are found again by their place on the screen, all in one go: asking the browser for each by its number takes some milliseconds apiece.
globalThis.gbxHeard = async tabId => { const t = performance.now(); try {
  const {content} = await chrome.debugger.sendCommand({tabId}, 'Page.getAnnotatedPageContent', {includeActionableInformation: true}), page = gbxApc(content);
  const pts = page.nodes.filter(n => n.seen && n.seen.w > 3 && n.seen.h > 3 && !n.control && !n.href && ['click', 'press', 'mouse'].some(x => n.reasons.has(x)) && !n.off.has('unreachable')).map(n => [n.seen.x || 0, n.seen.y || 0, n.seen.w, n.seen.h, (n.box || n.seen).w, (n.box || n.seen).h]).slice(0, 1500);
  const [{result}] = await chrome.scripting.executeScript({target: {tabId}, args: [pts], func: pts => { const k = 1 / devicePixelRatio, S = globalThis.gbxHears = new WeakSet(), near = (a, b) => Math.abs(a - b) < 2.5, inner = e => { try { return chrome.dom.openOrClosedShadowRoot(e); } catch (x) { return e.shadowRoot; } }; let n = 0;
    for (const [x, y, w, h, W, H] of pts) { if (w * h * k * k > innerWidth * innerHeight * .4) continue; const X = (x + w / 2) * k, Y = (y + h / 2) * k; let e = document.elementFromPoint(X, Y); for (let r; e && (r = inner(e));) { const i = r.elementFromPoint(X, Y); if (!i || i === e) break; e = i; }
      for (let d = 0; e && d < 10; d++) { const r = e.getBoundingClientRect(); if (near(r.width, W * k) && near(r.height, H * k)) { if (!S.has(e)) { S.add(e); n++; } break; } e = e.parentElement || e.getRootNode().host || null; } } return n; }});
  return {page, asked: pts.length, marked: result, ms: Math.round(performance.now() - t)}; } catch (e) { return {error: String(e && e.message || e)}; } };
