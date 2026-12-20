// Side panel: drives the agent in the tab you are looking at.
// The decision code lives in core/*.js and runs inside the page; this file only loops, shows and stores settings.
const CORE = ['core/model.js', 'core/page.js', 'core/features.js', 'core/tm.js', 'core/step.js'];
const $ = id => document.getElementById(id);
const fixedTab = new URLSearchParams(location.search).get('tab');  // used by the tests
let running = false, stopAsked = false, memory = {}, count = 0;

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function persona() {
  const v = id => $('p_' + id).value.trim();
  const list = id => v(id).split(',').map(s => s.trim()).filter(Boolean);
  return {age: parseInt(v('age'), 10) || 30, gender: v('gender'), country: v('country'), employment: v('employment'),
          education: v('education'), children: v('children') === 'yes', car: v('car') === 'yes',
          household: parseInt(v('household'), 10) || 1, interests: list('interests'), devices: list('devices'),
          disposition: v('disposition'), zip: v('zip') || '0000', city: v('city'), name: v('name'), email: v('email')};
}
function summary() {
  const p = persona();
  $('whoSum').textContent = `· ${p.gender}, ${p.age}, ${({pos: 'positive', neu: 'neutral', neg: 'negative'})[p.disposition]}`;
}
async function saveSettings() {
  const o = {};
  document.querySelectorAll('[id^=p_], #speed').forEach(e => o[e.id] = e.value);
  o.rules = $('rules').checked;
  await chrome.storage.local.set({gbx: o});
  summary();
}
async function loadSettings() {
  const {gbx} = await chrome.storage.local.get('gbx');
  if (gbx) for (const k in gbx) { const e = $(k); if (!e) continue; if (e.type === 'checkbox') e.checked = gbx[k]; else e.value = gbx[k]; }
  document.body.classList.toggle('norules', !$('rules').checked);
  summary();
}

async function tab() {
  if (fixedTab) return chrome.tabs.get(parseInt(fixedTab, 10));
  const [t] = await chrome.tabs.query({active: true, lastFocusedWindow: true});
  return t;
}
function status(text, cls) { const s = $('status'); s.textContent = text; s.className = 'status ' + (cls || 'idle'); }

// Check for a human verification request in every readable frame before acting.
// Otherwise use the frame with the most answer fields, as before.
async function frameFor(tabId) {
  const run = (target, what) => chrome.scripting.executeScript({target, ...what});
  let res;
  try { res = await run({tabId, allFrames: true}, {func: () => typeof globalThis.gbxStep === 'function'}); }
  catch (e) { res = await run({tabId}, {func: () => typeof globalThis.gbxStep === 'function'}); }
  const need = res.filter(r => !r.result).map(r => r.frameId);
  for (const frameId of need) { try { await run({tabId, frameIds: [frameId]}, {files: CORE}); } catch (e) {} }
  let best = null;
  for (const r of res) {
    try {
      const [c] = await run({tabId, frameIds: [r.frameId]}, {func: () => gbxFrameState()});
      if (!c?.result) continue;
      const {count: n, stop} = c.result;
      if (stop?.reason === 'verification') return {stop};
      if (!best || n > best.n || (n === best.n && r.frameId === 0)) best = {frameId: r.frameId, n};
    } catch (e) {}
  }
  return best || {stop: {reason: 'error', why: 'The extension could not read any frame'}};
}
async function oneStep(tabId, dry) {
  const {frameId, stop} = await frameFor(tabId);
  if (stop) return {done: true, ...stop};
  const [r] = await chrome.scripting.executeScript({target: {tabId, frameIds: [frameId]},
    func: (p, m, o) => gbxStep(p, m, o), args: [persona(), memory, {dry}]});
  const out = r?.result || {done: true, reason: 'error', why: 'The page did not answer'};
  delete out.feats; delete out.obs;
  return out;
}
async function settle(tabId) {  // after a button, give a new page time to load
  await sleep(250);
  for (let i = 0; i < 40; i++) { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') return; await sleep(150); }
}

function show(e, peek) {
  const d = document.createElement('div');
  d.className = 'st' + (peek ? ' peek' : '');
  const shown = e.what === 'click' ? e.label : e.text;
  d.innerHTML = `<span class="n">${peek ? 'next' : count + '.'}</span>${esc(e.what)} ${esc(e.kind)} <b>“${esc(shown || e.label)}”</b>` +
    (e.question ? `<div class="q">${esc(e.question)}</div>` : '') +
    (e.rule ? `<code>${esc(e.rule)}</code>` : '') + (e.error ? `<div class="err">${esc(e.error)}</div>` : '');
  $('log').appendChild(d);
  d.scrollIntoView({block: 'nearest'});
}
function busy(on) {
  running = on;
  $('run').disabled = $('step').disabled = $('peek').disabled = on;
  $('stop').disabled = !on;
}

async function go(mode) {  // mode: 'run' | 'step' | 'peek'
  let t;
  try { t = await tab(); } catch (e) {}
  if (!t || !/^(https?|file):/.test(t.url || '')) { status('Open a normal web page with a survey first. Chrome’s own pages cannot be answered.', 'bad'); return; }
  $('page').textContent = t.title || t.url;
  if (mode === 'run') { memory = {}; count = 0; $('log').innerHTML = ''; }
  document.querySelectorAll('.st.peek').forEach(e => e.remove());
  busy(true); stopAsked = false;
  const delay = parseInt($('speed').value, 10), t0 = Date.now();
  status(mode === 'peek' ? 'Looking…' : 'Working…', 'running');
  try {
    for (let i = 0; i < 400; i++) {
      if (stopAsked) { status(`Stopped by you after ${count} actions.`, 'idle'); break; }
      const r = await oneStep(t.id, mode === 'peek');
      if (r.done) {
        const completed = r.reason === 'completed';
        const label = completed ? 'Finished' : r.reason === 'verification' ? 'Human verification required' : 'Stopped';
        const stats = mode === 'peek' ? 'Preview only' :
          `${count} ${count === 1 ? 'action' : 'actions'} in ${((Date.now() - t0) / 1000).toFixed(1)} s`;
        status(`${label}. ${r.why}. ${stats}.`, completed ? 'ok' : 'bad');
        break;
      }
      if (mode === 'peek') { show(r.entry, true); status('This is what it would do next. Nothing was changed.', 'idle'); break; }
      memory[r.key] = (memory[r.key] || 0) + 1; count++;
      show(r.entry, false);
      if (r.entry.error) { status('Stopped. The last action failed. See the log for details.', 'bad'); break; }
      status(`Working… ${count} actions`, 'running');
      if (r.entry.kind === 'button' || r.entry.kind === 'link') await settle(t.id);
      if (mode === 'step') { status(`Did one action (${count} so far). Press “One step” again or “Answer this page”.`, 'idle'); break; }
      if (i === 399) { status('Stopped at the 400 action limit. Completion is unconfirmed.', 'bad'); break; }
      if (delay) await sleep(delay);
    }
  } catch (e) {
    status('Could not work on this page: ' + (e && e.message ? e.message : e), 'bad');
  }
  busy(false);
}

$('run').onclick = () => go('run');
$('step').onclick = () => go('step');
$('peek').onclick = () => go('peek');
$('stop').onclick = () => { stopAsked = true; };
document.querySelectorAll('[id^=p_], #speed').forEach(e => e.addEventListener('change', saveSettings));
$('rules').addEventListener('change', () => { document.body.classList.toggle('norules', !$('rules').checked); saveSettings(); });
loadSettings();
tab().then(t => { if (t) $('page').textContent = t.title || t.url; }).catch(() => {});
