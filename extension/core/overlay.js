// A badge at the top of the page that says the agent is at work, so anyone looking at the page can see it.
// It sits outside <body> in a shadow root: the page reader never sees it and it cannot be clicked.
globalThis.gbxOverlay = (state, text) => {
  const root = document.documentElement;
  let host = root.querySelector(':scope > div[data-gbx-overlay]');
  clearTimeout(globalThis.__gbxOverlayTimer);
  if (state === 'off') { if (host) host.remove(); return; }
  if (!host) {
    host = document.createElement('div');
    host.setAttribute('data-gbx-overlay', '');
    host.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none';
    host.attachShadow({mode: 'open'});
    root.appendChild(host);
  }
  const color = {working: '#1f5f5b', waiting: '#b26a00', done: '#1a7f4b', stopped: '#b3261e'}[state] || '#1f5f5b';
  host.setAttribute('data-gbx-overlay', state);
  host.shadowRoot.innerHTML =
    '<div style="font:600 13px system-ui,sans-serif;color:#fff;background:' + color + ';padding:7px 14px;border-radius:18px;' +
    'box-shadow:0 2px 10px #0005;display:flex;gap:8px;align-items:center;white-space:nowrap">' +
    '<span style="width:8px;height:8px;border-radius:50%;background:#fff;opacity:.9"></span><span></span></div>';
  host.shadowRoot.querySelector('span:last-child').textContent = text;
  if (state === 'done' || state === 'stopped') globalThis.__gbxOverlayTimer = setTimeout(() => host.remove(), 8000);
};

// A pointer drawn on the page that glides to whatever the agent is about to act on, with a short label, so a
// person watching can follow it. It is a picture only: it sends no mouse events and the page cannot detect a
// hover or a click from it. Like the badge, it lives outside <body> in a shadow root.
globalThis.gbxCursor = (x, y, label, ms) => {
  const root = document.documentElement;
  let host = root.querySelector(':scope > div[data-gbx-cursor]');
  if (x === null) { if (host) host.remove(); return; }
  if (!host) {
    host = document.createElement('div');
    host.setAttribute('data-gbx-cursor', '');
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(' +
      Math.round(innerWidth / 2) + 'px,' + Math.round(innerHeight / 2) + 'px)';
    host.attachShadow({mode: 'open'}).innerHTML =
      '<svg width="26" height="26" viewBox="0 0 24 24" style="filter:drop-shadow(0 1px 3px #0008);display:block">' +
      '<path d="M3 2l7.5 18 2.4-7.1L20 10.5z" fill="#e5484d" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>' +
      '<div style="position:absolute;left:22px;top:20px;font:600 12px system-ui,sans-serif;color:#fff;background:#1f5f5b;' +
      'padding:3px 8px;border-radius:10px;white-space:nowrap;box-shadow:0 1px 6px #0005"></div>';
    root.appendChild(host);
    host.getBoundingClientRect();  // settle the start position so the first move is animated too
  }
  host.style.transition = 'transform ' + (ms || 0) + 'ms cubic-bezier(.3,.7,.3,1)';
  host.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  host.setAttribute('data-gbx-cursor', Math.round(x) + ',' + Math.round(y));
  host.shadowRoot.querySelector('div').textContent = label || '';
};
