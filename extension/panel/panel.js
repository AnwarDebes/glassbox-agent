// The panel: it draws what the agent in the background holds (remote.js keeps the copy) and passes clicks on to it. Nothing is decided here.
// This file: drawing without losing one's place, the box to write in, the rail, and the tasks. views.js holds the other four parts.
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search), fixedTab = parseInt(params.get('tab'), 10) || null;  // ?tab= is used by the tests
let where = 'here', view = 'tasks', given = [];
const VIEWS = {};  // name -> function that draws it (views.js adds its own)

// ---------------------------------------------------------------- drawing: only what has changed is touched, so nothing jumps while one reads or types
function morph(el, html) { const t = document.createElement('template'); t.innerHTML = html; morphKids(el, t.content); }
function morphKids(a, b) {
  const keyed = new Map([...a.childNodes].filter(n => n.dataset && n.dataset.k).map(n => [n.dataset.k, n])); let at = a.firstChild;
  for (const n of [...b.childNodes]) {
    const k = n.dataset && n.dataset.k, old = k ? keyed.get(k) : at && at.nodeName === n.nodeName && !(at.dataset && at.dataset.k) ? at : null;
    if (!old || old.nodeName !== n.nodeName) { a.insertBefore(n, at); continue; }
    if (old === at) at = at.nextSibling; else a.insertBefore(old, at);
    if (old.nodeType !== 1) { if (old.data !== n.data) old.data = n.data; } else morphNode(old, n);
  }
  while (at) { const x = at.nextSibling; at.remove(); at = x; }
}
function morphNode(m, n) {
  for (const {name, value} of [...n.attributes]) if (m.getAttribute(name) !== value && !(name === 'open' && m.dataset.mine) && !(name === 'aria-pressed' && m.dataset.pick !== undefined)) m.setAttribute(name, value);
  for (const {name} of [...m.attributes]) if (!n.hasAttribute(name) && name !== 'open' && name !== 'data-mine') m.removeAttribute(name);
  if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(m.nodeName)) {
    if (m === document.activeElement || m.dataset.keep !== undefined) return;  // what a person is writing stays theirs
    if (m.type === 'checkbox' || m.type === 'radio') m.checked = n.checked; else if (m.nodeName !== 'SELECT') { if (m.value !== n.value) m.value = n.value; } else { morphKids(m, n); m.value = n.value; } return;
  }
  morphKids(m, n);
}
// what somebody has put into field i of a card
const valueOf = (box, i) => { const e = box.querySelector(`[data-field="${i}"]`); return !e ? '' : e.matches('.pick') ? [...e.querySelectorAll('[data-pick][aria-pressed=true]')].map(b => b.textContent).join('; ') : e.value; };
document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('details')) e.target.dataset.mine = '1'; }, true);

// ---------------------------------------------------------------- the rail: twelve states from "ask me first" to "no limits"
// How free the agent is now, 0 to 1, counted from the settings themselves: a mix of one's own puts the marker in between.
const freedom = ({grid, guard}) => { const acts = Object.keys(GBX_ACTS), top = GBX_PRESETS.bypass.guard, keys = Object.keys(GBX_GUARDS);
  const a = acts.reduce((n, k) => n + (grid[k] === 'allow' ? 1 : 0), 0) / acts.length, g = keys.reduce((n, k) => n + (k === 'away' ? +!(guard.away || []).length : +(guard[k] === top[k])), 0) / keys.length; return a * 0.75 + g * 0.25; };
const CELLS = 12, cellOf = set => set.perm === 'ask' ? 1 : set.perm === 'bypass' ? CELLS : Math.min(CELLS - 1, Math.max(2, Math.round(freedom(set) * CELLS)));
const listed = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
function mixText({grid}) { const say = v => Object.keys(GBX_ACTS).filter(a => grid[a] === v).map(a => GBX_ACTS[a][0].toLowerCase()), ask = say('ask'), no = say('deny');
  return 'Your own mix.' + (ask.length ? ' It asks before it does this: ' + listed(ask) + '.' : ' It asks before nothing it may do.') + (no.length ? ' It never does this: ' + listed(no) + '.' : ''); }
