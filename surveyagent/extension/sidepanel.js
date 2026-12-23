// The panel: draws what the agent in the background holds (remote.js keeps the copy) and passes clicks on to it. No decisions are made here.
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const params = new URLSearchParams(location.search), fixedTab = parseInt(params.get('tab'), 10) || null;  // ?tab= is used by the tests
let where = 'here', view = 'tasks', openLogs = new Set(), reveal = new Map(), seenPage = null;

// ---- a rule, readable: the literals of the clause that decided, in plain words
const LIT = [[/^w:(.+)$/, m => 'has \u201c' + m[1].toLowerCase() + '\u201d'], [/^b:(.+)_(.+)$/, m => '\u201c' + m[1].toLowerCase() + ' ' + m[2].toLowerCase() + '\u201d'],
  [/^f2:(.+)_(.+)$/, m => 'starts \u201c' + m[1].toLowerCase() + ' ' + m[2].toLowerCase() + '\u201d'], [/^f:(.+)$/, m => 'starts \u201c' + m[1].toLowerCase() + '\u201d'],
  [/^nq:(\d)$/, m => m[1] === '0' ? 'no quotes' : m[1] === '1' ? 'one quote' : 'two quotes'], [/^len:(.)$/, m => ({s: 'short', m: 'medium', l: 'long'})[m[1]] + ' sentence'],
  [/^(is|no|starts):(.+)$/, m => ({is: '', no: 'no ', starts: 'starts with '})[m[1]] + m[2].split('+').map(x => ({fresh: 'something new', upload: 'a video or upload', music: 'music or film', enjoy: 'hear or watch', puton: 'put on', ask: 'a question word', know: 'wanting to know', get: 'wanting to get', goods: 'a thing to get', you: 'talk about me', chat: 'small talk', by: 'from someone', amount: 'an amount'})[x] || x).join(' with ')], [/^goal:(.+)$/, m => 'the goal is to ' + ({latest: 'play the newest video', play: 'play something', channel: 'open a channel', find: 'search a site', answer: 'find something out', lookup: 'find a place to get something', use: 'find a button'})[m[1]]], [/^did:(.+)$/, m => PLANW[m[1]] + ' is done'], [/^fail2?:(.+)$/, m => PLANW[m[1]] + ' failed'], [/^g:(.+)$/, m => 'reads as \u201c' + m[1] + '\u201d'], [/^a:(.+)$/, m => 'asked to ' + m[1]], [/^k:(.+)$/, m => 'is a ' + m[1]], [/^m:(.+)$/, m => 'name matches: ' + m[1]], [/^x:(.+)$/, m => 'hint matches: ' + m[1]],
  [/^r:(.+)$/, m => 'in the ' + m[1]], [/^it:(.+)$/, m => m[1] + ' input'], [/^opt:(.+)$/, m => 'option matches: ' + m[1]]];
