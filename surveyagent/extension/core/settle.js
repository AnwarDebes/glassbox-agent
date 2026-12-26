// When has a page come to rest after an action? For the service worker; chrome.debugger must be attached to the tab.
//   await gbxWatch(tabId)                          before the action: count its requests, and what changes on the page
//   await gbxRest(tabId, {cap, quiet, since})      after it. -> {why: 'quiet' | 'cap' | 'closed', ms, pending, changed, moved, ready}
//     cap 800 ms (3000 while a new page loads), quiet 80 ms; since: performance.now() of the moment before the action
//     changed: something real changed on the page since gbxWatch or the last gbxRest;   moved: it is another document now
//     mine: how many requests that began after `since` still wait for their answer, however long it takes
//   await gbxStir(tabId, ms)                       wait until something on the page changes, at most ms
//   gbxUnwatch(tabId), gbxWatched(tabId), await gbxIdle(tabId)
// The rule is the one of browser-use 1.0 (browser_use/ax.py, settle() and PROBE_JS; MIT, Copyright 2024 Gregor Zunic): rest is when the document is read in, nothing real has
// changed for 80 ms and no request younger than 1.5 s is open (an older one is a long poll). What an endless animation writes does not count.
(() => {
  const T = new Map(), IGNORE = new Set(['WebSocket', 'EventSource', 'Media', 'Ping', 'Manifest', 'CSPViolationReport', 'Preflight', 'SignedExchange']), now = () => performance.now(), sleep = ms => new Promise(r => setTimeout(r, ms));
  const send = (id, m, p = {}) => chrome.debugger.sendCommand({tabId: id}, m, p);
  chrome.debugger.onEvent.addListener((src, m, p) => { const t = T.get(src.tabId); if (!t || !m.startsWith('Network.')) return;
    if (m === 'Network.requestWillBeSent') { if (IGNORE.has(p.type) || /^(?:data|blob|chrome)/.test(p.request.url)) return; t.open.set(p.requestId, now()); t.last = now(); }
    else if ((m === 'Network.loadingFinished' || m === 'Network.loadingFailed') && t.open.delete(p.requestId)) t.last = now(); });
  // runs in the page (isolated world): how long ago did something real change, and how often so far
  const probe = () => { const w = window;
    const watch = (win, counted) => { const doc = win.document; if (doc.__gbxWatched) return; doc.__gbxWatched = true; if (counted) { w.__gbxLast = performance.now(); w.__gbxN++; } const styled = new WeakMap();
      new MutationObserver(l => { const t = performance.now(); let real = false; for (const r of l) {
        if (r.attributeName && r.oldValue === r.target.getAttributeNS(r.attributeNamespace, r.attributeName)) continue;  // written again with the same value
        if (r.attributeName !== 'style') real = true; else { if (t - (styled.get(r.target) ?? -1e9) > 200) real = true; styled.set(r.target, t); } }  // the first change of a style counts, a loop does not
        if (real) { w.__gbxLast = t; w.__gbxN++; } }).observe(doc, {subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true});
      for (const k of ['input', 'change']) win.addEventListener(k, () => w.__gbxN++, true); };
    const first = !w.__gbxDoc; if (first) { w.__gbxLast = performance.now(); w.__gbxN = 0; w.__gbxDoc = Math.random() + 1; watch(w, false); }
    const frames = win => { for (let i = 0; i < win.frames.length; i++) { let f; try { f = win.frames[i]; if (!f.document) continue; } catch (e) { continue; } watch(f, !first); frames(f); } }; frames(w);
    return {idle: performance.now() - w.__gbxLast, ready: document.readyState, n: w.__gbxN, doc: w.__gbxDoc, url: location.href}; };
  const look = async id => { const [r] = await chrome.scripting.executeScript({target: {tabId: id}, func: probe, injectImmediately: true}); return r && r.result; };
  const pending = t => { const n = now(); let k = 0; for (const at of t.open.values()) if (n - at < 1500) k++; return k; }, mine = (t, since) => { let k = 0; if (since) for (const at of t.open.values()) if (at >= since) k++; return k; };
  globalThis.gbxWatched = id => T.has(id);
  // how long the page has stood still: {idle, ready, pending}
  globalThis.gbxIdle = async id => { const t = T.get(id), p = t && await look(id).catch(() => null); return p ? {idle: p.idle, ready: p.ready, pending: pending(t)} : null; };
  globalThis.gbxStir = async (id, ms) => { const t = T.get(id); if (!t) return sleep(Math.min(ms, 160)); for (const start = now(); now() - start < ms;) { const p = await look(id).catch(() => null); if (!p || p.n !== t.n || p.doc !== t.doc) { if (p) { t.n = p.n; t.doc = p.doc; } return true; } await sleep(40); } return false; };
  globalThis.gbxWatch = async id => { let t = T.get(id); if (!t) { T.set(id, t = {open: new Map(), last: 0, n: 0, doc: 0}); await send(id, 'Network.enable', {maxTotalBufferSize: 0, maxResourceBufferSize: 0}); } const p = await look(id).catch(() => null); if (p) { t.n = p.n; t.doc = p.doc; } return p; };
  globalThis.gbxUnwatch = id => { T.delete(id); return send(id, 'Network.disable').catch(() => {}); };
  globalThis.gbxRest = async (id, {cap = 800, quiet = 80, since = 0} = {}) => { const t = T.get(id) || {open: new Map(), last: 0, n: 0, doc: 0}, start = now(), end = (why, p) => { const r = {why, ms: Math.round(now() - start), pending: pending(t), mine: mine(t, since), changed: !!p && (p.n !== t.n || p.doc !== t.doc), moved: !!p && p.doc !== t.doc, ready: p ? p.ready : ''}; if (p) { t.n = p.n; t.doc = p.doc; } return r; };
    const busy = () => pending(t) > 0 || now() - t.last < quiet; let limit = cap, p = null;
    while (now() - start < limit) {
      try { p = await look(id); if (p.ready === 'loading') limit = Math.max(cap, 3000); p.idle = Math.min(p.idle, now() - (since || start)); if (p.ready !== 'loading' && p.idle >= quiet && !busy()) return end('quiet', p); }
      catch (e) { p = null; if (/No tab|closed/i.test(String(e && e.message))) return end('closed', null); limit = Math.max(cap, 3000); }  // on its way to another page
      await sleep(p && p.ready !== 'loading' ? Math.max(20, quiet - p.idle) : 40); while (p && p.idle >= quiet && busy() && now() - start < limit) await sleep(20); }
    return end('cap', p); };
})();