function rail(set = E.set, id = 'presets') {
  const at = cellOf(set);
  return `<div class="cells" aria-hidden="true">${Array.from({length: CELLS}, (_, i) => `<i data-cell="${i}" class="${i < at ? 'on' : ''} ${i === at - 1 ? 'at' : ''}"></i>`).join('')}</div>
    <div class="stops"${id ? ` id="${id}"` : ''} role="radiogroup" aria-label="How free the agent is">${Object.entries(GBX_PRESETS).map(([p, x]) => `<button type="button" role="radio" data-p="${p}" aria-checked="${set.perm === p}">${esc(x.name)}</button>`).join('')}</div>
    <p>${esc(GBX_PRESETS[set.perm] ? GBX_PRESETS[set.perm].text : mixText(set))}</p>`;
}
// the marker walks from cell to cell, as the state of an automaton does
let walking = 0;
function drawRail(walk) {
  const box = $('rail'), was = box.querySelectorAll('.cells .on').length, to = cellOf(E.set); document.body.classList.toggle('free', E.set.perm === 'bypass'); clearInterval(walking);
  morph(box, rail()); if (!walk || !was || was === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let at = was; const cells = [...box.querySelectorAll('.cells i')], put = () => cells.forEach((c, i) => { c.className = (i < at ? 'on ' : '') + (i === at - 1 ? 'at' : ''); }); put();
  walking = setInterval(() => { at += Math.sign(to - at); put(); if (at === to) clearInterval(walking); }, 45);
}
const limits = p => { const l = p === 'back' ? null : gbxPreset(p); if (l) Object.assign(E.set, l); drawRail(true); if (view === 'settings') VIEWS.settings(); return E.call('limits', p); };
document.addEventListener('click', e => {
  const p = e.target.closest('[data-p]'), c = e.target.closest('[data-cell]'), to = p ? p.dataset.p : c ? (c.dataset.cell < 4 ? 'ask' : c.dataset.cell < 8 ? 'careful' : 'bypass') : ''; if (to && to !== E.set.perm) limits(to);
});

// ---------------------------------------------------------------- the box to write in
const EXAMPLES = ['Reply to the latest mail and say that Friday at 10 works', 'Find the cheapest flight from London to Paris on 12 March', 'What does this page say about returns?', 'Every weekday at 8, tell me the weather in Madrid'];
let planTimer = null, planFor = '';
async function drawPlan() {
  const text = $('cmd').value.trim(); planFor = text; drawButtons(); $('run').disabled = !text; if (!text) { $('run').textContent = 'Run'; morph($('plan'), ''); return; }
  const r = await E.call('read', text).catch(() => null); if (planFor !== text || !r) return;
  $('run').textContent = r.when ? 'Plan it' : 'Run';
  const rows = [...(r.when ? [`<li><b>${esc(r.when)}</b></li>`] : []), ...(r.parts.length > 1 || r.when || r.parts.some(p => p.rule) ? r.parts.map(p => `<li>${p.rule ? 'Rule: ' : ''}${esc(p.say)}</li>`) : [])]; morph($('plan'), rows.join(''));
}
// an empty box can be taught in, a filled one can be kept: never both, so the row stays short
const drawButtons = () => { const text = $('cmd').value.trim(); $('teach').hidden = !!text || !!(E.ways && E.ways.show); $('saveauto').hidden = !text; };
const planSoon = () => { clearTimeout(planTimer); drawButtons(); $('run').disabled = !$('cmd').value.trim(); planTimer = setTimeout(() => { drawPlan(); drawExamples(); }, 220); };
function drawComposer() { $('mode').value = E.set.mode; $('where').value = where; drawExamples(); drawGiven(); }
function drawExamples() { morph($('examples'), !E.tasks.length && !$('cmd').value.trim() && !(E.ways && E.ways.show) ? '<p>Write what you want in your own words, or try one of these.</p>' + EXAMPLES.map((n, i) => `<button type="button" data-i="${i}">${esc(n)}</button>`).join('') : ''); }
function drawGiven() { morph($('given'), given.map(d => `<li data-k="${d.id}">${esc(d.name)} <button type="button" data-drop="${d.id}" aria-label="Take ${esc(d.name)} away">\u00d7</button></li>`).join('')); }
async function runFromBox(text) {
  const src = (text || $('cmd').value).trim(); if (!src) return; $('cmd').value = ''; drawPlan();
  try { const r = await E.call('run', src, {where, tabId: fixedTab, interactive: true, files: given.map(d => d.id)}); given = []; drawGiven(); if (r && r.plan) show('saved'); return r; }
  catch (e) { $('cmd').value = src; drawPlan(); say(e.message); }
}
// one line that comes and goes: what went wrong with the last thing one pressed
let sayTimer = null; const say = text => { let p = $('said'); if (!p) { p = document.createElement('p'); p.id = 'said'; p.className = 'answer check'; p.setAttribute('role', 'status'); document.querySelector('main').prepend(p); } p.textContent = text; clearTimeout(sayTimer); sayTimer = setTimeout(() => p.remove(), 7000); };
const fileB64_ = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => no(new Error('The file could not be read')); r.readAsDataURL(file); });
const kindOf = name => /(?:^|[^a-z])(?:cv|resume|r\u00e9sum\u00e9|lebenslauf|curriculum)(?:[^a-z]|$)/i.test(name) ? 'cv' : /letter|s\u00f8knad|anschreiben/i.test(name) ? 'letter' : /diploma|vitnem\u00e5l|certificate|zeugnis/i.test(name) ? 'diploma' : 'other';
async function takeFiles(files) { const out = []; for (const f of files) try { const kind = kindOf(f.name), id = await E.call('addDoc', {name: f.name, type: f.type || 'application/octet-stream', kind, b64: await fileB64_(f)}); out.push({id, name: f.name, kind, file: f}); } catch (e) { say(f.name + ': ' + e.message); } return out; }

