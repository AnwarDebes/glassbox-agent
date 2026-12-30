// The service around the engine: it is what lets the agent work alone, for years.
//   - unfinished work is taken up again after a crash, a restart or an update, from the last saved point
//   - planned work (E.plans) starts on time, or as soon as the computer is on again; a failed run is tried again later
//   - what the person should see lands in the inbox (E.inbox), with a notification; a question never holds up other work
//   - a site that refuses is left alone for a while; a task that shows no sign of life is started again
//   - the panel is only a window onto this: it connects, is sent what has changed, and asks by name (API below)
const MIN = 60000, HOUR = 60 * MIN, KEEP = {inbox: 200, troubles: 60, history: 30}, AT_ONCE = 3;
Object.assign(E, {plans: [], inbox: [], sites: {}, troubles: [], up: false});
Object.assign(E.set, {notify: true, ...E.set});
const liveTasks = () => E.tasks.filter(t => !t.ended && !t.old);
const clockOf = ms => { const d = new Date(ms); return d.toDateString() === new Date().toDateString() ? pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : gbxWhenSay({kind: 'once', at: ms}).toLowerCase().replace(/^\w/, c => c.toUpperCase()); };
// Other parts (papers, jobs) join in here: what they load, back up, restore, forget, tidy away and do on the clock.
const HOOKS = {load: [], backup: [], restore: [], forget: [], tidy: [], tick: []};
E.hook = (when, f) => { HOOKS[when].push(f); };
E.forgetAll = async () => { const n = E.forget(null); for (const f of HOOKS.forget) await f(); return n; };
const storeKeep = {plans: 'plans', inbox: 'inbox', sites: 'sites', troubles: 'troubles'};
E.keep = part => { E.touch(part); return E.write({[storeKeep[part]]: E[part]}); };

// ---------------------------------------------------------------- trouble is written down, never swallowed
E.trouble = (where, e) => {
  const text = String((e && (e.stack || e.message)) || e).slice(0, 400), last = E.troubles[0];
  if (last && last.where === where && last.text === text) { last.n = (last.n || 1) + 1; last.at = Date.now(); } else E.troubles.unshift({at: Date.now(), where, text, n: 1});
  E.troubles.length = Math.min(E.troubles.length, KEEP.troubles); E.touch('troubles');
  chrome.storage.local.set({troubles: E.troubles}).catch(() => {});  // not through E.write: that is what may have failed
};
self.addEventListener('unhandledrejection', ev => { E.trouble('background', ev.reason); ev.preventDefault(); });
self.addEventListener('error', ev => E.trouble('background', ev.error || ev.message));

