// The panel: draws what the engine (engine.js) holds and passes clicks on to it. No decisions are made here.
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const params = new URLSearchParams(location.search), fixedTab = parseInt(params.get('tab'), 10) || null;  // ?tab= is used by the tests
let where = 'here', openLogs = new Set(), reveal = new Set(), seenPage = null;

// ---- a rule, readable: the literals of the clause that decided, in plain words
const LIT = [[/^w:(.+)$/, m => 'has \u201c' + m[1].toLowerCase() + '\u201d'], [/^b:(.+)_(.+)$/, m => '\u201c' + m[1].toLowerCase() + ' ' + m[2].toLowerCase() + '\u201d'],
  [/^f2:(.+)_(.+)$/, m => 'starts \u201c' + m[1].toLowerCase() + ' ' + m[2].toLowerCase() + '\u201d'], [/^f:(.+)$/, m => 'starts \u201c' + m[1].toLowerCase() + '\u201d'],
  [/^nq:(\d)$/, m => m[1] === '0' ? 'no quotes' : m[1] === '1' ? 'one quote' : 'two quotes'], [/^len:(.)$/, m => ({s: 'short', m: 'medium', l: 'long'})[m[1]] + ' sentence'],
  [/^g:(.+)$/, m => 'reads as \u201c' + m[1] + '\u201d'], [/^a:(.+)$/, m => 'asked to ' + m[1]], [/^k:(.+)$/, m => 'is a ' + m[1]], [/^m:(.+)$/, m => 'name matches: ' + m[1]], [/^x:(.+)$/, m => 'hint matches: ' + m[1]],
  [/^r:(.+)$/, m => 'in the ' + m[1]], [/^it:(.+)$/, m => m[1] + ' input'], [/^opt:(.+)$/, m => 'option matches: ' + m[1]]];
const WORD = {fit: 'right kind for the action', unfit: 'wrong kind', tgt: 'a name was given', notgt: 'no name given', best: 'best match', best1: 'the only best match', bestmany: 'one of several best',
  bestfirst: 'first of the best', notbest: 'not the best match', tight: 'nothing extra in its name', loose: 'extra words in its name', role_yes: 'the kind asked for', role_no: 'not the kind asked for',
  ord_yes: 'the position asked for', ord_no: 'not the position asked for', near_yes: 'next to what was named', near_some: 'partly next to it', near_no: 'not next to it', sem_yes: 'meant for this value',
  sem_no: 'meant for another value', sem_unk: 'purpose unknown', view: 'visible', offview: 'off screen', dlg_in: 'in the open dialog', dlg_out: 'behind a dialog', firstfit: 'first of its kind', lastfit: 'last of its kind',
  focused: 'has the cursor', empty: 'empty', filled: 'filled', on: 'ticked', off: 'not ticked', submit: 'submits a form', disabled: 'disabled', QUOTE: 'a quote', URL: 'an address', NUM: 'a number'};
const lit = n => { if (WORD[n]) return WORD[n]; for (const [rx, f] of LIT) { const m = rx.exec(n); if (m) return f(m).replace(/\u201c(quote|url|num|email)\u201d/g, (z, w) => 'a ' + ({quote: 'quote', url: 'address', num: 'number', email: 'e-mail'})[w]); } return n; };
function clause(rule) {
  if (!rule) return '';
  if (/^YOUR RULE: /.test(rule)) return `<div class="clause"><span class="yours">Your rule: ${esc(rule.slice(11))}</span></div>`;
  const m = /^\+(\d+): (.*)$/.exec(rule); if (!m) return '';
  const lits = m[2].replace(/ \.\.\.$/, '').split(' AND ').map(x => /^NOT /.test(x) ? `<b class="neg" title="${esc(x)}">not ${esc(lit(x.slice(4)))}</b>` : `<b title="${esc(x)}">${esc(lit(x))}</b>`);
  return `<div class="clause" title="The Tsetlin clause that decided, weight ${m[1]}">because ${lits.join(' and ')}</div>`;
}
const stepLi = (s, state) => `<li class="${state || (s.type === 'unknown' ? 'unknown' : s.standing ? 'rule' : '')}"><span class="dot"></span><span class="what">${esc(s.text)}</span>` +
  (s.type === 'unknown' ? `<span class="src">\u201c${esc(s.src)}\u201d \u2014 try: Open \u2026, Click \u2026, Type \u2026 into \u2026, Switch to the tab \u2026, Read \u2026</span>` : '') + clause(s.rule) + '</li>';