// ---------------------------------------------------------------- tasks
const STATE = {queued: 'Waiting its turn', running: 'Working', paused: 'Paused', waiting: 'Asks you', 'needs-you': 'Asks you', done: 'Done', failed: 'Not done', stopped: 'Stopped', interrupted: 'Put down'};
const DID = {click: 'Pressed', press: 'Pressed the key', type: 'Typed', select: 'Chose', choose: 'Chose', check: 'Ticked', uncheck: 'Unticked', open: 'Opened', goto: 'Opened', go: 'Opened', scroll: 'Scrolled', hover: 'Pointed at', doubleclick: 'Pressed twice', rightclick: 'Right-clicked', drag: 'Dragged', back: 'Went back', read: 'Read', write: 'Wrote', upload: 'Handed over', submit: 'Sent', close: 'Closed', remind: 'Reminded', clear: 'Emptied'};
const took = ms => ms < 1000 ? Math.max(1, Math.round(ms)) + ' ms' : ms < 60000 ? (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + ' s' : ms < 3600000 ? Math.floor(ms / 60000) + ' min ' + Math.round(ms % 60000 / 1000) + ' s' : Math.floor(ms / 3600000) + ' h ' + Math.round(ms % 3600000 / 60000) + ' min';
const q_ = s => `<b>\u201c${esc(String(s).replace(/\s+/g, ' ').trim().slice(0, 140))}\u201d</b>`;
const actSay = e => { const did = DID[e.what] || e.what[0].toUpperCase() + e.what.slice(1); return e.text && ['type', 'select', 'choose', 'write'].includes(e.what) ? `${did} ${q_(e.text)} ${e.what === 'type' ? 'into' : 'for'} ${q_(e.label || 'a field')}` : `${did} ${q_(e.label || e.kind || '')}${e.text ? ' ' + q_(e.text) : ''}`; };
const dayOf = ms => { const d = new Date(ms), n = new Date(), two = x => String(x).padStart(2, '0'), t = two(d.getHours()) + ':' + two(d.getMinutes()); return d.toDateString() === n.toDateString() ? t : d.toDateString() === new Date(n - 864e5).toDateString() ? 'yesterday ' + t : d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', ...(d.getFullYear() !== n.getFullYear() ? {year: 'numeric'} : {})}) + (n - d < 6 * 864e5 ? ' ' + t : ''); };
function logLines(t) {
  let was = t.started; return t.log.map((e, i) => { const ms = e.time - was; was = e.time; const id = `data-k="l${e.time}-${i}"`;
    if (e.t === 'act') return `<li ${id}><span class="ms">${took(ms)}</span><span class="t">${actSay(e)}${[e.question, e.guard && 'Guard: ' + e.guard, e.note].filter(Boolean).map(x => `<span class="r">${esc(x)}</span>`).join('')}${e.rule ? `<span class="r">${gbxWhy(e.rule)}</span>` : ''}</span></li>`;
    if (e.t === 'end') return ''; return `<li ${id} class="${e.t === 'step' ? 'step' : e.t === 'bad' || e.cls === 'bad' ? 'bad' : 'note'}"><span class="ms"></span><span class="t">${e.title ? esc(e.title) + ': ' : ''}${esc(e.text)}</span></li>`; }).join('');
}
const progress = p => p.times ? `Round ${p.round} of ${p.times}` : `${p.n} noted${p.max ? ' of ' + p.max : ''}, page ${p.page}${p.left ? ', ' + p.left + ' waiting' : ''}${p.skipped ? ', ' + p.skipped + ' skipped' : ''}`;
const stepLine = (s, i) => `<li data-k="s${i}" class="${s.state === 'todo' ? '' : s.state || ''} ${s.standing ? 'rule' : ''}"><span class="dot"></span><span class="what">${esc(s.text)}</span>${s.type === 'unknown' ? '<span class="src">I did not understand this. Say it another way.</span>' : ''}${s.progress ? `<span class="src">${progress(s.progress)}</span>` : ''}${(s.subs || []).length > 1 ? `<ol class="subs lines">${s.subs.map((x, j) => `<li data-k="u${j}" class="${x.state === 'todo' ? '' : x.state || ''}"><span class="dot"></span><span class="what">${esc(x.text)}</span></li>`).join('')}</ol>` : ''}</li>`;

// what it needs from the person: a yes, a choice, answers, or a hand on the page
const btn = (a, name, c = '') => `<button type="button" class="${c}" data-act="${a}">${esc(name)}</button>`;
const optSaid = o => String(o.text || o.label || o), pills = f => { const l = f.options || []; return l.length > 0 && (f.kind === 'checks' || l.length < 12) && l.every(o => optSaid(o).length < 90); };
const field = (f, i) => { const id = `data-field="${i}" data-keep`, opts = f.options || []; if (pills(f)) return `<fieldset class="pick" data-field="${i}"${f.kind === 'checks' ? ' data-many' : ''}><legend>${esc(f.q)}${f.why ? ` <small>${esc(f.why)}</small>` : ''}</legend><div>${opts.map(o => `<button type="button" data-pick data-keep aria-pressed="false">${esc(optSaid(o))}</button>`).join('')}</div></fieldset>`; return `<label>${esc(f.q)}${f.why ? ` <small>${esc(f.why)}</small>` : ''}${opts.length ? `<select ${id}><option value=""></option>${opts.map(o => `<option>${esc(o.text || o.label || o)}</option>`).join('')}</select>` : f.kind === 'area' ? `<textarea ${id} rows="3"></textarea>` : `<input ${id} type="${f.part ? 'password' : /^(?:date|number|email|tel)$/.test(f.type) ? f.type : 'text'}">`}</label>`; };
function askBox(t) {
  if (t.ask) return `<div class="ask"><p>May I ${esc(t.ask.text[0].toLowerCase() + t.ask.text.slice(1))}?</p>${t.ask.why || t.ask.detail ? `<p class="more">${esc([t.ask.why, t.ask.detail].filter(Boolean).join('. '))}</p>` : ''}<div class="tools">${btn('once', 'Yes', 'main')}${btn('always', 'Yes, for this whole task')}${btn('deny', 'No, stop', 'danger')}</div>${GBX_ACTS[t.ask.cat] ? `<div class="tools"><button type="button" class="plain" data-act="never" data-cat="${t.ask.cat}">Never ask me about this again</button></div>` : ''}</div>`;
  const c = t.choice; if (c) return `<div class="ask" data-k="ask${(c.fields || []).map(f => f.q).join('|').length}-${[...(c.fields || []).map(f => f.q).join('|') + c.title].reduce((n, x) => (n * 31 + x.charCodeAt(0)) % 1e9, 7)}"><p>${esc(c.title)}</p>${c.about || c.detail ? `<p class="more">${esc([c.about, c.detail].filter(Boolean).join('. '))}</p>` : ''}${c.sheet && c.sheet.length ? `<dl>${c.sheet.map(x => `<dt>${esc(x.q)}</dt><dd>${esc([].concat(x.v).join(', '))}</dd>`).join('')}</dl>` : ''}${c.files ? `<div class="tools">${Object.values(c.files).filter(Boolean).map(f => `<button type="button" data-file="${esc(f.id)}">${esc(f.name)}</button>`).join('')}</div>` : ''}
    ${c.fields ? c.fields.map(field).join('') + '<label class="check"><input type="checkbox" data-keepall data-keep checked> <span>Remember my answers</span></label>' : ''}<div class="tools ${c.options.some(o => o.length > 26) || c.options.length > 4 ? 'stack' : ''}">${c.options.map((o, i) => `<button type="button" class="${i || !c.fields ? '' : 'main'}" data-act="${c.fields && !i ? 'answers' : 'choose'}" data-name="${esc(o)}">${esc(o)}</button>`).join('')}${c.fields ? '' : btn('stop', 'None of these, stop', 'danger')}</div></div>`;
  if (t.need) return `<div class="ask"><p>${esc(t.need[0].toUpperCase() + t.need.slice(1))}.</p><div class="tools">${btn('resume', 'Continue', 'main')}${btn('stop', 'Stop', 'danger')}</div></div>`;
  return '';
}
const pictures = new Map();  // a picture is fetched once and kept: it is far too big to be sent with every change
const picture = (t, o) => { const k = t.id + o.img; if (!pictures.has(k)) { pictures.set(k, ''); E.call('image', t.id, o.img).then(src => { pictures.set(k, src); drawTasks(); }).catch(() => {}); } return pictures.get(k) ? `src="${pictures.get(k)}"` : ''; };
const output = (t, o, i) => o.img ? `<img data-k="o${i}" class="shot" ${picture(t, o)} alt="${esc(o.title)}">` : `<div data-k="o${i}" class="answer ${/^(?:Please check|Not done)$/.test(o.title) ? 'check' : ''}">${o.title && t.outputs.length + t.steps.length > 1 || /^(?:Please check|Not done)$/.test(o.title) ? `<b>${esc(o.title)}</b>` : ''}${esc(String(o.text).slice(0, 8000))}${o.note ? `<span class="note">\n${esc(o.note)}</span>` : ''}${o.file ? `<div class="tools"><button type="button" data-file="${esc(o.file.id)}">Save ${esc(o.file.name)}</button></div>` : ''}</div>`;
function taskBody(t) {
  const live = !t.ended && !t.old, last = [...t.log].reverse().find(e => e.t === 'act'), acts = t.log.filter(e => e.t === 'act').length;
  return `${t.steps.length > 1 || t.steps.some(s => (s.subs || []).length > 1 || s.progress) ? `<ol class="steps lines">${t.steps.map(stepLine).join('')}</ol>` : ''}
    ${live && last && t.status === 'running' ? `<div class="now">${actSay(last)}</div>` : ''}${askBox(t)}
    ${t.ended && t.why && !/^Finished\.?$/.test(t.why) && !t.outputs.some(o => o.title === 'Not done') ? `<p class="why">${esc(t.why.replace(/\.$/, ''))}.</p>` : ''}
    ${t.outputs.map((o, i) => output(t, o, i)).join('')}
    <div class="tools">${live && t.status === 'paused' ? btn('go', t.mode === 'step' ? 'Next step' : 'Continue', 'main') : ''}${live && t.status === 'running' ? btn('pause', 'Pause') : ''}${live ? (t.choice || t.need || t.ask ? '' : btn('stop', 'Stop', 'danger')) + (t._tab && !t._tab.active ? btn('focus', 'Show me the page') : '')
      : (t.resumable ? btn('takeup', 'Go on where it stopped', 'main') : '') + btn('again', 'Run again') + btn('edit', 'Change it') + (t.status === 'failed' && t.text && t.text.length < 300 ? btn('teach', 'Show how it is done') : '') + (t.outputs.some(o => !o.img) ? btn('copy', 'Copy') : '') + (t.rowsN ? btn('csv', 'Save as a table') : '') + btn('remove', 'Remove')}</div>
    ${t.log.length ? `<details class="more" data-k="more"><summary>${acts ? acts + (acts === 1 ? ' action' : ' actions') + (t.ended ? ' in ' + took(t.ended - t.started) : '') : 'What it did'}</summary><ol class="log">${logLines(t)}</ol>${live ? '' : `<div class="tools">${btn('report', 'Save this as a report')}</div>`}</details>` : ''}`;
}
const stateOf = t => t.ended ? STATE[t.status] || t.status : t.status === 'running' ? `Working <span class="clock" data-since="${t.started}">${took(Date.now() - t.started)}</span>` : STATE[t.status] || t.status;
const taskCard = t => `<article class="task ${t.status} ${t.ended || t.old ? '' : 'live'}" data-k="${t.id}" data-id="${t.id}"><div class="thead"><b>${esc(t.name)}</b><span class="state">${stateOf(t)}</span></div>${taskBody(t)}</article>`;
const pastRow = t => `<details class="past" data-k="p${t.id}"><summary><b>${esc(t.name)}</b><span class="state ${t.status}">${t.status === 'done' ? dayOf(t.ended || t.started) : STATE[t.status]}</span></summary><article class="task ${t.status}" data-id="${t.id}">${taskBody(t)}</article></details>`;
async function drawTasks() {
  const tabs = await chrome.tabs.query({}).catch(() => []); E.tasks.forEach(t => { t._tab = tabs.find(x => x.id === t.tabId) || null; });
  const live = E.tasks.filter(t => !t.ended && !t.old), rest = E.tasks.filter(t => t.ended || t.old), now = live.length ? live : rest.slice(0, 1), old = live.length ? rest : rest.slice(1);
  morph($('tasks'), now.map(taskCard).join('') + (old.length ? `<div class="old" data-k="old"><h2>Earlier</h2>${old.slice(0, more).map(pastRow).join('')}${old.length > more ? '<div class="tools"><button type="button" class="plain" data-more>Show more</button></div>' : ''}</div>` : ''));
  document.querySelectorAll('#tasks .live .log').forEach(l => { if (l.scrollHeight - l.scrollTop - l.clientHeight < 160) l.scrollTop = l.scrollHeight; }); drawExamples();
}
let more = 12;
setInterval(() => document.querySelectorAll('.clock').forEach(c => { c.textContent = took(Date.now() - c.dataset.since); }), 500);

const save = (name, body, type = 'text/html') => { const a = document.createElement('a'); a.href = URL.createObjectURL(body instanceof Blob ? body : new Blob([body], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const saveFile = async id => { const f = await E.call('fileData', id); if (!f) return say('This file is no longer kept'); const b = atob(f.b64); save(f.name, new Blob([Uint8Array.from(b, c => c.charCodeAt(0))], {type: f.type})); };
let goSoon = 0;
document.addEventListener('click', e => {
  const pk = e.target.closest('[data-pick]'); if (pk) { const set = pk.closest('.pick'), ask = set.closest('.ask'), many = set.dataset.many !== undefined, on = pk.getAttribute('aria-pressed') !== 'true'; if (!many) set.querySelectorAll('[data-pick]').forEach(b => b.setAttribute('aria-pressed', 'false')); pk.setAttribute('aria-pressed', String(on || !many)); clearTimeout(goSoon);
    const all = [...ask.querySelectorAll('[data-field]')], go = ask.querySelector('[data-act=answers]'); if (go && all.every(x => x.matches('.pick') && x.dataset.many === undefined && x.querySelector('[aria-pressed=true]'))) goSoon = setTimeout(() => { if (go.isConnected) go.click(); }, all.length > 1 ? 700 : 250); return; }
  const file = e.target.closest('[data-file]'); if (file) return saveFile(file.dataset.file); if (e.target.closest('[data-more]')) { more += 40; return drawTasks(); }
  const b = e.target.closest('[data-act]'), box = b && b.closest('[data-id]'), t = box && E.tasks.find(x => x.id === box.dataset.id); if (!t) return; const a = b.dataset.act, ask = b.closest('.ask');
  if (['once', 'always', 'deny'].includes(a)) E.call('answer', t.id, a);
  else if (a === 'never') { E.call('set', {grid: {...E.set.grid, [b.dataset.cat]: 'allow'}}); E.call('answer', t.id, 'always'); }
  else if (a === 'choose') E.call('choose', t.id, b.dataset.name);
  else if (a === 'answers') { const keep = ask.querySelector('[data-keepall]').checked; E.call('choose', t.id, {answers: t.choice.fields.map((f, i) => ({q: f.q, key: f.key, part: f.part, a: valueOf(ask, i), keep}))}); }
  else if (a === 'resume' || a === 'stop' || a === 'remove') E.call(a, t.id);
  else if (a === 'pause' || a === 'go') E.call('pause', t.id, a === 'pause');
  else if (a === 'takeup') E.call('takeUp', t.id);
  else if (a === 'csv') E.call('csv', t.id).then(x => save('table ' + new Date().toISOString().slice(0, 10) + '.csv', x, 'text/csv'));
  else if (a === 'again') { show('tasks'); runFromBox(t.text); }
  else if (a === 'teach') teach(t.text);
  else if (a === 'edit') { $('cmd').value = t.text; show('tasks'); drawPlan(); $('cmd').focus(); }
  else if (a === 'focus' && t._tab) { chrome.tabs.update(t._tab.id, {active: true}); chrome.windows.update(t._tab.windowId, {focused: true}); }
  else if (a === 'copy') navigator.clipboard.writeText(t.outputs.filter(o => !o.img).map(o => o.text).join('\n\n'));
  else if (a === 'report') E.call('report', t.id).then(x => save('task ' + new Date(t.started).toISOString().replace(/[:T]/g, '-').slice(0, 19) + '.html', x));
});

// ---------------------------------------------------------------- taught: the person does the task once, the agent writes the steps down (ways.js)
function drawLesson() {
  const w = E.ways && E.ways.show; drawButtons(); if (!w) return morph($('lesson'), '');
  morph($('lesson'), `<article class="task live" data-k="lesson"><div class="thead"><b>Do it once yourself, I am watching</b><span class="state">${w.steps.length ? w.steps.length + (w.steps.length === 1 ? ' step' : ' steps') : esc(w.host)}</span></div>
    ${w.steps.length ? `<ol class="lines shown">${w.steps.map((s, i) => `<li data-k="w${i}" class="done"><span class="dot"></span><span class="what">${esc(s)}</span></li>`).join('')}</ol>` : '<p class="hint">Go to the page and do the task the way you always do. Each step shows up here. Passwords are never written down.</p>'}
    <label>What would you say to have this done?<input id="lessonname" data-keep placeholder="Add Ada Berg to my contacts"></label>
    <div class="tools"><button type="button" class="main" data-lesson="showDone">I am done</button><button type="button" data-lesson="showStop">Cancel</button></div></article>`);
  const l = document.querySelector('.shown'); if (l) l.scrollTop = l.scrollHeight;
}
const teach = async (text = '') => { try { await E.call('showStart', fixedTab); show('tasks'); drawPlan(); setTimeout(() => { const i = $('lessonname'); if (i && text) i.value = text; }, 200); } catch (e) { say(e.message); } };
$('teach').onclick = () => teach();
$('lesson').addEventListener('click', async e => {
  const b = e.target.closest('[data-lesson]'); if (!b) return; const name = $('lessonname').value.trim();
  if (b.dataset.lesson === 'showDone' && !name && !$('lessonname').dataset.asked) { $('lessonname').dataset.asked = '1'; $('lessonname').placeholder = 'Write the sentence you would use'; return $('lessonname').focus(); }
  try { await E.call(b.dataset.lesson, name); if (b.dataset.lesson === 'showDone') { show('saved'); say('Learned. Write it like that, also with another name, day or number in it, and I do it.'); } } catch (x) { say(x.message); }
});
$('lesson').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'lessonname' && e.target.value.trim()) { e.preventDefault(); $('lesson').querySelector('[data-lesson=showDone]').click(); } });

// ---------------------------------------------------------------- shell
function show(v) {
  view = v; document.querySelectorAll('.views button').forEach(b => b.setAttribute('aria-selected', b.dataset.view === (v === 'browser' ? 'settings' : v)));
  document.querySelectorAll('.view').forEach(x => { x.hidden = x.id !== 'view-' + v; }); if (VIEWS[v]) VIEWS[v]();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) show(b.dataset.view); });
