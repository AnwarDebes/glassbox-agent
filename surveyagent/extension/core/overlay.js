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