const PLANW = {open_site: 'opening the site', search_site: 'searching the site', search_web: 'searching the web', open_channel: 'opening the channel', open_videos: 'going to the videos', open_item: 'opening the video', read_out: 'reading', cookies: 'the cookie question', ask_person: 'asking you', done: 'finishing', give_up: 'stopping', use_it: 'using it', close_popup: 'closing the pop-up', open_menu: 'opening the menu', scroll_on: 'scrolling', reload: 'reloading', wait: 'waiting', open_result: 'opening a result', other_source: 'trying another source'};
const WORD = {here: 'on the right site', results: 'the results are showing', webresults: 'web results are showing', channel: 'on the channel', videos: 'on its videos page', sees_item: 'a video is in sight', sees_channel: 'a channel is in sight', sees_box: 'there is a search box', cookie_wall: 'a cookie question is in the way', human_wall: 'a human check is in the way', sees_target: 'the button is in sight', popup: 'a pop-up is in the way', menu: 'there is a closed menu', more_below: 'there is more further down', scrolled_far: 'scrolled far already', waited_long: 'waited long enough', sees_result: 'a result is in sight', article: 'on the article',fit: 'right kind for the action', unfit: 'wrong kind', tgt: 'a name was given', notgt: 'no name given', best: 'best match', best1: 'the only best match', bestmany: 'one of several best',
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
const progress = p => !p ? '' : `<div class="src">${p.times ? `Round ${p.round} of ${p.times}` : `${p.n} noted${p.max ? ' of ' + p.max : ''}, page ${p.page}${p.left ? ', ' + p.left + ' waiting' : ''}${p.skipped ? ', ' + p.skipped + ' skipped' : ''}`}</div>`;
const subs = s => { const g = gbxGoalOf(s), l = s.progress ? [] : s.type === 'long' ? s.subs || gbxLongForesee(s) : s.subs || (g ? gbxForesee(g) : []); if (s.progress) return progress(s.progress); return l.length > 1 || s.subs ? '<ol class="subs">' + l.map(x => `<li class="${x.state === 'todo' ? '' : x.state || ''}"><span class="dot"></span><span>${esc(x.text)}</span>${clause(x.rule)}</li>`).join('') + '</ol>' : ''; };
const stepLi = (s, state) => `<li class="${state || (s.type === 'unknown' ? 'unknown' : s.standing ? 'rule' : '')}"><span class="dot"></span><span class="what">${esc(s.text)}</span>` +
  (s.type === 'unknown' ? `<span class="src">\u201c${esc(s.src)}\u201d. Say it another way, or <button class="small" data-search="${esc(s.src)}">Search the web for it</button></span>` : '') + clause(s.rule) + subs(s) + '</li>';

// ---- composer
const EXAMPLES = ['Find the latest video from MrBeast', 'What is the weather in Trondheim?', 'Go to finn.no and search for sofa', 'Summarize this page'];
const TEMPLATES = [['Music while I work', 'Play lofi music'], ['Read this page to me', 'Read the page title\nSummarize this page'], ['Log in here', 'Log in'],
  ['Tidy up my tabs', 'List the open tabs\nClose all other tabs'], ['Look something up', 'Open wikipedia page about Trondheim\nSummarize this page']];
let planTimer = null;
function drawPlan() {
  const w = gbxWhen($('cmd').value), steps = gbxParseTask(w ? w.rest : $('cmd').value);
  $('plan').innerHTML = (w ? `<li class="rule"><span class="dot"></span><span class="what">${esc(w.say)}</span></li>` : '') + steps.map(s => stepLi(s)).join('');
  $('run').textContent = w ? 'Plan it' : 'Run';
  $('run').disabled = !steps.some(s => s.type !== 'unknown');
}
function drawComposer() { $('mode').value = E.set.mode; $('where').value = where; drawExamples(); }
function drawExamples() {
  const show = !E.tasks.length && !$('cmd').value.trim();
  $('examples').innerHTML = show ? '<p>Try one of these</p>' + EXAMPLES.map((n, i) => `<button data-i="${i}">${esc(n)}</button>`).join('') : '';
}
async function runFromBox(text) {
  const src = (text || $('cmd').value).trim(); if (!src) return;
  $('cmd').value = ''; drawPlan(); drawExamples();
  return E.call('run', src, {where, tabId: fixedTab, interactive: true}).catch(e => { $('cmd').value = src; drawPlan(); });
}

// ---- tasks
const STATE = {queued: 'Waiting', running: 'Working', paused: 'Paused', waiting: 'Asking you', 'needs-you': 'Asking you', done: 'Done', failed: 'Could not finish', stopped: 'Stopped', interrupted: 'Put down'};
function logLine(e) {
  if (e.t === 'step') return `<div class="step">${esc(e.text)}${e.facts ? clause(e.rule) : ''}</div>`;
  if (e.t === 'act') return `<div><span class="n">${e.n}.</span>${esc(e.what)} ${esc(e.kind)} <b>\u201c${esc(e.label)}\u201d</b>${e.text ? ' \u2192 \u201c' + esc(e.text) + '\u201d' : ''}` +
    (e.question ? `<br><em>${esc(e.question)}</em>` : '') + (e.guard ? `<br><em>Guard: ${esc(e.guard)}</em>` : '') + (e.note ? `<br><em>${esc(e.note)}</em>` : '') + clause(e.rule) + '</div>';
  return `<div class="${e.t} ${e.cls || ''}">${e.title ? esc(e.title) + ': ' : ''}${esc(e.text)}</div>`;
}
function taskCard(t) {
  const live = !t.ended && !t.old, btn = (a, name, c = '') => `<button class="small ${c}" data-act="${a}">${name}</button>`;
  return `<article class="task ${t.status}" data-id="${t.id}">
    <div class="thead"><b>${esc(t.name)}</b><span class="state">${STATE[t.status] || t.status}</span></div>
    ${t.steps.length > 1 || live ? `<ol class="steps">${t.steps.map(s => stepLi(s, s.state === 'todo' ? '' : s.state)).join('')}</ol>` : ''}
    ${t.ask ? `<div class="ask"><p>May I: ${esc(t.ask.text)}?</p><div class="tools">${btn('once', 'Yes', 'primary')}${btn('always', 'Yes, for this whole task')}${btn('deny', 'No, stop', 'danger')}</div></div>` : ''}
    ${t.choice ? `<div class="ask"><p>${esc(t.choice.title)}</p><div class="tools stack">${t.choice.options.map(o => `<button class="small" data-act="choose" data-name="${esc(o)}">${esc(o)}</button>`).join('')}${btn('stop', 'None of these, stop', 'danger')}</div></div>` : ''}
    ${t.need ? `<div class="ask"><p>${esc(t.need[0].toUpperCase() + t.need.slice(1))}.</p><div class="tools">${btn('resume', 'Continue', 'primary')}${btn('stop', 'Stop', 'danger')}</div></div>` : ''}
    ${t.ended && t.why && t.status !== 'done' ? `<p class="why">${esc(t.why)}.</p>` : ''}
    ${t.outputs.map(o => o.img ? `<img class="shot" ${picture(t, o)} alt="${esc(o.title)}">` : `<div class="answer">${esc(String(o.text).slice(0, 4000))}</div>`).join('')}
    <div class="tools">
      ${live && t.status === 'paused' ? btn('go', t.mode === 'step' ? 'Next step' : 'Continue', 'primary') : ''}
      ${live && t.status === 'running' ? btn('pause', 'Pause') : ''}
      ${live ? (t.choice || t.need ? '' : btn('stop', 'Stop', 'danger')) : (t.resumable ? btn('takeup', 'Continue where I left off', 'primary') : '') + btn('again', 'Run again') + btn('edit', 'Change it')}
      ${t.rowsN ? btn('csv', 'Save as a table') : ''}
      ${t.outputs.some(o => !o.img) ? btn('copy', 'Copy') : ''}
    </div>
    <details class="more" ${openLogs.has(t.id) ? 'open' : ''}><summary>Details</summary><div class="log">${t.log.map(logLine).join('')}</div>
      <div class="tools">${t._tab ? btn('focus', 'Show the tab') : ''}${live ? '' : btn('report', 'Save report') + btn('remove', 'Remove')}</div></details>
  </article>`;
}
// a picture is fetched once and kept: it is far too big to be sent with every change
const pictures = new Map();
const picture = (t, o) => { const k = t.id + o.img; if (!pictures.has(k)) { pictures.set(k, ''); E.call('image', t.id, o.img).then(src => { pictures.set(k, src); drawTasks(); }); } return pictures.get(k) ? `src="${pictures.get(k)}"` : ''; };
async function drawTasks() {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  E.tasks.forEach(t => { t._tab = tabs.find(x => x.id === t.tabId) || null; });
  const live = E.tasks.filter(t => !t.ended && !t.old), rest = E.tasks.filter(t => t.ended || t.old), now = live.length ? live : rest.slice(0, 1), old = live.length ? rest : rest.slice(1);
  const wasOpen = !!document.querySelector('#tasks .old[open]');
  $('tasks').innerHTML = now.map(taskCard).join('') + (old.length ? `<details class="old" ${wasOpen ? 'open' : ''}><summary>Earlier, ${old.length}</summary>${old.map(taskCard).join('')}</details>` : '');
  document.querySelectorAll('#tasks .log').forEach(l => { l.scrollTop = l.scrollHeight; });
  drawExamples();
}
$('tasks').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'), card = e.target.closest('.task'); if (!b || !card) return;
  const t = E.tasks.find(x => x.id === card.dataset.id), a = b.dataset.act; if (!t) return;
  if (a === 'once' || a === 'always' || a === 'deny') E.call('answer', t.id, a);
  else if (a === 'choose') E.call('choose', t.id, b.dataset.name);
  else if (a === 'resume' || a === 'stop' || a === 'remove') E.call(a, t.id);
  else if (a === 'pause') E.call('pause', t.id, true);
  else if (a === 'go') E.call('pause', t.id, false);
  else if (a === 'takeup') E.call('takeUp', t.id);
  else if (a === 'csv') E.call('csv', t.id).then(x => save('tsetlin-table-' + new Date().toISOString().slice(0, 10) + '.csv', x, 'text/csv'));
  else if (a === 'again') runFromBox(t.text);
  else if (a === 'edit') { $('cmd').value = t.text; drawPlan(); show('tasks'); $('cmd').focus(); }
  else if (a === 'focus' && t._tab) { chrome.tabs.update(t._tab.id, {active: true}); chrome.windows.update(t._tab.windowId, {focused: true}); }
  else if (a === 'copy') navigator.clipboard.writeText(t.outputs.filter(o => !o.img).map(o => o.text).join('\n\n'));
  else if (a === 'report') E.call('report', t.id).then(x => save('tsetlin-task-' + new Date(t.started).toISOString().replace(/[:T]/g, '-').slice(0, 19) + '.html', x));
});
$('tasks').addEventListener('toggle', e => { const c = e.target.closest('.task'); if (c && e.target.matches('details.more')) e.target.open ? openLogs.add(c.dataset.id) : openLogs.delete(c.dataset.id); }, true);
function save(name, html, type = 'text/html') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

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
    seenPage = {tabId: tab.id, ...await E.call('see', tab.id)}; drawSeen();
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
  const item = (a, i, mine) => `<div class="item" data-i="${i}" data-mine="${mine ? 1 : ''}"><b>${esc(a.name)}</b><p>${esc(a.text)}</p>
    <div class="tools"><button class="small primary" data-act="run">Run</button><button class="small" data-act="load">Change it</button>${mine ? '<button class="small ghost" data-act="del">Delete</button>' : ''}</div></div>`;
  $('autos').innerHTML = E.autos.length ? E.autos.map((a, i) => item(a, i, true)).join('') : '<p class="empty">Nothing saved yet. Write a task and press Save.</p>';
  $('templates').innerHTML = TEMPLATES.map(([name, text], i) => item({name, text}, i, false)).join('');
}
const autoClick = e => { const b = e.target.closest('[data-act]'), it = e.target.closest('.item'); if (!b || !it) return;
  const a = it.dataset.mine ? E.autos[+it.dataset.i] : {text: TEMPLATES[+it.dataset.i][1]};
  if (b.dataset.act === 'run') { show('tasks'); runFromBox(a.text); }
  else if (b.dataset.act === 'load') { $('cmd').value = a.text; drawPlan(); show('tasks'); }
  else if (b.dataset.act === 'del') E.call('delAuto', E.autos[+it.dataset.i].id || it.dataset.i).then(drawAutos); };
