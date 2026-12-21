// The panel's line to the agent in the background (service.js). E holds a copy of what the agent has, kept up to date by
// messages; anything that changes something is asked for by name with E.call(name, ...), and answered with a promise.
const E = globalThis.E = {
  tasks: [], facts: [], rules: '', autos: [], plans: [], inbox: [], troubles: [], set: {grid: {}}, listeners: new Set(), online: false, _n: 0, _wait: new Map(), _ready: null,
  CATS: {navigate: 'Open pages and search', interact: 'Click, type and choose on pages', tabs: 'Open and switch tabs', close: 'Close tabs', submit: 'Submit forms, send, buy or delete', credentials: 'Use saved logins and type into password fields', browser: 'Bookmarks, downloads and zoom'},
  call(name, ...args) {
    return E.connect().then(() => new Promise((ok, no) => { const n = ++E._n; E._wait.set(n, {ok, no}); try { E._port.postMessage({n, do: name, args}); } catch (e) { E._wait.delete(n); no(e); } }));
  },
  connect() {
    if (E._ready) return E._ready;
    return (E._ready = new Promise(res => {
      const port = E._port = chrome.runtime.connect({name: 'panel'});
      port.onMessage.addListener(m => {
        if (m.re) { const w = E._wait.get(m.re); E._wait.delete(m.re); if (w) m.error ? w.no(new Error(m.error)) : w.ok(m.value); return; }
        for (const k in m) if (!['t', 'tasks', 'order'].includes(k)) E[k] = m[k];
        const have = new Map(E.tasks.map(t => [t.id, t])); m.tasks.forEach(t => have.set(t.id, t)); E.tasks = m.order.map(id => have.get(id)).filter(Boolean);
        E.online = true; res(); E.listeners.forEach(f => { try { f(m); } catch (e) { console.error(e); } });
      });
      // the worker was restarted or updated: connect again, so that the panel never shows something old
      port.onDisconnect.addListener(() => { void chrome.runtime.lastError; E.online = false; E._ready = null; E._wait.forEach(w => w.no(new Error('The agent was restarted'))); E._wait.clear(); if (chrome.runtime.id) setTimeout(() => E.connect(), 300); });
      E.ping();
    }));
  },
  ping() { try { E._port.postMessage({ping: 1, shown: document.visibilityState === 'visible'}); } catch (e) {} },
};
document.addEventListener('visibilitychange', () => E.ping());
setInterval(() => E.ping(), 20000);