// ---- composer
const EXAMPLES = [['Open and read', 'Open example.com\nRead the page title\nRead the links'], ['Search', 'Search for tsetlin machine\nRead the headings'],
  ['Fill a form', 'Fill in the form\nSubmit the form'], ['Log in', 'Log in'], ['Tabs', 'List the open tabs'], ['Screenshot', 'Take a screenshot'],
  ['Remember', 'Remember my email is ada@example.com'], ['Careful run', 'Never click Delete\nStop if the page says payment\nFill in the form']];
const TEMPLATES = [['Read a page into the panel', 'Read the page title\nRead the headings\nRead the links'], ['Answer a survey as me', 'For gender, choose Mann\nMy age is 25\nAnswer the survey'],
  ['Log in and take a screenshot', 'Log in\nWait 2 seconds\nTake a screenshot'], ['Tidy up tabs', 'List the open tabs\nClose all other tabs'],
  ['Contact form', 'Type my name into Name\nType my email into Email\nType "Hello, please call me back." into Message\nSubmit the form']];
let planTimer = null;
function drawPlan() {
  const steps = gbxParseTask($('cmd').value);
  $('plan').innerHTML = steps.map(s => stepLi(s)).join('');
  $('run').disabled = !steps.some(s => s.type !== 'unknown');
}
function drawComposer() {
  document.querySelectorAll('#mode button').forEach(b => b.setAttribute('aria-checked', b.dataset.v === E.set.mode));
  document.querySelectorAll('#where button').forEach(b => b.setAttribute('aria-checked', b.dataset.v === where));
  const label = {ask: 'it asks before every action', careful: 'it asks before submitting, logging in, closing tabs and downloads', bypass: 'bypassed, nothing is asked'}[E.set.perm] || 'custom';
  $('permline').innerHTML = `Permissions: ${esc(label)}. <a href="#" id="toperm">Change</a>`;
}
async function runFromBox(text) {
  const src = (text || $('cmd').value).trim(); if (!src) return;
  const t = E.create(src, {where, tabId: fixedTab});
  if (t.text !== src && !text) $('cmd').value = t.text;   // a secret was moved to memory and taken out of the text
  openLogs.add(t.id);
  E.start(t);
}

