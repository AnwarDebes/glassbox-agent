// Side panel: drives the agent in the tab you are looking at.
// The decision code lives in core/*.js and runs inside the page; this file only loops, shows and stores settings.
const CORE = ['core/model.js', 'core/page.js', 'core/features.js', 'core/tm.js', 'core/step.js', 'core/overlay.js'];
const $ = id => document.getElementById(id);
const fixedTab = new URLSearchParams(location.search).get('tab');  // used by the tests
let running = false, stopAsked = false, memory = {}, count = 0, runTab = null;
let history = [], runInfo = null, decide = null;  // the record of this run, and the open approval question
let journal = [], runNo = 0;                      // everything shown in the log, kept across runs and restarts
let rules = [], ruleOff = {}, ruleHits = {};      // the person's instructions, split into rules

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clock = iso => String(iso || '').slice(11, 19);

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
  document.querySelectorAll('[id^=p_], #speed, #mode, #instructions').forEach(e => o[e.id] = e.value);
  o.rules = $('rules').checked; o.asksubmit = $('asksubmit').checked; o.cursor = $('cursor').checked;
  o.ruleOff = ruleOff;
  await chrome.storage.local.set({gbx: o});
  summary();
}
async function loadSettings() {
  const {gbx, gbxLog} = await chrome.storage.local.get(['gbx', 'gbxLog']);
  if (gbx) for (const k in gbx) { const e = $(k); if (!e) continue; if (e.type === 'checkbox') e.checked = gbx[k]; else e.value = gbx[k]; }
  ruleOff = (gbx && gbx.ruleOff) || {};
  document.body.classList.toggle('norules', !$('rules').checked);
  summary();
  compile();
  if (Array.isArray(gbxLog) && !fixedTab) { journal = gbxLog; runNo = journal.reduce((m, j) => Math.max(m, j.run || 0), 0); journal.forEach(draw); }
}