$('autos').addEventListener('click', autoClick); $('templates').addEventListener('click', autoClick);
$('saveauto').onclick = () => { const text = $('cmd').value.trim(); if (!text) return;
  E.call('addAuto', text).then(() => show('autos')); };

// ---- memory
function drawMemory() {
  $('facts').innerHTML = E.facts.length ? E.facts.map(f => `<div class="fact" data-id="${f.id}"><span class="k">${esc(f.key)}${f.site ? ', only on ' + esc(f.site) : ''}${f.keep === 'session' ? ', until the browser closes' : ''}</span>
    <span class="v">${f.secret ? reveal.has(f.id) ? esc(reveal.get(f.id)) : '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022' : esc(f.value)}</span>
    <span class="b">${f.secret ? `<button class="small ghost" data-act="eye">${reveal.has(f.id) ? 'Hide' : 'Show'}</button>` : ''}<button class="small danger" data-act="del">Forget</button></span></div>`).join('')
    : '<p class="empty">Nothing yet.</p>';
  if (document.activeElement !== $('rules')) $('rules').value = E.rules;
  $('rulelist').innerHTML = gbxParseTask(E.rules).map(s => stepLi(s.standing ? s : {...s, type: 'unknown', text: 'Not a rule (use Never \u2026, Stop if \u2026, For \u2026 choose \u2026)', rule: ''})).join('');
}
$('facts').addEventListener('click', e => { const b = e.target.closest('[data-act]'), row = e.target.closest('.fact'); if (!b || !row) return;
  const id = row.dataset.id;
  if (b.dataset.act === 'del') E.call('delFact', id); else if (reveal.delete(id)) drawMemory(); else E.call('secret', id).then(v => { reveal.set(id, v); drawMemory(); }); });