// ---------------------------------------------------------------- the inbox and notifications
E.tell = m => {
  const old = m.key ? E.inbox.find(x => x.key === m.key) : null, x = old || {id: newId('m')}, {loud, ...rest} = m;
  Object.assign(x, rest, {n: old && !old.seen ? (old.n || 1) + 1 : 1, at: Date.now(), seen: false});
  E.inbox = [x, ...E.inbox.filter(y => y !== x)].slice(0, KEEP.inbox); E.keep('inbox');
  if (loud !== false) notify('m:' + x.id, x.title, String(x.text || '').slice(0, 220));
  return x;
};
function notify(id, title, message, buttons) {
  if (!E.set.notify || !chrome.notifications) return;
  chrome.notifications.create(id, {type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title: title.slice(0, 90), message: message || ' ', ...(buttons ? {buttons, requireInteraction: true} : {})}, () => void chrome.runtime.lastError);
}
// What a task is waiting for, in one line: the same words in the panel, the inbox and the notification.
E.asking = t => t.ended ? null : t.ask ? {kind: 'ask', text: 'May I: ' + t.ask.text + '?'} : t.choice ? {kind: 'choice', text: t.choice.title} : t.need ? {kind: 'need', text: t.need[0].toUpperCase() + t.need.slice(1) + '.'} : null;
const seenPanels = () => [...ports].some(p => p.shown);
function questions() {
  let n = E.inbox.filter(x => !x.seen).length;
  for (const t of E.tasks) { const q = E.asking(t);
    if (q) { n++; if (t._told !== q.text && !seenPanels()) { t._told = q.text; notify('ask:' + t.id, t.name, q.text, q.kind === 'ask' ? [{title: 'Yes'}, {title: 'No, stop'}] : q.kind === 'need' ? [{title: 'Continue'}, {title: 'Stop'}] : undefined); } }
    else if (t._told) { t._told = ''; chrome.notifications.clear('ask:' + t.id, () => void chrome.runtime.lastError); } }
  n += (E.apps || []).filter(a => a.status === 'ready' || a.status === 'question').length;
  chrome.action.setBadgeText({text: n ? String(n) : ''}).catch(() => {}); chrome.action.setBadgeBackgroundColor({color: '#0d6b5a'}).catch(() => {});
}
async function openPanel() {
  const w = await chrome.windows.getLastFocused().catch(() => null);
  try { await chrome.sidePanel.open({windowId: w.id}); } catch (e) { chrome.tabs.create({url: chrome.runtime.getURL('panel/panel.html')}).catch(() => chrome.windows.create({url: chrome.runtime.getURL('panel/panel.html')})); }
}
if (chrome.notifications) {
  chrome.notifications.onClicked.addListener(id => { openPanel(); chrome.notifications.clear(id); });
  chrome.notifications.onButtonClicked.addListener(async (id, i) => { await E.ready; const t = id.startsWith('ask:') && E.task(id.slice(4)); if (!t) return;
    if (t.ask) E.answer(t, i ? 'deny' : 'once'); else if (i) E.stop(t); else if (t.need) E.resume(t); });
}

// ---------------------------------------------------------------- planned work
E.addPlan = (text, when, o = {}) => {
  const p = {id: newId('p'), name: o.name || text.split('\n')[0].slice(0, 60), text, when, next: gbxNext(when, Date.now()), last: 0, on: true, made: Date.now(), runs: 0, fails: 0, tries: 0, hash: '', history: [], mem: {}, url: o.url || ''};
  E.plans.unshift(p); E.keep('plans'); alarms(); return p;
};
E.setPlan = (id, patch) => { const p = E.plans.find(x => x.id === id); if (!p) return; Object.assign(p, patch); if (patch.on || patch.when) { p.tries = 0; p.next = gbxNext(p.when, Date.now()); } E.keep('plans'); alarms(); };
E.delPlan = id => { E.plans = E.plans.filter(p => p.id !== id); E.keep('plans'); alarms(); };
E.runPlan = (p, late = 0) => {
  const now = Date.now();
  if (E.tasks.some(t => t.plan === p.id && !t.ended)) { p.next = gbxNext(p.when, now); E.keep('plans'); return null; }  // the last run is still at it
  p.last = now; p.runs++; p.next = gbxNext(p.when, now); if (!p.next) p.on = false;
  E.keep('plans'); alarms();
  const t = E.create(p.text, {auto: true, plan: p.id, where: 'new', name: p.name, at: p.url, timeout: Math.max(8, E.set.timeout)});
  if (late > 10 * MIN) E.log(t, {t: 'note', text: 'Planned for ' + clockOf(now - late) + '. It starts now, because the browser was closed then.'});
  E.start(t).catch(e => E.trouble('plan ' + p.name, e));
  return t;
};
const hashOf = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
function planEnded(p, t) {
  const now = Date.now(), said = t.outputs.filter(o => !o.img).map(o => o.text).join('\n\n'), ok = t.status === 'done';
  p.history = [{at: now, ok, why: ok ? '' : t.why, count: t.count}, ...p.history].slice(0, KEEP.history);
  if (ok) { p.fails = p.tries = 0; const h = said ? hashOf(said) : '';
    if (said && !t.quiet) E.tell({key: 'plan:' + p.id, kind: 'result', title: p.name, text: said.slice(0, 8000), taskId: t.id, planId: p.id, same: h === p.hash, loud: h !== p.hash});  // the same answer as last time is no news
    p.hash = h || p.hash; }
  else if (t.status === 'failed') { p.fails++; p.tries++; p.since = p.fails === 1 ? now : p.since || now;
    if (p.tries <= 3) { const retry = now + [5, 30, 120][p.tries - 1] * MIN; if (!p.next || retry < p.next) { p.next = retry; p.on = true; } }
    else { p.tries = 0; E.tell({key: 'plan:' + p.id, kind: 'trouble', title: 'Not done: ' + p.name, text: t.why + (p.fails > 4 ? '. It has not worked since ' + clockOf(p.since) : '') + '.' + (p.next ? ' I try again ' + clockOf(p.next) + '.' : ''), taskId: t.id, planId: p.id, loud: p.fails < 12 || p.fails % 28 < 4}); } }
  E.keep('plans'); alarms();
}
E.onEnd = t => {
  const p = t.plan && E.plans.find(x => x.id === t.plan);
  if (p) planEnded(p, t);
  else if (!seenPanels() && t.status !== 'stopped' && t.ended - t.started > 20000) { const out = t.outputs.filter(o => !o.img).map(o => o.text).join('\n\n');  // the person is elsewhere: tell them it is done
    E.tell({key: 'task:' + t.id, kind: t.status === 'done' ? 'result' : 'trouble', title: (t.status === 'done' ? 'Done: ' : 'Not finished: ') + t.name, text: (t.status === 'done' ? out : t.why).slice(0, 8000), taskId: t.id}); }
  alarms(); setTimeout(tick, 50);
};

