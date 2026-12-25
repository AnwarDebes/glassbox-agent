// Small practice websites for the tests. What a visitor does is kept per site, so a test can ask for it:
// localStorage['town:<site>'] = a list of lines such as "bought Red lamp".
const TOWN = (() => {
  const site = document.documentElement.dataset.site, key = 'town:' + site, load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const did = line => { const l = load(key, []); l.push(line); localStorage.setItem(key, JSON.stringify(l)); };
  const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); e.append(...kids.flat().filter(x => x !== null && x !== undefined)); return e; };
  const main = (...kids) => { const m = document.querySelector('main'); m.replaceChildren(...kids.flat()); };
  const say = text => { const s = document.querySelector('[role=status]') || document.body.appendChild(el('div', {role: 'status'})); s.textContent = text; };
  const at = () => new URLSearchParams(location.search), go = q => { location.search = '?' + new URLSearchParams(q); };
  const style = el('style'); style.textContent = 'body{font:16px/1.5 system-ui;margin:0;color:#1d2433}header{display:flex;gap:16px;align-items:center;padding:12px 24px;background:#eef1f7}main{padding:16px 24px;max-width:900px}a{color:#1c4fb8}button,input,select,textarea{font:inherit;padding:7px 12px}ul.list{list-style:none;padding:0;display:grid;gap:12px}ul.list>li{border:1px solid #d5dae5;padding:12px 16px}dialog{width:460px;border:1px solid #8a94a8}dialog label,form label{display:block;margin:10px 0}dialog input,dialog textarea,form input,form textarea{display:block;width:92%}[role=status]:not(:empty){position:fixed;bottom:16px;left:24px;background:#143d2b;color:#fff;padding:10px 16px}.price{font-weight:700}'; document.head.append(style);
  return {site, did, load, el, main, say, at, go, save: (k, v) => localStorage.setItem(k, JSON.stringify(v))};
})();
