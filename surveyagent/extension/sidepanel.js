// Side panel: drives the agent in the tab you are looking at.
// The decision code lives in core/*.js and runs inside the page; this file only loops, shows and stores settings.
const CORE = ['core/model.js', 'core/page.js', 'core/features.js', 'core/tm.js', 'core/step.js', 'core/overlay.js'];
const $ = id => document.getElementById(id);
const fixedTab = new URLSearchParams(location.search).get('tab');  // used by the tests
let running = false, stopAsked = false, memory = {}, count = 0;
let history = [], runInfo = null, decide = null;  // the record of this run, and the open approval question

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
  document.querySelectorAll('[id^=p_], #speed, #mode').forEach(e => o[e.id] = e.value);
  o.rules = $('rules').checked; o.asksubmit = $('asksubmit').checked; o.cursor = $('cursor').checked;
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
async function oneStep(tabId, dry, mark) {
  const {frameId, stop} = await frameFor(tabId);
  if (stop) return {done: true, ...stop};
  const [r] = await chrome.scripting.executeScript({target: {tabId, frameIds: [frameId]},
    func: (p, m, o) => gbxStep(p, m, o), args: [persona(), memory, {dry, mark, lean: true}]});
  const out = r?.result || {done: true, reason: 'error', why: 'The page did not answer'};
  out.frameId = frameId;
  return out;
}
// Move the drawn pointer to the control the agent is about to use, in the frame that holds it.
async function point(tabId, peek, ms) {
  if (!peek.at || !$('cursor').checked) return;
  const e = peek.entry, label = e.what === 'click' ? 'click' : e.what === 'type' ? 'type' : e.what === 'open list' ? 'open' : 'set';
  try {
    await chrome.scripting.executeScript({target: {tabId, frameIds: [peek.frameId]},
      func: (x, y, l, m) => globalThis.gbxCursor && gbxCursor(x, y, l, m), args: [peek.at.x, peek.at.y, label, ms]});
    if (ms) await sleep(ms + 80);
  } catch (err) {}
}
// The badge on the page itself, so the person looking at the page sees that the agent is at work.
async function badge(tabId, state, text) {
  try { await chrome.scripting.executeScript({target: {tabId, frameIds: [0]}, func: (s, t) => globalThis.gbxOverlay && gbxOverlay(s, t), args: [state, text]}); } catch (e) {}
}
function describe(e) {
  const shown = e.what === 'click' || e.what === 'open list' ? e.label : e.text;
  return `${esc(e.what)} ${esc(e.kind)} <b>“${esc(shown || e.label)}”</b>` + (e.question ? `<div class="q">${esc(e.question)}</div>` : '') +
    (e.guard ? `<div class="q">Guard: ${esc(e.guard)}</div>` : '') + (e.note ? `<div class="q">Note: ${esc(e.note)}</div>` : '');
}
// Show the proposed action and wait for Approve or Stop.
function ask(e) {
  $('ptext').innerHTML = describe(e) + (e.submit ? '<div class="q">This hands in the answers.</div>' : '');
  $('pending').hidden = false;
  $('pending').scrollIntoView({block: 'nearest'});
  return new Promise(res => { decide = ok => { decide = null; $('pending').hidden = true; res(ok); }; });
}
async function settle(tabId) {  // after a button, give a new page time to load
  await sleep(250);
  for (let i = 0; i < 40; i++) { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') return; await sleep(150); }
}

function show(e, peek) {
  const d = document.createElement('div');
  d.className = 'st' + (peek ? ' peek' : '');
  d.innerHTML = `<span class="n">${peek ? 'next' : count + '.'}</span>` + describe(e) +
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
  if (mode === 'run' || !runInfo) {
    memory = {}; count = 0; history = []; $('log').innerHTML = '';
    runInfo = {url: t.url, title: t.title || '', started: new Date().toISOString(), respondent: persona(), result: ''};
  }
  document.querySelectorAll('.st.peek').forEach(e => e.remove());
  busy(true); stopAsked = false;
  const delay = parseInt($('speed').value, 10), t0 = Date.now();
  const askAll = $('mode').value === 'ask', askSubmit = $('asksubmit').checked;
  const end = (text, cls, state) => { status(text, cls); runInfo.result = text; if (mode !== 'peek') badge(t.id, state, 'Tsetlin agent: ' + text.split('.')[0].toLowerCase()); };
  status(mode === 'peek' ? 'Looking…' : 'Working…', 'running');
  try {
    for (let i = 0; i < 400; i++) {
      if (stopAsked) { end(`Stopped by you after ${count} actions.`, 'idle', 'stopped'); break; }
      // look first: this is how a finished page, a submit button or a needed approval is noticed before anything is done
      const peek = await oneStep(t.id, true, mode !== 'peek' && askAll);
      if (peek.done) {
        const completed = peek.reason === 'completed';
        const label = completed ? 'Finished' : peek.reason === 'verification' ? 'Human verification required' : 'Stopped';
        const stats = mode === 'peek' ? 'Preview only' :
          `${count} ${count === 1 ? 'action' : 'actions'} in ${((Date.now() - t0) / 1000).toFixed(1)} s`;
        end(`${label}. ${peek.why}. ${stats}.`, completed ? 'ok' : 'bad', completed ? 'done' : 'stopped');
        break;
      }
      if (mode === 'peek') { show(peek.entry, true); status('This is what it would do next. Nothing was changed.', 'idle'); break; }
      if (askAll || (askSubmit && peek.entry.submit)) {
        await point(t.id, peek, 220);
        status(peek.entry.submit ? 'Waiting for you: it is about to submit.' : 'Waiting for your approval.', 'running');
        await badge(t.id, 'waiting', 'Tsetlin agent is waiting for approval');
        if (!await ask(peek.entry)) { end(`Stopped by you after ${count} actions.`, 'idle', 'stopped'); break; }
      }
      await badge(t.id, 'working', `Tsetlin agent is working · action ${count + 1}`);
      await point(t.id, peek, delay >= 600 ? 450 : delay > 0 ? 220 : 0);
      const r = await oneStep(t.id, false);
      if (r.done) continue;  // the page changed between looking and acting: look again
      memory[r.key] = (memory[r.key] || 0) + 1; count++;
      history.push({n: count, time: new Date().toISOString(), ...r.entry});
      $('report').disabled = false;
      show(r.entry, false);
      if (r.entry.error) { end('Stopped. The last action failed. See the log for details.', 'bad', 'stopped'); break; }
      status(`Working… ${count} actions`, 'running');
      if (r.entry.kind === 'button' || r.entry.kind === 'link') await settle(t.id);
      if (r.entry.what === 'open list') await sleep(350);  // a script-built list needs a moment to appear
      if (mode === 'step') { status(`Did one action (${count} so far). Press “One step” again or “Answer this page”.`, 'idle'); badge(t.id, 'off'); break; }
      if (i === 399) { end('Stopped at the 400 action limit. Completion is unconfirmed.', 'bad', 'stopped'); break; }
      if (delay) await sleep(delay);
    }
  } catch (e) {
    status('Could not work on this page: ' + (e && e.message ? e.message : e), 'bad');
  }
  if (decide) decide(false);
  busy(false);
}

// The record of the run, as a page a person can read and keep.
function buildReport() {
  const p = runInfo.respondent;
  const rows = history.map(e => `<tr><td>${e.n}</td><td>${esc(e.time.slice(11, 19))}</td><td>${esc(e.question)}</td>` +
    `<td>${esc(e.what)} ${esc(e.kind)}</td><td><b>${esc(e.what === 'click' || e.what === 'open list' ? e.label : e.text)}</b>${e.guard ? '<br>Guard: ' + esc(e.guard) : ''}</td><td><code>${esc(e.rule)}</code></td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tsetlin Survey Agent run report</title><style>
body{font:14px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;color:#1c1c1a}h1{color:#1f5f5b;font-size:20px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:5px 8px;text-align:left;vertical-align:top}th{background:#eef4f3}
code{font:11px ui-monospace,Consolas,monospace;color:#555}dl{display:grid;grid-template-columns:140px 1fr;gap:2px 10px}dt{color:#666}</style></head><body>
<h1>Tsetlin Survey Agent: run report</h1><dl>
<dt>Page</dt><dd>${esc(runInfo.title)}<br>${esc(runInfo.url)}</dd><dt>Started</dt><dd>${esc(runInfo.started)}</dd>
<dt>Result</dt><dd>${esc(runInfo.result || 'not finished')}</dd><dt>Actions</dt><dd>${history.length}</dd>
<dt>Respondent</dt><dd>${esc(JSON.stringify(p))}</dd></dl>
<table><tr><th>#</th><th>Time</th><th>Question</th><th>Action</th><th>Answer</th><th>Rule that chose it</th></tr>${rows}</table></body></html>`;
}
globalThis.gbxReport = () => ({info: runInfo, actions: history, html: runInfo ? buildReport() : ''});  // for the tests
$('report').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buildReport()], {type: 'text/html'}));
  a.download = 'tsetlin-run-' + runInfo.started.replace(/[:T]/g, '-').slice(0, 19) + '.html';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('approve').onclick = () => decide && decide(true);
$('reject').onclick = () => decide && decide(false);

$('run').onclick = () => go('run');
$('step').onclick = () => go('step');
$('peek').onclick = () => go('peek');
$('stop').onclick = () => { stopAsked = true; if (decide) decide(false); };
document.querySelectorAll('[id^=p_], #speed, #mode, #asksubmit, #cursor').forEach(e => e.addEventListener('change', saveSettings));
$('rules').addEventListener('change', () => { document.body.classList.toggle('norules', !$('rules').checked); saveSettings(); });
loadSettings();
tab().then(t => { if (t) $('page').textContent = t.title || t.url; }).catch(() => {});