// ---------------------------------------------------------------- sites that refuse are left alone, longer each time
E.refused = (host, why) => { const s = E.sites[host] || {n: 0}; s.n = Date.now() - (s.at || 0) > 7 * 24 * HOUR ? 1 : s.n + 1; s.at = Date.now(); s.why = why; s.until = s.at + [15 * MIN, HOUR, 6 * HOUR, 24 * HOUR][Math.min(3, s.n - 1)]; E.sites[host] = s; E.keep('sites'); return s; };
E.resting = host => { const s = E.sites[host]; return s && s.until > Date.now() ? s : null; };

// ---------------------------------------------------------------- the clock
let lastTick = Date.now(), ticking = false;
async function tick() {
  if (!E.up || ticking) return; ticking = true;
  try {
    const now = Date.now();
    if (now - lastTick > 3 * MIN) E.tasks.forEach(t => { t.beat = now; });  // the computer was asleep: nobody could give a sign of life
    lastTick = now;
    if (liveTasks().length) chrome.runtime.getPlatformInfo(() => void chrome.runtime.lastError);  // keeps the worker from being put to sleep in the middle of something
    const due = E.plans.filter(p => p.on && p.next && p.next <= now).sort((a, b) => a.next - b.next);
    if (due.length && navigator.onLine !== false) for (const p of due) { if (E.tasks.filter(t => t.auto && !t.ended && !['needs-you', 'waiting', 'paused'].includes(t.status)).length >= AT_ONCE) break; E.runPlan(p, now - p.next); }
    // parts of a task that could not be done then: their next try is due
    if (navigator.onLine !== false) for (const t of [...E.tasks]) if (t.ended && t.again && t.again <= now && !t.stopAsked) { t.again = 0; t.i = t.steps.length; E.takeUp(t).catch(e => E.trouble('second try', e)); }
    for (const t of liveTasks()) if (t.status === 'running' && t.begun && now - Math.max(t.beat || 0, t.begun) > 5 * MIN) revive(t);
    for (const f of HOOKS.tick) await f(now);
    if (now - (E._tidied || 0) > 6 * HOUR) { E._tidied = now; tidy(now); }
  } catch (e) { E.trouble('clock', e); }
  ticking = false;
}
function alarms() {  // a wake-up twice a minute while there is work, once an hour otherwise, and one at the time of the next plan
  if (!chrome.alarms) return;
  const every = liveTasks().length ? 0.5 : 60, next = Math.min(...E.plans.filter(p => p.on && p.next).map(p => p.next), ...E.tasks.filter(t => t.ended && t.again).map(t => t.again), Infinity);
  if (alarms.every !== every) { alarms.every = every; chrome.alarms.create('beat', {periodInMinutes: every, delayInMinutes: every}); }
  if (next < Infinity) chrome.alarms.create('plan', {when: Math.max(Date.now() + 1000, next)}); else chrome.alarms.clear('plan');
}
if (chrome.alarms) chrome.alarms.onAlarm.addListener(() => { E.ready.then(tick); });
E.onStart = () => { if (E.up) alarms(); };  // from its first second a task has somebody who wakes the worker, should that be thrown out in the middle
setInterval(() => { if (E.up) tick(); }, 20000);
chrome.runtime.onStartup.addListener(() => {});  // being listened for is what starts this file together with the browser
chrome.runtime.onInstalled.addListener(() => {});