// ---- tasks
const STATE = {queued: 'Queued', running: 'Working', paused: 'Paused', waiting: 'Needs approval', 'needs-you': 'Needs you', done: 'Done', failed: 'Failed', stopped: 'Stopped'};
function logLine(e) {
  if (e.t === 'step') return `<div class="step">${esc(e.text)}</div>`;
  if (e.t === 'act') return `<div><span class="n">${e.n}.</span>${esc(e.what)} ${esc(e.kind)} <b>\u201c${esc(e.label)}\u201d</b>${e.text ? ' \u2192 \u201c' + esc(e.text) + '\u201d' : ''}` +
    (e.question ? `<br><em>${esc(e.question)}</em>` : '') + (e.guard ? `<br><em>Guard: ${esc(e.guard)}</em>` : '') + (e.note ? `<br><em>${esc(e.note)}</em>` : '') + clause(e.rule) + '</div>';
  return `<div class="${e.t} ${e.cls || ''}">${e.title ? esc(e.title) + ': ' : ''}${esc(e.text)}</div>`;
}
function taskCard(t) {
  const todo = t.steps.filter(s => !s.standing && s.type !== 'unknown'), done = todo.filter(s => s.state === 'done').length, live = !t.ended && !t.old;
  const tab = t._tab ? `<a data-act="focus" title="Show this tab">${esc((t._tab.title || t._tab.url || '').slice(0, 50))}</a>` : '';
  const secs = t.started ? (((t.ended || Date.now()) - t.started) / 1000).toFixed(1) + ' s' : '';
  return `<article class="task ${t.status}" data-id="${t.id}">
    <div class="thead"><b>${esc(t.name)}</b><span class="state">${STATE[t.status] || t.status}</span></div>
    <div class="meta">${[tab, t.count + (t.count === 1 ? ' action' : ' actions'), secs, t.mode, t.brain === 'nn' ? 'neural baseline' : ''].filter(Boolean).join(' \u00b7 ')}</div>
    <div class="bar"><i style="width:${todo.length ? Math.round(100 * done / todo.length) : 0}%"></i></div>
    ${t.ask ? `<div class="ask"><p>Allow: ${esc(t.ask.text)}?</p><small>${esc(t.ask.label)}</small>
      <div class="tools"><button class="primary" data-act="once">Allow once</button><button data-act="always">Always in this task</button><button class="danger" data-act="deny">Stop here</button></div></div>` : ''}
    ${t.need ? `<div class="ask"><p>${esc(t.need[0].toUpperCase() + t.need.slice(1))}.</p><div class="tools"><button class="primary" data-act="resume">Continue</button><button class="danger" data-act="stop">Stop</button></div></div>` : ''}
    ${t.ended && t.why ? `<p class="why">${esc(t.why)}</p>` : ''}
    <ol class="steps">${t.steps.map(s => stepLi(s, s.state === 'todo' ? '' : s.state)).join('')}</ol>
    ${t.outputs.map((o, i) => o.img ? `<img class="shot" src="${o.img}" alt="${esc(o.title)}">` : `<pre class="out" data-out="${i}" title="${esc(o.title)}">${esc(String(o.text).slice(0, 3000))}</pre>`).join('')}
    <div class="tools">
      ${live && t.status === 'paused' ? `<button class="primary small" data-act="go">${t.mode === 'step' ? 'Next step' : 'Continue'}</button>` : ''}
      ${live && t.status === 'running' ? '<button class="small" data-act="pause">Pause</button>' : ''}
      ${live ? '<button class="small danger" data-act="stop">Stop</button>' : '<button class="small" data-act="again">Run again</button><button class="small" data-act="edit">Edit</button><button class="small" data-act="report">Save report</button><button class="small ghost" data-act="remove">Remove</button>'}
      ${t.outputs.some(o => !o.img) ? '<button class="small" data-act="copy">Copy result</button>' : ''}
    </div>
    <details class="more" ${openLogs.has(t.id) ? 'open' : ''}><summary>Log, ${t.log.length} lines</summary><div class="log">${t.log.map(logLine).join('')}</div></details>
  </article>`;
}
async function drawTasks() {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  E.tasks.forEach(t => { t._tab = tabs.find(x => x.id === t.tabId) || null; });
  $('tasks').innerHTML = E.tasks.length ? E.tasks.map(taskCard).join('') : '<p class="empty">No tasks yet. Write what you want done above, or pick an example.</p>';
  document.querySelectorAll('#tasks .log').forEach(l => { l.scrollTop = l.scrollHeight; });
  const live = E.tasks.filter(t => t.started && !t.ended), wait = live.filter(t => t.ask || t.need).length;
  $('busy').hidden = !live.length;
  $('busy').textContent = live.length + ' running' + (wait ? ', ' + wait + ' waiting for you' : '');
}
$('tasks').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'), card = e.target.closest('.task'); if (!b || !card) return;
  const t = E.tasks.find(x => x.id === card.dataset.id), a = b.dataset.act; if (!t) return;
  if (a === 'once' || a === 'always' || a === 'deny') E.answer(t, a);
  else if (a === 'resume') E.resume(t);
  else if (a === 'stop') E.stop(t);
  else if (a === 'pause') E.pause(t, true);
  else if (a === 'go') E.pause(t, false);
  else if (a === 'remove') E.remove(t);
  else if (a === 'again') runFromBox(t.text);
  else if (a === 'edit') { $('cmd').value = t.text; drawPlan(); show('tasks'); $('cmd').focus(); }
  else if (a === 'focus' && t._tab) { chrome.tabs.update(t._tab.id, {active: true}); chrome.windows.update(t._tab.windowId, {focused: true}); }
  else if (a === 'copy') navigator.clipboard.writeText(t.outputs.filter(o => !o.img).map(o => o.text).join('\n\n'));
  else if (a === 'report') save('tsetlin-task-' + new Date(t.started).toISOString().replace(/[:T]/g, '-').slice(0, 19) + '.html', E.report(t));
});
$('tasks').addEventListener('toggle', e => { const c = e.target.closest('.task'); if (c && e.target.matches('details.more')) e.target.open ? openLogs.add(c.dataset.id) : openLogs.delete(c.dataset.id); }, true);
function save(name, html) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], {type: 'text/html'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

// ---- browser
async function drawBrowser() {
  const wins = await chrome.windows.getAll({populate: true}).catch(() => []);
  $('tabs').innerHTML = wins.map((w, i) => `<div class="win">Window ${i + 1}${w.focused ? ', in front' : ''} \u00b7 ${w.tabs.length} tabs</div>` + w.tabs.map(x => {
    const task = E.tasks.find(t => t.started && !t.ended && t.tabId === x.id);
    return `<div class="tab ${x.active ? 'active' : ''}" data-tab="${x.id}">${x.favIconUrl && /^https?:|^data:/.test(x.favIconUrl) ? `<img src="${esc(x.favIconUrl)}" alt="">` : '<span class="noicon"></span>'}
      <span class="t" data-act="focus" title="${esc(x.url)}">${esc(x.title || x.url || 'New tab')}<small>${esc((() => { try { return new URL(x.url).hostname; } catch (e) { return ''; } })())}</small></span>
      <span>${task ? `<span class="pill">${esc(task.name.slice(0, 18))}</span>` : ''}${x.audible ? ' \u266a' : ''}${x.pinned ? ' \u2022pinned' : ''} <button class="small ghost" data-act="close" title="Close this tab">\u2715</button></span></div>`; }).join('')).join('');
}
$('tabs').addEventListener('click', async e => { const row = e.target.closest('.tab'), b = e.target.closest('[data-act]'); if (!row || !b) return; const id = +row.dataset.tab;
  if (b.dataset.act === 'close') await chrome.tabs.remove(id); else { const x = await chrome.tabs.update(id, {active: true}); chrome.windows.update(x.windowId, {focused: true}); } });
async function tabNow() { if (fixedTab) return chrome.tabs.get(fixedTab); const [t] = await chrome.tabs.query({active: true, lastFocusedWindow: true}); return t; }
$('scan').onclick = async () => {
  const tab = await tabNow();
  if (!tab || !/^(https?|file):/.test(tab.url || '')) { $('seen').innerHTML = '<p class="empty">The agent cannot read this kind of page. Open a web page first.</p>'; return; }
  try {
    await chrome.scripting.executeScript({target: {tabId: tab.id}, files: CORE});
    const [r] = await chrome.scripting.executeScript({target: {tabId: tab.id}, func: () => gbxSee()});
    seenPage = {tabId: tab.id, ...r.result}; drawSeen();
  } catch (err) { $('seen').innerHTML = `<p class="empty">Could not read the page: ${esc(err.message)}</p>`; }
};
function drawSeen() {
  if (!seenPage) return;
  const q = $('scanq').value.toLowerCase(), list = seenPage.cands.filter(c => !q || (c.kind + ' ' + c.label).toLowerCase().includes(q));
  const kinds = {}; seenPage.cands.forEach(c => { kinds[c.kind] = (kinds[c.kind] || 0) + 1; });
  $('seen').innerHTML = `<p class="hint">${esc(seenPage.title)}: ${seenPage.cands.length} controls (${Object.entries(kinds).map(([k, n]) => n + ' ' + k).join(', ')})${seenPage.dialog ? '. A dialog is open' : ''}. Click one to show it on the page.</p>` +
    list.slice(0, 400).map(c => `<div class="seen ${c.inView ? '' : 'off'}" data-c="${c.id}"><span>${esc(c.kind)}</span><span>${esc(c.label || '(no name)')}</span></div>`).join('');
}
$('scanq').oninput = drawSeen;
$('seen').addEventListener('click', e => { const r = e.target.closest('.seen'); if (r && seenPage) chrome.scripting.executeScript({target: {tabId: seenPage.tabId}, func: id => gbxPoint(id), args: [+r.dataset.c]}).catch(() => {}); });

// ---- automations
function drawAutos() {
  const item = (a, i, mine) => `<div class="item" data-i="${i}" data-mine="${mine ? 1 : ''}"><b>${esc(a.name)}</b><pre>${esc(a.text)}</pre>
    <div class="tools"><button class="small primary" data-act="run">Run</button><button class="small" data-act="load">Edit</button>${mine ? '<button class="small ghost" data-act="del">Delete</button>' : ''}</div></div>`;
  $('autos').innerHTML = E.autos.length ? E.autos.map((a, i) => item(a, i, true)).join('') : '<p class="empty">Nothing saved yet. Write instructions under Tasks and press Save.</p>';
  $('templates').innerHTML = TEMPLATES.map(([name, text], i) => item({name, text}, i, false)).join('');
}
const autoClick = e => { const b = e.target.closest('[data-act]'), it = e.target.closest('.item'); if (!b || !it) return;
  const a = it.dataset.mine ? E.autos[+it.dataset.i] : {text: TEMPLATES[+it.dataset.i][1]};
  if (b.dataset.act === 'run') { show('tasks'); runFromBox(a.text); }
  else if (b.dataset.act === 'load') { $('cmd').value = a.text; drawPlan(); show('tasks'); }
  else if (b.dataset.act === 'del') { E.autos.splice(+it.dataset.i, 1); E.save(); drawAutos(); } };
$('autos').addEventListener('click', autoClick); $('templates').addEventListener('click', autoClick);
$('saveauto').onclick = () => { const text = $('cmd').value.trim(); if (!text) return;
  const first = gbxParseTask(text).find(s => s.type !== 'unknown'); E.autos.unshift({name: first ? first.text.slice(0, 50) : 'Automation', text: E.create(text).text}); E.tasks.shift(); E.save(); show('autos'); };

// ---- memory
function drawMemory() {
  $('facts').innerHTML = E.facts.length ? E.facts.map(f => `<div class="fact" data-id="${f.id}"><span class="k">${esc(f.key)}<small>${f.site ? 'only on ' + esc(f.site) : 'any site'}${f.keep === 'session' ? ', until the browser closes' : ''}</small></span>
    <span class="v">${f.secret && !reveal.has(f.id) ? '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022' : esc(f.value)}</span>
    <span>${f.secret ? `<button class="small ghost" data-act="eye">${reveal.has(f.id) ? 'Hide' : 'Show'}</button>` : ''}<button class="small danger" data-act="del" title="Remove it from memory for good">Forget</button></span></div>`).join('')
    : '<p class="empty">Nothing yet. Add a fact below, or tell the agent: \u201cRemember my email is \u2026\u201d.</p>';
  if (document.activeElement !== $('rules')) $('rules').value = E.rules;
  $('rulelist').innerHTML = gbxParseTask(E.rules).map(s => stepLi(s.standing ? s : {...s, type: 'unknown', text: 'Not a rule (use Never \u2026, Stop if \u2026, For \u2026 choose \u2026)', rule: ''})).join('');
}
$('facts').addEventListener('click', e => { const b = e.target.closest('[data-act]'), row = e.target.closest('.fact'); if (!b || !row) return;
  if (b.dataset.act === 'del') E.delFact(row.dataset.id); else { reveal.has(row.dataset.id) ? reveal.delete(row.dataset.id) : reveal.add(row.dataset.id); drawMemory(); } });
$('addfact').onsubmit = e => { e.preventDefault();
  if ($('fsecret').checked && !$('fsite').value.trim()) { $('fsite').focus(); $('fsite').placeholder = 'A secret needs the site it belongs to'; return; }
  E.addFact({key: $('fkey').value, value: $('fval').value, site: $('fsite').value, secret: $('fsecret').checked, keep: $('fsession').checked ? 'session' : 'always'});
  $('addfact').reset(); $('fval').type = 'text'; $('fsite').placeholder = 'Site, e.g. example.com (optional)'; };
$('fkey').oninput = () => { if (/pass|pin\b|secret|token|card|cvv/i.test($('fkey').value)) { $('fsecret').checked = true; $('fval').type = 'password'; } else $('fval').type = 'text'; };
$('forgetall').onclick = () => { E.forget(null); };
let ruleTimer = null;
$('rules').oninput = () => { clearTimeout(ruleTimer); ruleTimer = setTimeout(() => { E.rules = $('rules').value; E.save(); drawMemory(); }, 300); };

// ---- settings
const PRESET_TEXT = {ask: ['Ask before every action', 'Nothing happens on a page until you allow it.'], careful: ['Ask for sensitive actions', 'Clicks and typing go ahead. It asks before submitting, logging in, closing tabs, downloads and bookmarks.'],
  bypass: ['Bypass permissions', 'Nothing is asked. The agent submits forms, closes tabs and logs in with the logins you saved. A secret is still only used on its own site.']};
function drawSettings() {
  $('presets').innerHTML = Object.entries(PRESET_TEXT).map(([p, [name, text]]) => `<button role="radio" data-p="${p}" aria-checked="${E.set.perm === p}"><b>${name}</b><small>${text}</small></button>`).join('');
  $('grid').innerHTML = Object.entries(E.CATS).map(([c, name]) => `<label>${esc(name)}<select data-c="${c}">${['allow', 'ask', 'deny'].map(v => `<option value="${v}" ${E.set.grid[c] === v ? 'selected' : ''}>${({allow: 'Allow', ask: 'Ask me', deny: 'Never'})[v]}</option>`).join('')}</select></label>`).join('');
  $('brain').value = E.set.brain; $('timeout').value = String(E.set.timeout); $('showRules').checked = E.set.showRules; $('group').checked = E.set.group; $('real').checked = E.set.real;
  document.body.classList.toggle('norules', !E.set.showRules);
}
$('presets').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; E.set.perm = b.dataset.p; E.set.grid = {...E.PRESETS[b.dataset.p]}; E.save(); drawSettings(); drawComposer(); });
$('grid').addEventListener('change', e => { const c = e.target.dataset.c; if (!c) return; E.set.grid[c] = e.target.value;
  E.set.perm = Object.keys(E.PRESETS).find(p => Object.keys(E.CATS).every(k => E.PRESETS[p][k] === E.set.grid[k])) || 'custom'; E.save(); drawSettings(); drawComposer(); });
