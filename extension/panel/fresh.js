// A newer version lies in the folder the extension was loaded from: it starts itself anew with it as soon as nothing is running.
// (A copy from the Chrome Web Store is updated by Chrome; there the two numbers are always the same.)
{ const later = async () => { try {
    const has = chrome.runtime.getManifest().version, now = (await (await fetch(chrome.runtime.getURL('manifest.json'), {cache: 'no-store'})).json()).version; if (!now || now === has) return;
    const step = has + ' to ' + now, tried = (await chrome.storage.local.get('updated')).updated; if (tried === step) return;  // once is enough: if it did not help, the button in chrome://extensions has to be used
    await E.connect(); if (E.tasks.some(t => !t.ended) || (document.getElementById('cmd') || {value: ''}).value.trim()) return;  // work is going on, or an order is being written: later
    await chrome.storage.local.set({updated: step}); const p = document.createElement('p'); p.className = 'fresh'; p.setAttribute('role', 'status'); p.textContent = 'Version ' + now + ' is ready. This panel closes now to start it. Open it again.'; document.body.prepend(p); setTimeout(() => chrome.runtime.reload(), 1600);
  } catch (e) {} };
  later(); setInterval(later, 30000); }