// No log line, no page call, nothing for five minutes: the old worker is cut loose and the task goes on from what was saved.
function revive(t) {
  E.trouble('task ' + t.name, 'no sign of life for five minutes at: ' + ((t.steps[t.i] || {}).text || ''));
  const fresh = {...t, steps: JSON.parse(JSON.stringify(t.steps)), log: [...t.log], lives: (t.lives || 0) + 1, ask: null, choice: null, need: '', begun: 0, resume: null};
  t.gone = true; t.stopAsked = true; if (t.resume) t.resume();
  E.tasks[E.tasks.indexOf(t)] = fresh; fresh.beat = Date.now();
  if (fresh.lives > 3) { fresh.begun = 1; return endTask(fresh, 'failed', 'It got stuck several times at the same place: ' + ((t.steps[t.i] || {}).text || '')); }
  E.log(fresh, {t: 'note', text: 'Nothing happened for five minutes, so this is started again from the last saved point.'});
  E.takeUp(fresh).catch(e => E.trouble('restart', e));
}
// A survey cannot be opened a second time: its address is good for one visit. One that was cut off goes on only when its page still stands there untouched.
async function surveyCut(t) {
  const said = String(t.text || (t.steps[0] || {}).src || ''); if (!(t.forPay || (E.goOn && E.goOn(said)) || (E.paysFor && E.paysFor(t.url || '', '')))) return false;
  const tab = t.tabId ? await chrome.tabs.get(t.tabId).catch(() => null) : null; return !tab || (t.taken || 0) > 0 || hostOf(tab.url || '') !== hostOf(t.url || tab.url || '');
}
// After a crash or a restart: everything that was running runs again. What keeps breaking at one place is left for the person.
async function comeBack(t) {
  if (await surveyCut(t)) { (t.steps[t.i] || {}).state = 'failed'; t.begun = 1; return endTask(t, 'stopped', 'The browser was closed in the middle of this survey. A survey cannot be opened a second time, so start a new one from your list'); }
  t.backs = (t.backs || []).filter(x => Date.now() - x.at < 2 * HOUR);
  if (t.backs.filter(x => x.count === t.count).length >= 4 && !mayWait(t) && t.i < t.steps.length - 1) { const s = t.steps[t.i]; s.state = 'failed'; t.i++; t.backs = []; E.log(t, {t: 'note', text: 'It was cut off four times at \u201c' + s.text + '\u201d, so I go on with the next step.'}); }
  else if (t.backs.filter(x => x.count === t.count).length >= 4 && !mayWait(t)) { t.begun = 1; const why = 'It was cut off four times at the same place: ' + ((t.steps[t.i] || {}).text || t.name); (t.steps[t.i] || {}).state = 'failed'; return endTask(t, 'failed', why); }
  else if (t.backs.filter(x => x.count === t.count).length >= 4) { E.tell({key: 'task:' + t.id, kind: 'trouble', title: 'Put down: ' + t.name, text: 'It was cut off four times at the same place, so it waits for you to continue it.', taskId: t.id}); return; }
  t.backs.push({at: Date.now(), count: t.count});
  E.takeUp(t).catch(e => E.trouble('coming back', e));
}
async function tidy(now) {
  E.plans = E.plans.filter(p => p.on || p.when.kind !== 'once' || now - p.last < 7 * 24 * HOUR); E.keep('plans');
  for (const h in E.sites) if (now - E.sites[h].at > 30 * 24 * HOUR) delete E.sites[h]; E.keep('sites');
  E.inbox = E.inbox.filter(x => !x.seen || now - x.at < 60 * 24 * HOUR); E.keep('inbox');
  const all = await chrome.storage.local.get(null), alive = new Set(E.tasks.filter(t => !t.ended || t.resumable).map(t => 'run:' + t.id));  // saved runs nobody owns any more
  const files = new Set(E.tasks.flatMap(t => t.outputs).map(o => o.file && o.file.id).filter(Boolean)); for (const f of HOOKS.tidy) (await f(now) || []).forEach(id => files.add(id));  // the papers that still belong to something
  const stale = Object.keys(all).filter(k => (k.startsWith('run:') && !alive.has(k)) || (k.startsWith('file:') && !files.has(k.slice(5)) && now - (all[k].at || 0) > 24 * HOUR)); if (stale.length) await chrome.storage.local.remove(stale);
}