// ---- instructions: the text is split into rules; each can be switched off; the page gets the ones that are on
function compile() {
  rules = gbxParseRules($('instructions').value);
  rules.forEach(r => { if (r.type !== 'unknown' && ruleOff[r.src]) r.on = false; });
  const list = $('rulelist'); list.innerHTML = '';
  for (const r of rules) {
    const li = document.createElement('li');
    li.className = 'rule ' + r.type + (r.on ? '' : ' off');
    li.dataset.id = r.id;
    li.innerHTML = `<label class="check"><input type="checkbox" ${r.on ? 'checked' : ''} ${r.type === 'unknown' ? 'disabled' : ''}>` +
      `<span class="chip">${esc(r.type === 'unknown' ? 'not understood' : r.type)}</span><span class="src">${esc(r.src)}</span></label>` +
      `<code>${esc(r.text)}</code><span class="hits"></span>`;
    li.querySelector('input').onchange = e => { r.on = e.target.checked; ruleOff[r.src] = !r.on; li.classList.toggle('off', !r.on); saveSettings(); ruleSummary(); };
    list.appendChild(li);
  }
  ruleSummary(); showHits();
}
function ruleSummary() {
  const on = rules.filter(r => r.on).length, bad = rules.filter(r => r.type === 'unknown').length;
  $('instSum').textContent = rules.length ? `· ${on} ${on === 1 ? 'rule' : 'rules'} on` + (bad ? `, ${bad} not understood` : '') : '· none';
  $('insthelp').hidden = !bad;
}
function showHits() {
  document.querySelectorAll('#rulelist li').forEach(li => { const n = ruleHits[li.dataset.id] || 0;
    li.querySelector('.hits').textContent = n ? `used ${n}×` : ''; });
}
const pageRules = () => rules.filter(r => r.on && ['answer', 'prefer', 'avoid', 'skip', 'click', 'stop'].includes(r.type));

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
  return best || {stop: {reason: 'error', why: 'The extension could not read any frame', unread: true}};
}
async function oneStep(tabId, dry, mark, quiet) {
  const {frameId, stop} = await frameFor(tabId);
  if (stop) return {done: true, ...stop};
  const [r] = await chrome.scripting.executeScript({target: {tabId, frameIds: [frameId]},
    func: (p, m, o) => gbxStep(p, m, o), args: [persona(), memory, {dry, mark, lean: true, quiet: !!quiet, rules: pageRules()}]});
  const out = r?.result || {done: true, reason: 'error', why: 'The page did not answer', unread: true};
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
  if (e.what === 'command') return `<b>${esc(e.label)}</b>`;
  const shown = e.what === 'click' || e.what === 'open list' ? e.label : e.text;
  return `${esc(e.what)} ${esc(e.kind)} <b>“${esc(shown || e.label)}”</b>` + (e.question ? `<div class="q">${esc(e.question)}</div>` : '') +
    (e.guard ? `<div class="q">Guard: ${esc(e.guard)}</div>` : '') + (e.note ? `<div class="q">Note: ${esc(e.note)}</div>` : '');
}
// Show the proposed action and wait for Approve or Stop. The question is tied to the page it was asked on:
// while it is open the page is looked at again, and when the proposed action is no longer the next one
// (the page moved on, reloaded or went elsewhere) the question is withdrawn instead of left standing.
async function ask(peek, tabId) {
  const e = peek.entry;
  $('ptext').innerHTML = describe(e) + (e.submit ? '<div class="q">This hands in the answers.</div>' : '');
  $('pending').hidden = false;
  $('pending').scrollIntoView({block: 'nearest'});
  const answer = new Promise(res => { decide = v => { decide = null; $('pending').hidden = true; res(v); }; });
  let busyLook = false;
  const watch = setInterval(async () => {
    if (!decide || busyLook) return;
    busyLook = true;
    try {
      const t = await chrome.tabs.get(tabId);
      if (!/^(https?|file):/.test(t.url || '')) { if (decide) decide('gone'); return; }
      if (t.status !== 'complete') return;
      const now = await oneStep(tabId, true, false, true);
      if (decide && (now.done || now.key !== peek.key)) decide('stale');
    } catch (err) { if (decide) decide('gone'); }
    finally { busyLook = false; }
  }, 800);
  const v = await answer;
  clearInterval(watch);
  return v;
}
async function settle(tabId) {  // after a button, give a new page time to load
  await sleep(250);
  for (let i = 0; i < 40; i++) { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') return; await sleep(150); }
}

// ---- the log: runs, actions, notes and stop reasons, in the order they happened
function draw(j) {
  const d = document.createElement('div');
  if (j.t === 'run') { d.className = 'st runhead'; d.innerHTML = `<b>Run ${j.run}</b> · ${esc(clock(j.time))} · ${esc(j.how)}<div class="q">${esc(j.title || j.url)}</div>`; }
  else if (j.t === 'note') { d.className = 'st note'; d.innerHTML = `<span class="n">${esc(clock(j.time))}</span>${esc(j.text)}`; }
  else if (j.t === 'end') { d.className = 'st end ' + (j.cls || ''); d.innerHTML = `<span class="n">${esc(clock(j.time))}</span>${esc(j.text)}`; }
  else { d.className = 'st' + (j.ruleId ? ' byrule' : '');
    d.innerHTML = `<span class="n">${j.n}.</span>` + describe(j) + (j.rule ? `<code>${esc(j.rule)}</code>` : '') + (j.error ? `<div class="err">${esc(j.error)}</div>` : ''); }
  $('log').appendChild(d);
  d.scrollIntoView({block: 'nearest'});
}
function record(j) {
  j.time = j.time || new Date().toISOString(); j.run = runNo;
  journal.push(j); draw(j);
  $('report').disabled = $('clearlog').disabled = false;
  if (!fixedTab) chrome.storage.local.set({gbxLog: journal.slice(-400)}).catch(() => {});
}
const note = text => record({t: 'note', text});
function showPeek(e) {
  const d = document.createElement('div');
  d.className = 'st peek';
  d.innerHTML = '<span class="n">next</span>' + describe(e) + (e.rule ? `<code>${esc(e.rule)}</code>` : '');
  $('log').appendChild(d);
  d.scrollIntoView({block: 'nearest'});
}
function busy(on) {
  running = on;
  $('run').disabled = $('step').disabled = $('peek').disabled = on;
  $('stop').disabled = !on;
}

// What the instructions say to do once, before the page is answered: open an address, go back, reload, scroll, wait.
async function commands(t) {
  for (const r of rules.filter(r => r.on && ['nav', 'back', 'reload', 'scroll', 'wait'].includes(r.type))) {
    if (stopAsked) return;
    status('Doing: ' + r.src, 'running');
    if (r.type === 'nav') { await chrome.tabs.update(t.id, {url: r.url}); await settle(t.id); }
    else if (r.type === 'back') { try { await chrome.tabs.goBack(t.id); } catch (e) {} await settle(t.id); }
    else if (r.type === 'reload') { await chrome.tabs.reload(t.id); await settle(t.id); }
    else if (r.type === 'wait') await sleep(r.ms);
    else await chrome.scripting.executeScript({target: {tabId: t.id}, func: d => window.scrollTo({behavior: 'smooth',
      top: d === 'top' ? 0 : d === 'bottom' ? document.documentElement.scrollHeight : window.scrollY + (d === 'up' ? -1 : 1) * window.innerHeight * 0.8}), args: [r.dir]});
    ruleHits[r.id] = (ruleHits[r.id] || 0) + 1; showHits();
    count++;
    const e = {what: 'command', kind: r.type, label: r.src, question: '', text: '', rule: 'YOUR RULE: ' + r.text, ruleId: r.id};
    history.push({n: count, time: new Date().toISOString(), ...e});
    record({t: 'act', n: count, ...e});
  }
}

async function go(mode) {  // mode: 'run' | 'step' | 'peek'
  let t;
  try { t = await tab(); } catch (e) {}
  if (!t || !/^(https?|file):/.test(t.url || '')) { status('Open a normal web page with a survey first. Chrome’s own pages cannot be answered.', 'bad'); return; }
  $('page').textContent = t.title || t.url;
  compile();
  document.querySelectorAll('.st.peek').forEach(e => e.remove());
  busy(true); stopAsked = false; runTab = t.id;
  const fresh = mode === 'run' || !runInfo;
  if (fresh) {  // a new run starts its own count and memory; what earlier runs did stays in the log
    memory = {}; count = 0; history = []; ruleHits = {}; showHits();
    runInfo = {url: t.url, title: t.title || '', started: new Date().toISOString(), respondent: persona(), result: '',
               instructions: rules.filter(r => r.on).map(r => r.text)};
    if (mode !== 'peek') { runNo++; record({t: 'run', how: mode === 'step' ? 'one step at a time' : $('mode').value === 'ask' ? 'asks before each action' : 'automatic',
      url: t.url, title: t.title || ''}); }
  }
  const delay = parseInt($('speed').value, 10), t0 = Date.now();
  const askAll = $('mode').value === 'ask', askSubmit = $('asksubmit').checked;
  const end = (text, cls, state) => { status(text, cls); runInfo.result = text;
    if (mode !== 'peek') { record({t: 'end', text, cls}); badge(t.id, state, 'Tsetlin agent: ' + text.split('.')[0].toLowerCase()); } };
  status(mode === 'peek' ? 'Looking…' : 'Working…', 'running');
  let lastUrl = t.url, waits = 0;
  try {
    if (mode === 'run') await commands(t);
    for (let i = 0; i < 400; i++) {
      if (stopAsked) { end(`Stopped by you after ${count} actions.`, 'idle', 'stopped'); break; }
      // the page the run is on now: a move to another address is written down, and the header follows it
      let now;
      try { now = await chrome.tabs.get(t.id); } catch (e) { end(`Stopped. The tab was closed after ${count} actions.`, 'bad', 'stopped'); break; }
      $('page').textContent = now.title || now.url;
      if (now.url !== lastUrl) { lastUrl = now.url; if (mode !== 'peek') note('Page changed: ' + (now.title ? now.title + ' · ' : '') + now.url); }
      if (!/^(https?|file):/.test(now.url || '')) { end(`Stopped. The tab left the survey for a page the agent cannot read. ${count} actions done.`, 'bad', 'stopped'); break; }
      // look first: this is how a finished page, a submit button or a needed approval is noticed before anything is done
      const peek = await oneStep(t.id, true, mode !== 'peek' && askAll);
      if (peek.done) {
        // a page that is still loading shows nothing yet: wait and look again before calling it the end
        if ((peek.reason === 'unconfirmed' || peek.unread || now.status !== 'complete') && waits < 8 && peek.reason !== 'rule') {
          waits++; status('Waiting for the page to load…', 'running'); await sleep(600); continue; }
        if (peek.ruleId) { ruleHits[peek.ruleId] = (ruleHits[peek.ruleId] || 0) + 1; showHits(); }
        const completed = peek.reason === 'completed';
        const label = completed ? 'Finished' : peek.reason === 'verification' ? 'Human verification required' : 'Stopped';
        const stats = mode === 'peek' ? 'Preview only' :
          `${count} ${count === 1 ? 'action' : 'actions'} in ${((Date.now() - t0) / 1000).toFixed(1)} s`;
        end(`${label}. ${peek.why}. ${stats}.`, completed ? 'ok' : 'bad', completed ? 'done' : 'stopped');
        break;
      }
      if (mode === 'peek') { showPeek(peek.entry); status('This is what it would do next. Nothing was changed.', 'idle'); break; }
      if (askAll || (askSubmit && peek.entry.submit)) {
        await point(t.id, peek, 220);
        status(peek.entry.submit ? 'Waiting for you: it is about to submit.' : 'Waiting for your approval.', 'running');
        await badge(t.id, 'waiting', 'Tsetlin agent is waiting for approval');
        const said = await ask(peek, t.id);
        if (said === 'stale') { note('The page changed while the agent waited for approval, so that question was withdrawn.'); status('Working…', 'running'); continue; }
        if (said === 'gone') { end(`Stopped. The tab left the survey while the agent waited for approval. ${count} actions done.`, 'bad', 'stopped'); break; }
        if (said !== true) { end(`Stopped by you after ${count} actions.`, 'idle', 'stopped'); break; }
      }
      await badge(t.id, 'working', `Tsetlin agent is working · action ${count + 1}`);
      await point(t.id, peek, delay >= 600 ? 450 : delay > 0 ? 220 : 0);
      const r = await oneStep(t.id, false);
      if (r.done) continue;  // the page changed between looking and acting: look again
      // what was done must be what was shown and approved; anything else is said in the log
      if (r.key !== peek.key && (askAll || (askSubmit && peek.entry.submit))) r.entry.note = (r.entry.note ? r.entry.note + ' ' : '') + 'The page changed after approval; this is what was done.';
      memory[r.key] = (memory[r.key] || 0) + 1; count++; waits = 0;
      if (r.entry.ruleId) { ruleHits[r.entry.ruleId] = (ruleHits[r.entry.ruleId] || 0) + 1; showHits(); }
      history.push({n: count, time: new Date().toISOString(), ...r.entry});
      record({t: 'act', n: count, ...r.entry});
      if (r.entry.error) { end('Stopped. The last action failed. See the log for details.', 'bad', 'stopped'); break; }
      status(`Working… ${count} actions`, 'running');
      if (r.entry.kind === 'button' || r.entry.kind === 'link') await settle(t.id);
      if (r.entry.what === 'open list') await sleep(350);  // a script-built list needs a moment to appear
      if (mode === 'step') { status(`Did one action (${count} so far). Press “One step” again or “Answer this page”.`, 'idle'); badge(t.id, 'off'); break; }
      if (i === 399) { end('Stopped at the 400 action limit. Completion is unconfirmed.', 'bad', 'stopped'); break; }
      if (delay) await sleep(delay);
    }
  } catch (e) {
    const text = 'Could not work on this page: ' + (e && e.message ? e.message : e);
    status(text, 'bad'); runInfo.result = text;
    if (mode !== 'peek') record({t: 'end', text, cls: 'bad'});
  }
  if (decide) decide(false);
  busy(false); runTab = null;
}

// The record of every run in the log, as a page a person can read and keep.
function buildReport() {
  const p = runInfo ? runInfo.respondent : persona();
  const rows = journal.map(e =>
    e.t === 'run' ? `<tr class="run"><td colspan="6"><b>Run ${e.run}</b> · ${esc(e.time)} · ${esc(e.how)}<br>${esc(e.title)} ${esc(e.url)}</td></tr>` :
    e.t === 'note' ? `<tr class="note"><td></td><td>${esc(clock(e.time))}</td><td colspan="4">${esc(e.text)}</td></tr>` :
    e.t === 'end' ? `<tr class="end"><td></td><td>${esc(clock(e.time))}</td><td colspan="4"><b>${esc(e.text)}</b></td></tr>` :
    `<tr><td>${e.n}</td><td>${esc(clock(e.time))}</td><td>${esc(e.question)}</td>` +
    `<td>${esc(e.what)} ${esc(e.kind)}</td><td><b>${esc(e.what === 'click' || e.what === 'open list' || e.what === 'command' ? e.label : e.text)}</b>${e.guard ? '<br>Guard: ' + esc(e.guard) : ''}${e.note ? '<br>Note: ' + esc(e.note) : ''}</td><td><code>${esc(e.rule)}</code></td></tr>`).join('');
  const acts = journal.filter(e => e.t === 'act').length;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tsetlin Survey Agent run report</title><style>
body{font:14px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;color:#1c1c1a}h1{color:#1f5f5b;font-size:20px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:5px 8px;text-align:left;vertical-align:top}th,tr.run td{background:#eef4f3}
tr.note td{color:#666}tr.end td{background:#faf6ea}
code{font:11px ui-monospace,Consolas,monospace;color:#555}dl{display:grid;grid-template-columns:140px 1fr;gap:2px 10px}dt{color:#666}</style></head><body>
<h1>Tsetlin Survey Agent: run report</h1><dl>
<dt>Last page</dt><dd>${esc(runInfo ? runInfo.title : '')}<br>${esc(runInfo ? runInfo.url : '')}</dd><dt>Last run started</dt><dd>${esc(runInfo ? runInfo.started : '')}</dd>
<dt>Last result</dt><dd>${esc((runInfo && runInfo.result) || 'not finished')}</dd><dt>Actions</dt><dd>${acts}</dd>
<dt>Respondent</dt><dd>${esc(JSON.stringify(p))}</dd>
<dt>Your rules</dt><dd>${rules.filter(r => r.on).map(r => esc(r.text)).join('<br>') || 'none'}</dd></dl>
<table><tr><th>#</th><th>Time</th><th>Question</th><th>Action</th><th>Answer</th><th>Rule that chose it</th></tr>${rows}</table></body></html>`;
}
globalThis.gbxReport = () => ({info: runInfo, actions: history, journal, html: journal.length ? buildReport() : ''});  // for the tests
$('report').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buildReport()], {type: 'text/html'}));
  a.download = 'tsetlin-run-' + new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19) + '.html';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('clearlog').onclick = () => {
  if (running) return;
  journal = []; $('log').innerHTML = ''; $('report').disabled = $('clearlog').disabled = true;
  chrome.storage.local.remove('gbxLog').catch(() => {});
};
$('approve').onclick = () => decide && decide(true);
$('reject').onclick = () => decide && decide(false);

$('run').onclick = () => go('run');
$('step').onclick = () => go('step');
$('peek').onclick = () => go('peek');
$('stop').onclick = () => { stopAsked = true; if (decide) decide(false); };
document.querySelectorAll('[id^=p_], #speed, #mode, #asksubmit, #cursor').forEach(e => e.addEventListener('change', saveSettings));
$('rules').addEventListener('change', () => { document.body.classList.toggle('norules', !$('rules').checked); saveSettings(); });
let typing = null;
$('instructions').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { compile(); saveSettings(); }, 350); });
$('compile').onclick = () => { compile(); saveSettings(); };

// The header names the page that is in front now, not the one that was there when the panel opened.
async function showPage() {
  try { const t = runTab !== null ? await chrome.tabs.get(runTab) : await tab(); if (t) $('page').textContent = t.title || t.url || 'No page yet'; } catch (e) {}
}
chrome.tabs.onUpdated.addListener((id, change) => { if (change.title || change.url || change.status === 'complete') showPage(); });
chrome.tabs.onActivated.addListener(showPage);
chrome.tabs.onRemoved.addListener(id => { if (id === runTab) { stopAsked = true; if (decide) decide('gone'); } });
loadSettings().then(showPage);