for (const id of ['brain', 'timeout', 'showRules', 'group', 'real']) $(id).onchange = () => { const el = $(id); E.set[id] = el.type === 'checkbox' ? el.checked : id === 'timeout' ? +el.value : el.value;
  globalThis.GBX_BRAIN = E.set.brain; E.save(); drawSettings(); drawPlan(); };
$('clearhist').onclick = () => { E.tasks = E.tasks.filter(t => !t.ended); E.saveTasks(); E.changed(); };

// ---- shell
function show(view) {
  document.querySelectorAll('.views button').forEach(b => b.setAttribute('aria-selected', b.dataset.view === view));
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== 'view-' + view; });
  if (view === 'browser') drawBrowser(); if (view === 'autos') drawAutos(); if (view === 'memory') drawMemory(); if (view === 'settings') drawSettings();
}
document.querySelector('.views').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) show(b.dataset.view); });
$('dash').onclick = () => chrome.tabs.create({url: chrome.runtime.getURL('sidepanel.html')});
$('mode').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { E.set.mode = b.dataset.v; E.save(); drawComposer(); } });
$('where').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { where = b.dataset.v; drawComposer(); } });
$('cmd').addEventListener('input', () => { clearTimeout(planTimer); planTimer = setTimeout(drawPlan, 150); });
$('cmd').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) runFromBox(); });
$('run').onclick = () => runFromBox();
$('permline').addEventListener('click', e => { if (e.target.id === 'toperm') { e.preventDefault(); show('settings'); } });
$('examples').innerHTML = EXAMPLES.map(([n], i) => `<button data-i="${i}">${n}</button>`).join('');
$('examples').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { $('cmd').value = EXAMPLES[+b.dataset.i][1]; drawPlan(); $('cmd').focus(); } });
async function drawHeader() { try { const t = await tabNow(); $('page').textContent = t ? t.title || t.url || 'New tab' : 'No page yet'; } catch (e) {} }
E.listeners.add(() => { drawTasks(); drawHeader(); const v = document.querySelector('.views [aria-selected=true]').dataset.view;
  if (v === 'browser' || matchMedia('(min-width: 900px)').matches && !$('view-browser').hidden) drawBrowser(); if (!$('view-memory').hidden) drawMemory(); });
setInterval(() => { if (E.tasks.some(t => t.started && !t.ended)) drawTasks(); }, 1000);  // the clock on running tasks

if (fixedTab) E.noSave = true;
globalThis.gbx = {E, run: (text, o = {}) => E.run(text, {tabId: fixedTab, ...o})};  // for the tests and the benchmark
E.load().then(() => { globalThis.GBX_BRAIN = E.set.brain; if (matchMedia('(min-width: 900px)').matches) show('browser'); drawComposer(); drawPlan(); drawTasks(); drawHeader(); drawSettings(); globalThis.gbxReady = true; });