// ---------------------------------------------------------------- the panel
const ports = new Set();
const viewStep = ({st, ...s}) => s.secret ? {...s, value: ''} : s;
E.view = t => ({id: t.id, name: t.name, text: t.text, status: t.status, why: t.why, started: t.started, ended: t.ended, old: !!t.old, auto: !!t.auto, plan: t.plan, count: t.count, mode: t.mode, perm: lim(t).perm, resumable: !!t.resumable, tabId: t.tabId, need: t.need,
  ask: t.ask ? {cat: t.ask.cat, text: t.ask.text, label: t.ask.label, why: t.ask.why, detail: t.ask.detail} : null, choice: t.choice ? (({done, ...c}) => c)(t.choice) : null, rowsN: (t.rows || []).length,
  steps: t.steps.map(viewStep), outputs: t.outputs.map((o, i) => o.img ? {title: o.title, img: i + 1} : {title: o.title, text: String(o.text).slice(0, 8000), file: o.file, note: o.note}), log: t.log.slice(-150)});
const PARTS = {set: () => E.set, rules: () => E.rules, autos: () => E.autos, plans: () => E.plans.map(({mem, history, ...p}) => ({...p, say: gbxWhenSay(p.when), history: history.slice(0, 5)})), inbox: () => E.inbox, troubles: () => E.troubles,
  facts: () => E.facts.map(f => f.secret ? {...f, value: ''} : f)};