$('addfact').onsubmit = e => { e.preventDefault();
  if ($('fsecret').checked && !$('fsite').value.trim()) { $('fsite').focus(); $('fsite').placeholder = 'A secret needs the site it belongs to'; return; }
  E.call('addFact', {key: $('fkey').value, value: $('fval').value, site: $('fsite').value, secret: $('fsecret').checked, keep: $('fsession').checked ? 'session' : 'always'});
  $('addfact').reset(); $('fval').type = 'text'; $('fsite').placeholder = 'Site, e.g. example.com (optional)'; };
$('fkey').oninput = () => { if (/pass|pin\b|secret|token|card|cvv/i.test($('fkey').value)) { $('fsecret').checked = true; $('fval').type = 'password'; } else $('fval').type = 'text'; };
$('forgetall').onclick = () => { E.call('forgetAll'); };
let ruleTimer = null;
$('rules').oninput = () => { clearTimeout(ruleTimer); ruleTimer = setTimeout(() => { E.rules = $('rules').value; E.call('rules', E.rules); drawMemory(); }, 300); };

// ---- settings
const setting = patch => { Object.assign(E.set, patch); drawSettings(); drawComposer(); return E.call('set', patch); };
const guard = (k, v) => setting({guard: {...E.set.guard, [k]: v}});
function drawSettings() {
  const {perm, grid, guard} = E.set, opt = (v, name, now) => `<option value="${esc(v)}" ${now === v ? 'selected' : ''}>${esc(name)}</option>`;
  $('presets').innerHTML = Object.entries(GBX_PRESETS).map(([p, x]) => `<button role="radio" data-p="${p}" aria-checked="${perm === p}"><b>${x.name}</b><small>${x.text}</small></button>`).join('');
  $('grid').innerHTML = Object.entries(GBX_ACTS).map(([a, [name, more]]) => `<label><span>${esc(name)}${more ? ` <small>${esc(more)}</small>` : ''}</span><select data-c="${a}">${opt('allow', 'Yes', grid[a])}${opt('ask', 'Ask me', grid[a])}${opt('deny', 'Never', grid[a])}</select></label>`).join('');
  if (!$('guards').contains(document.activeElement)) $('guards').innerHTML = Object.entries(GBX_GUARDS).map(([k, g]) => g.pick ? `<label class="field">${esc(g.name)}<select data-g="${k}">${Object.entries(g.pick).map(([v, name]) => opt(v, name, guard[k])).join('')}</select></label>`
    : g.number ? `<label class="field">${esc(g.name)}<span class="two"><input data-g="${k}" type="number" min="0" inputmode="numeric" placeholder="${esc(g.none)}" value="${guard[k] || ''}">${g.cur ? `<input data-g="cur" maxlength="3" size="4" placeholder="NOK" aria-label="Currency" value="${esc(guard.cur)}">` : ''}</span></label>`
    : g.list ? `<label class="field">${esc(g.name)}<textarea data-g="${k}" rows="2" placeholder="one on each line, for example shop.com">${esc((guard[k] || []).join('\n'))}</textarea></label>`
    : `<label class="check"><input data-g="${k}" type="checkbox" ${guard[k] ? 'checked' : ''}> <span>${esc(g.name)} <small>${esc(g.check)}</small></span></label>`).join('');
  $('brain').value = E.set.brain; $('timeout').value = String(E.set.timeout); $('showRules').checked = E.set.showRules; $('group').checked = E.set.group; $('real').checked = E.set.real;
  document.body.classList.toggle('norules', !E.set.showRules);
}
$('presets').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) E.call('limits', b.dataset.p); });
$('grid').addEventListener('change', e => { const c = e.target.dataset.c; if (c) setting({grid: {...E.set.grid, [c]: e.target.value}}); });
$('guards').addEventListener('change', e => { const k = e.target.dataset.g, g = GBX_GUARDS[k], v = e.target.value; if (!k) return;
  guard(k, k === 'cur' ? v.trim().toUpperCase() : g.number ? Math.max(0, +v || 0) : g.list ? v.split(/[\s,;]+/).filter(Boolean) : g.pick ? v : e.target.checked); });