$('mode').onchange = () => setting({mode: $('mode').value}); $('where').onchange = () => { where = $('where').value; };
const setting = patch => { Object.assign(E.set, patch); drawComposer(); drawRail(); if (view === 'settings') VIEWS.settings(); return E.call('set', patch); };
$('cmd').addEventListener('input', planSoon);
$('cmd').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); runFromBox(); } });
$('composer').onsubmit = e => { e.preventDefault(); runFromBox(); };
$('saveauto').onclick = () => { const text = $('cmd').value.trim(); if (!text) return $('cmd').focus(); E.call('addAuto', text).then(() => { $('cmd').value = ''; drawPlan(); show('saved'); }); };
$('addfile').onclick = () => $('file').click();
$('file').onchange = async () => { const l = await takeFiles([...$('file').files]); $('file').value = ''; given.push(...l); drawGiven(); };
$('composer').addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
$('composer').addEventListener('drop', async e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); given.push(...await takeFiles([...e.dataTransfer.files])); drawGiven(); });
$('given').onclick = e => { const b = e.target.closest('[data-drop]'); if (b) { given = given.filter(d => d.id !== b.dataset.drop); E.call('delDoc', b.dataset.drop); drawGiven(); } };
// on a profile page and on a page with surveys: the order one would write there, as a button that runs it
const QUICK = [[/profil|account|konto|my.?page|min.?side/i, 'Learn my profile from this page'], [/survey|unders(?:\u00f8|%C3%B8|o)k|umfrage|encuesta|questionnaire|quiz|mobrog|lifepoints|confirmit|decipher/i, 'Start a survey and answer it until it is finished']];
async function drawQuick() { const [tab] = await chrome.tabs.query({active: true, lastFocusedWindow: true}).catch(() => []), s = tab ? (tab.title || '') + ' ' + (tab.url || '') : ''; morph($('quick'), QUICK.map(([rx, n], i) => rx.test(s) ? `<button type="button" data-q="${i}">${esc(n)}</button>` : '').join('')); }
$('quick').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) { $('cmd').value = QUICK[+b.dataset.q][1]; drawPlan(); $('composer').requestSubmit(); } });
chrome.tabs.onActivated.addListener(drawQuick); chrome.tabs.onUpdated.addListener((id, c) => { if (c.title || c.url || c.status === 'complete') drawQuick(); }); drawQuick();
$('examples').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { $('cmd').value = EXAMPLES[+b.dataset.i]; drawPlan(); drawExamples(); $('cmd').focus(); } });
function look() { const r = document.documentElement; if (E.set.look && E.set.look !== 'auto') r.dataset.look = E.set.look; else delete r.dataset.look; if (E.set.size && E.set.size !== 'normal') r.dataset.size = E.set.size; else delete r.dataset.size; document.body.classList.toggle('norules', E.set.showRules === false); }
function news() { const n = (VIEWS.count ? VIEWS.count() : 0), b = $('news'); b.hidden = !n; b.textContent = n || ''; }
E.listeners.add(m => { look(); drawTasks(); news(); if (m.ways) drawLesson(); if (m.set) { drawRail(); drawComposer(); } if (view !== 'tasks' && VIEWS[view] && (view !== 'settings' || m.set) && (view !== 'memory' || m.facts || m.docs || m.likes || m.rules !== undefined)) VIEWS[view](); });
chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.title || ch.url) { if (view === 'browser') VIEWS.browser(); else if (E.tasks.some(t => !t.ended && t.tabId === id)) drawTasks(); } });