const BIG = {};  // parts that are only sent when their number in E.rev has moved, because comparing them would cost more than sending
E.part = (name, f, big) => { (big ? BIG : PARTS)[name] = f; };
function send(port) {
  const m = {t: 'state'}, was = port.was || (port.was = {parts: {}, tasks: new Map(), rev: {}});
  for (const k in PARTS) { const s = JSON.stringify(PARTS[k]() || null); if (was.parts[k] !== s) { was.parts[k] = s; m[k] = JSON.parse(s); } }
  for (const k in BIG) if (was.rev[k] !== (E.rev[k] || 0)) { was.rev[k] = E.rev[k] || 0; m[k] = BIG[k](); }
  m.order = E.tasks.map(t => t.id); m.tasks = [];
  for (const t of E.tasks) { const sig = t.ended ? [t.status, t.ended, t.log.length, t.outputs.length, !!t.resumable].join() : ''; if (sig && was.tasks.get(t.id) === sig) continue; was.tasks.set(t.id, sig); m.tasks.push(E.view(t)); }
  try { port.postMessage(m); } catch (e) { ports.delete(port); }
}
E.listeners.add(() => { ports.forEach(send); questions(); });
// The readers of sentences are made ready while the panel opens: the very first sentence would else take a moment longer than all the others.
let warmed = false; const warm = () => { if (warmed) return; warmed = true; setTimeout(() => { for (const q of ['Click the Contact link', 'Delete the mail from Tom', 'Is the lamp in stock?']) try { gbxParseTask(q); } catch (e) { } }, 20); };
chrome.runtime.onConnect.addListener(port => { warm();
  const from = port.sender || {};
  if (port.name !== 'panel' || from.id !== chrome.runtime.id || !String(from.url || '').startsWith(chrome.runtime.getURL(''))) return port.disconnect();  // only this extension's own pages
  ports.add(port); port.shown = true;
  port.onDisconnect.addListener(() => { ports.delete(port); });
  port.onMessage.addListener(async m => {
    if (m.ping) { port.shown = !!m.shown; return; }
    await E.ready;
    try { if (!Object.hasOwn(API, m.do)) throw new Error('unknown request ' + m.do); const value = await API[m.do](...(m.args || [])); port.postMessage({re: m.n, value: value === undefined ? null : value}); }
    catch (e) { try { port.postMessage({re: m.n, error: String(e && e.message || e)}); } catch (x) {} }
  });
  E.ready.then(() => { send(port); setTimeout(E.warm, 250); });
});
// The first order after a start would wait half a second for what every order needs: patterns are built when they are first used.
// So a small made-up order goes through all of it, in pieces, while nobody waits.
E.warm = async () => { if (E.warmed) return; E.warmed = true; const now = new Date(), langs = [...new Set(['en', ...(navigator.languages || []).map(gbxLangCode)])].slice(0, 3), say = 'Add a blue lamp for $20 to the list on 4 May at 10:30 and turn on dark mode', c = (id, kind, label, x = {}) => ({id, kind, label, shown: label, k: kind + '|' + label + '|', n: 0, alts: [], place: '', near: '', ctx: '', sec: '', x: 10, y: id * 40, w: 90, h: 30, region: 'main', ...x}), f = (type, label) => ({kind: 'text', type, label, place: '', name: '', value: '', key: 'text|' + label + '|', options: []});
  const L = {url: 'https://example.org/', title: 'Lists', lang: 'en', langs, sy: 0, cands: [c(0, 'link', 'Settings', {region: 'nav'}), c(1, 'switch', 'Dark mode', {checked: false}), c(2, 'button', 'Add to list'), c(3, 'text', 'Name')], items: [], lists: [], lines: [['Lists', 24, 1, 0, 10, undefined, 'main', 1]], cals: [], front: null, says: [], news: [], F: {fields: [f('text', 'Name'), f('date', 'Date'), f('time', 'Time')], buttons: [], errors: [], heads: [], said: []}}; L.by = new Map(L.cands.map(c => [c.id, c])); let D = null, R = null;
  for (const job of [() => gbxParseTask(say), () => gbxReading(say, {langs, now}), () => gbxOrders(say), () => { D = gbxDeed(say); }, () => { R = gbxHunchStart(say, {langs, now}); }, () => gbxHunch(R, L), () => gbxAims(L, D, {next: gbxHunch(R, L), inside: []}), () => gbxFill(say, L.F.fields, {langs, now}), () => gbxWriting('Write to Ann that I will come'), () => gbxMeant(say), () => gbxEvery('Archive every invoice that is not paid', {}), () => gbxClaim('the lamp is in stock'), () => gbxPairs(say, L.F.fields, {langs, now, page: ['Lists']}), () => gbxCrossed(gbxAsked('How many lamps are there?', langs), L, {langs, lang: 'en', now}), () => gbxAsked('What does the blue lamp cost?', langs), () => E.bridge(say)]) { if (E.tasks.some(t => !t.ended)) return; try { await job(); } catch (e) {} await sleep(15); } };