for (const id of ['brain', 'timeout', 'showRules', 'group', 'real']) $(id).onchange = () => { const el = $(id);
  setting({[id]: el.type === 'checkbox' ? el.checked : id === 'timeout' ? +el.value : el.value}); globalThis.GBX_BRAIN = E.set.brain; drawPlan(); };
$('clearhist').onclick = () => { E.call('clearHistory'); };

// ---- shell
function show(v) {
  view = v;
  document.querySelectorAll('.views button').forEach(b => b.setAttribute('aria-selected', b.dataset.view === (v === 'browser' ? 'settings' : v)));
  document.querySelectorAll('.view').forEach(x => { x.hidden = x.id !== 'view-' + v; });
  if (v === 'browser') drawBrowser(); if (v === 'autos') drawAutos(); if (v === 'memory') drawMemory(); if (v === 'settings') drawSettings();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) return show(b.dataset.view);
  const w = e.target.closest('[data-search]'); if (w) { show('tasks'); runFromBox('Search the web for ' + w.dataset.search); } });
$('dash').onclick = () => chrome.tabs.create({url: chrome.runtime.getURL('sidepanel.html')});
$('mode').onchange = () => { setting({mode: $('mode').value}); };
$('where').onchange = () => { where = $('where').value; };
$('cmd').addEventListener('input', () => { clearTimeout(planTimer); planTimer = setTimeout(() => { drawPlan(); drawExamples(); }, 150); });
$('cmd').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); drawPlan(); if (!$('run').disabled) runFromBox(); } });
$('run').onclick = () => runFromBox();
$('examples').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { $('cmd').value = EXAMPLES[+b.dataset.i]; drawPlan(); drawExamples(); $('cmd').focus(); } });
E.listeners.add(m => { drawTasks(); if (view === 'browser') drawBrowser(); if (view === 'memory' && (m.facts || m.rules !== undefined)) drawMemory(); if (view === 'autos') drawAutos(); if (view === 'settings' && m.set) drawSettings(); });
chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.title || ch.url) { if (view === 'browser') drawBrowser(); else if (E.tasks.some(t => !t.ended && t.tabId === id)) drawTasks(); } });

globalThis.gbx = {E, tab: fixedTab};  // for the tests
E.connect().then(() => { globalThis.GBX_BRAIN = E.set.brain; drawComposer(); drawPlan(); drawTasks(); drawSettings(); globalThis.gbxReady = true; });