const onTask = f => (id, ...a) => { const t = E.task(id); return t ? f(t, ...a) : null; };
const API = globalThis.API = {
  // what the agent makes of a text, in plain words; the panel shows it under the box while one writes. rules: it is the list of standing rules
  read(text, rules) { if (!rules && E.ownWords) text = E.ownWords(text); const w = rules ? null : gbxWhen(text), parts = []; for (const s of gbxParseTask(w ? w.rest : text)) if (s.type === 'mission') parts.push(...gbxOrders(s.src || s.text).map(o => ({say: o.text}))); else parts.push({say: s.type === 'unknown' ? s.src : s.text, rule: !!s.standing}); return {when: w ? w.say : '', parts}; },
  // what is written in the box: a time in it makes it planned work
  async run(text, o = {}) { const said = text; text = E.ownWords ? E.ownWords(text) : text; if (said !== text && !o.name) o = {...o, name: said.replace(/\s+/g, ' ').trim().slice(0, 70)}; const w = o.now ? null : gbxWhen(text), rest = w ? w.rest : text, eye = !o.now && gbxParseTask(rest).filter(s => s.type === 'watch' && !s.url), tab = !o.now && (eye.length || (w && /\b(?:this|here|current|denne|dette|her)\b/i.test(rest))) ? await activeTab() : null, url = tab && readable(tab.url) ? tab.url : '';
    if (eye && eye.length && !url) throw new Error('Open the page I should keep an eye on, or write its address');
    if (w) return {plan: E.addPlan(w.rest, w.when, {url}).id}; if (!o.now && gbxParseTask(text).some(s => s.type === 'watch')) return {plan: E.watchFrom(text, url).id}; const t = E.create(text, {interactive: true, ...o}); E.start(t); return {task: t.id}; },
  answer: onTask((t, how) => E.answer(t, how)), choose: onTask((t, name) => E.choose(t, name)), resume: onTask(t => E.resume(t)), stop: onTask(t => E.stop(t)), pause: onTask((t, on) => E.pause(t, on)),
  remove: onTask(t => E.remove(t)), takeUp: onTask(t => { E.takeUp(t); }), report: onTask(t => E.report(t)), csv: onTask(t => E.csv(t)), image: onTask((t, i) => (t.outputs[i - 1] || {}).img || ''),
  clearHistory() { E.tasks.filter(t => t.ended && t.resumable).forEach(t => E.clearRun(t)); E.tasks = E.tasks.filter(t => !t.ended); return E.saveTasks().then(() => E.changed()); },
  set(patch) { Object.assign(E.set, patch); if (patch.grid || patch.guard) { Object.assign(E.set, gbxLimitsFrom(E.set)); E.relimit(); } globalThis.GBX_BRAIN = E.set.brain; E.changed(); return E.save(); },
  limits(preset) { if (preset !== 'back' && !Object.hasOwn(GBX_PRESETS, preset)) throw new Error('There is no such preset'); return E.limits(preset); },
  rules(text) { E.rules = String(text); E.changed(); return E.save(); },
  addFact(f) { return !!E.addFact(f); }, delFact(id) { E.delFact(id); }, forgetAll() { return E.forgetAll(); }, secret(id) { const f = E.facts.find(x => x.id === id); return f ? f.value : ''; },
  addAuto(text) { const t = E.create(text); E.tasks.shift(); E.autos.unshift({id: newId('a'), name: text.split('\n')[0].slice(0, 50), text: t.text}); E.changed(); return E.save(); },
  delAuto(id) { E.autos = E.autos.filter((a, i) => (a.id || String(i)) !== id); E.changed(); return E.save(); },
  setPlan(id, patch) { E.setPlan(id, patch); }, delPlan(id) { E.delPlan(id); }, runPlan(id) { const p = E.plans.find(x => x.id === id); return p ? !!E.runPlan(p) : false; },
  seen(id) { E.inbox.forEach(x => { if (!id || x.id === id) x.seen = true; }); return E.keep('inbox'); }, delMessage(id) { E.inbox = id ? E.inbox.filter(x => x.id !== id) : []; return E.keep('inbox'); },
  async see(tabId) { await inject({target: {tabId}, files: CORE}); return (await inject({target: {tabId}, func: () => gbxSee()}))[0].result; },
  async health() { const bytes = await chrome.storage.local.getBytesInUse(null).catch(() => 0); return {version: chrome.runtime.getManifest().version, bytes, since: E.born, tasks: E.tasks.length, live: liveTasks().length, plans: E.plans.filter(p => p.on).length, sites: Object.entries(E.sites).filter(([, s]) => s.until > Date.now()).map(([h, s]) => ({host: h, until: s.until, why: s.why})), troubles: E.troubles}; },
  backup(secrets) { return JSON.stringify({app: 'glassbox-agent', v: 5, at: new Date().toISOString(), facts: E.facts.filter(f => secrets || !f.secret), rules: E.rules, autos: E.autos, set: E.set, plans: E.plans, ...Object.assign({}, ...HOOKS.backup.map(f => f()))}, null, 1); },
  async restore(text) { let b; try { b = JSON.parse(text); } catch (e) { throw new Error('This is not a backup of the Glassbox Agent'); } if (!b || !['glassbox-agent', 'tsetlin-agent'].includes(b.app) || !Array.isArray(b.facts)) throw new Error('This is not a backup of the Glassbox Agent');
    const have = new Set(E.facts.map(f => f.key + '|' + (f.site || '') + '|' + f.value)); E.facts.push(...b.facts.filter(f => f && f.key && !have.has(f.key + '|' + (f.site || '') + '|' + f.value)).map(f => ({...f, id: newId('f')})));
    if (b.rules && !E.rules.includes(b.rules)) E.rules = (E.rules ? E.rules + '\n' : '') + b.rules;
    if (b.set && typeof b.set === 'object') { const {before, ...s} = b.set, l = gbxLimitsFrom(s), free = E.set.perm === 'bypass'; if (free) { const {perm, grid, guard, ...rest} = s; Object.assign(E.set, rest, {before: l}); } else Object.assign(E.set, s, l); E.relimit(); }
    const names = new Set(E.autos.map(a => a.text)); E.autos.push(...(b.autos || []).filter(a => !names.has(a.text))); const plans = new Set(E.plans.map(p => p.text + JSON.stringify(p.when)));
    E.plans.push(...(b.plans || []).filter(p => p && p.when && !plans.has(p.text + JSON.stringify(p.when))).map(p => ({...p, id: newId('p'), history: p.history || [], mem: p.mem || {}, next: gbxNext(p.when, Date.now())})));
    for (const f of HOOKS.restore) await f(b); await E.save(); E.keep('plans'); alarms(); E.changed(); return b.facts.length; },
};

// ---------------------------------------------------------------- start
E.ready = (async () => {
  E.born = Date.now();
  try {
    const got = await chrome.storage.local.get(['gbx2run', ...Object.values(storeKeep)]);
    for (const k in storeKeep) if (got[storeKeep[k]]) E[k] = got[storeKeep[k]];
    if (got.gbx2run) { await chrome.storage.local.set({['run:' + got.gbx2run.id]: got.gbx2run}); await chrome.storage.local.remove('gbx2run'); }  // version 4 kept one run only
    await E.load(); for (const f of HOOKS.load) await f();
    globalThis.GBX_BRAIN = E.set.brain;
    const runs = await E.loadRuns();
    E.up = true; alarms.every = 0;
    if (runs.some(t => !t.wasStopped)) for (let i = 0; i < 20 && !(await chrome.windows.getAll().catch(() => [])).length; i++) await sleep(500);  // the browser is still opening its windows
    runs.filter(t => !t.wasStopped).forEach(comeBack);
    alarms(); questions(); E.changed();
  } catch (e) { E.up = true; E.trouble('start', e); }
  setTimeout(tick, 300);
})();
