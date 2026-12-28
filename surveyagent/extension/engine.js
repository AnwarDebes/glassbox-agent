// The engine: tasks, permissions and memory. It runs in the extension's service worker (background.js), so work goes on with
// the panel closed, and drives tabs through chrome.* APIs; everything that touches a page is done by core/*.js inside that page.
// The panel only draws what is here; service.js answers it, and brings unfinished work back after a restart.
//   E.run(text, opts)   start a task and resolve when it ends          E.tasks   every task, newest first
//   E.facts / E.rules   what the agent knows about the person: nothing else holds personal data
//   E.set               settings (pace, permissions, which model decides)
const CORE = ['core/bring.js', 'core/tm.js', 'core/overlay.js',
              'core/agent_model.js', 'core/ground.js', 'core/goals.js', 'core/scan.js', 'core/colors.js', 'core/spots.js', 'core/icon.js', 'core/eyes.js', 'core/point.js', 'core/moment.js', 'core/timegrid.js', 'core/shell.js', 'core/knack.js', 'core/grid.js', 'core/tree.js', 'core/sift.js', 'core/consent.js', 'core/act.js', 'core/skills.js'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hostOf = u => { try { return new URL(u).hostname; } catch (e) { return ''; } };
const readable = u => /^(https?|file):/.test(u || '');
const STOP = Symbol('stop');
// Nothing is waited for without an end: a page with an open message box, or a frame that never loads, would hold a task for ever.
const late = (p, ms, why) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(t)); };
const MIN_ = 60000, held = new Set();  // tabs that are being freed from a message box
// What was typed last is taken by many pages only when the field is left again. A person would press somewhere else now, the agent just leaves the field.
const ONLYTYPE = /(?<!\p{L})(?:only|just)\s+(?:enter|type|write|input)(?!\p{L})|(?<!\p{L})(?:do\s+not|don['\u2019]?t|without)\s+(?:\p{L}+\s+)?(?:press|hit|perform|start|search|leav|submit|sav)/iu;
async function leaveField(t) {
  const last = t.log.slice().reverse().find(x => x.t === 'act'); if (!last || last.what !== 'type' || ONLYTYPE.test(t.text || '')) return;
  await inject({target: {tabId: t.tabId, allFrames: true}, func: () => { const a = document.activeElement; if (a && a.matches && (a.matches('input,textarea') || a.isContentEditable) && a.getAttribute('role') !== 'combobox' && !/list|both/.test(a.getAttribute('aria-autocomplete') || '') && a.getAttribute('aria-expanded') !== 'true') a.blur(); }}, 1500).catch(() => null);
}
async function inject(o, ms = 20000) {
  const p = chrome.scripting.executeScript(o), id = o.target.tabId;
  if (ms > 5000 && !held.has(id) && !await Promise.race([p.then(() => true, () => true), sleep(3000).then(() => false)])) { const t = E.tasks.find(x => !x.ended && x.tabId === id); if (t && await unblock(t)) return late(chrome.scripting.executeScript(o), ms, 'The page does not answer'); }
  return late(p, ms, 'The page does not answer');
}
const newId = p => p + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36).padStart(3, '0');

const CAT_OF = {open: 'navigate', search: 'navigate', sitesearch: 'navigate', goal: 'navigate', long: 'navigate', openmenu: 'interact', lookfor: 'navigate', channelvideos: 'navigate', translate: 'navigate', pick: 'interact', media: 'interact', cookies: 'interact', closepopup: 'interact', back: 'navigate', forward: 'navigate', reload: 'navigate', newtab: 'tabs', newwindow: 'tabs',
  switchtab: 'tabs', duptab: 'tabs', pintab: 'tabs', unpintab: 'tabs', mutetab: 'tabs', unmutetab: 'tabs', closetab: 'close', closeothers: 'close',
  click: 'interact', type: 'interact', select: 'interact', check: 'interact', uncheck: 'interact', clear: 'interact', press: 'interact', fill: 'interact', doubleclick: 'interact', rightclick: 'interact', drag: 'interact',
  submit: 'submit', login: 'credentials', bookmark: 'browser', zoomin: 'browser', zoomout: 'browser', zoomreset: 'browser', download: 'browser'};
const PACE = {fast: {gap: 0, glide: 0, after: 60}, human: {gap: 650, glide: 450, after: 350}, step: {gap: 0, glide: 220, after: 120}};

const E = globalThis.E = {
  tasks: [], facts: [], rules: '', autos: [], rev: {}, steps: {},  // steps: what other files add to exec(), by type
  // what other files add to a mission: skills for orders, readers for questions. {name, at, run: async (t, M, H, text) => null when it is none of theirs}; the smallest `at` comes first (mission.js)
  skills: [], askers: [],
  skill(k) { E.skills.push(k); E.skills.sort((a, b) => (a.at || 50) - (b.at || 50)); }, asker(k) { E.askers.push(k); E.askers.sort((a, b) => (a.at || 50) - (b.at || 50)); },
  set: {mode: 'fast', ...gbxPreset('careful'), brain: 'tm', showRules: true, group: true, real: true, ways: true, timeout: 6, sites: {}},  // perm, grid and guard: see limits.js
  tally: {day: '', n: 0},  // how many things went out today
  listeners: new Set(),
  touch(part) { E.rev[part] = (E.rev[part] || 0) + 1; E.changed(); },  // the panel asks again for a part whose number has moved
  changed() { if (E._t) return; E._t = setTimeout(() => { E._t = 0; E.listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }, E._busy ? 250 : 30); },  // often enough to watch, rarely enough for thousands of actions

  // ------------------------------------------------------------ storage
  async load() {
    const {gbx2, gbx2tasks, tally} = await chrome.storage.local.get(['gbx2', 'gbx2tasks', 'tally']);
    if (gbx2) { E.facts = gbx2.facts || []; E.rules = gbx2.rules || ''; E.autos = gbx2.autos || []; Object.assign(E.set, gbx2.set || {}, gbxLimitsFrom(gbx2.set || {})); if (!(gbx2.v >= 5)) E.set.showRules = true; delete E.set.cookies; delete E.set.capDay; }
    if (tally && tally.day) E.tally = tally;
    try { const {gbx2s} = await chrome.storage.session.get('gbx2s'); if (gbx2s) E.facts.push(...gbx2s); } catch (e) {}
    if (Array.isArray(gbx2tasks)) E.tasks = gbx2tasks.map(t => ({...t, old: true, allowed: new Set()}));
  },
  write(o) { return (E._w = (E._w || Promise.resolve()).catch(() => {}).then(() => chrome.storage.local.set(o)).catch(e => E.trouble && E.trouble('storage', e))); },
  async save() {
    await E.write({gbx2: {v: 5, facts: E.facts.filter(f => f.keep !== 'session'), rules: E.rules, autos: E.autos, set: E.set}});
    try { await chrome.storage.session.set({gbx2s: E.facts.filter(f => f.keep === 'session')}); } catch (e) {}
  },
  async saveTasks() {
    const over = E.tasks.filter(t => t.ended && !t.resumable).slice(60); if (over.length) E.tasks = E.tasks.filter(t => !over.includes(t));  // sixty finished tasks are kept, however many years it runs
    const slim = E.tasks.filter(t => t.ended).slice(0, 25).map(t => ({id: t.id, name: t.name, text: t.text, status: t.status, why: t.why, started: t.started, ended: t.ended, count: t.count,
      mode: t.mode, perm: lim(t).perm, brain: t.brain, plan: t.plan, rows: (t.rows || []).slice(0, 3000), steps: t.steps.map(s => ({id: s.id, type: s.type, text: s.text, src: s.src, state: s.state, standing: s.standing, subs: s.subs, progress: s.progress})),
      log: t.log.slice(-120), outputs: t.outputs.filter(o => !o.img).map(o => ({...o, text: String(o.text).slice(0, 6000)}))}));
    await E.write({gbx2tasks: slim});
  },

  // ------------------------------------------------------------ memory: the only place personal data lives
  addFact(f) {
    const key = String(f.key || '').toLowerCase().replace(/\s+/g, ' ').trim(), site = String(f.site || '').toLowerCase().replace(/^https?:\/\//, '').replace(/[\/:].*$/, '').trim();
    if (!key) return null;
    E.facts = E.facts.filter(x => x.kind || !(x.key === key && (x.site || '') === site));
    const fact = {id: newId('f'), key, value: String(f.value == null ? '' : f.value), site, secret: !!f.secret, keep: f.keep === 'session' ? 'session' : 'always'};
    E.facts.push(fact); E.save(); E.changed();
    return fact;
  },
  delFact(id) { E.facts = E.facts.filter(f => f.id !== id); E.changed(); return E.save(); },
  forget(key, site) {
    const n = E.facts.length, cat = key ? gbxSemKey(key) : '';
    E.facts = key === null ? [] : E.facts.filter(f => !((f.key === key || (cat && gbxSemKey(f.key) === cat)) && (!site || f.site === site)));
    E.save(); E.changed();
    return n - E.facts.length;
  },
  // A fact for this key on this site. A password is only given to the site it was saved for, unless the person allows it anywhere (any).
  factFor(keys, host, any) {
    const fits = f => any || !f.site || host === f.site || host.endsWith('.' + f.site), mine = f => !!f.site && (host === f.site || host.endsWith('.' + f.site));
    for (const key of [].concat(keys)) {
      const k = String(key).toLowerCase().trim(), cat = gbxSemKey(k);
      const hit = E.facts.filter(f => (f.key === k || (cat && gbxSemKey(f.key) === cat)) && fits(f) && (any || !f.secret || f.site || gbxPrivate(f.key) !== 'password') && !f.kind)
        .sort((a, b) => mine(b) - mine(a) || (b.key === k) - (a.key === k) || (any ? !!a.site - !!b.site : !!b.site - !!a.site))[0];
      if (hit) return hit;
    }
    return null;
  },
  // ------------------------------------------------------------ tasks
  create(text, o = {}) {
    const steps = (o.mission ? [{type: 'mission', src: text, text: text.replace(/\s+/g, ' ').slice(0, 160), rule: ''}] : gbxParseTask(text)).map(s => ({...s, state: s.type === 'unknown' ? 'skip' : s.standing ? 'rule' : 'todo'}));
    // a secret written into an instruction goes to memory at once and is taken out of the text that is kept
    let kept = text;
    for (const s of steps) if (s.type === 'remember' && s.secret) { kept = kept.replace(gbxSplit(text).find(x => gbxParseStep(x).src === s.src) || '\u0000', s.src); }
    const t = {id: newId('t'), auto: !!o.auto, plan: o.plan || '', name: o.name || kept.split('\n').filter(Boolean).join(', ').slice(0, 70) || 'Task', interactive: !!o.interactive, choice: null, cookies: o.cookies || '',
      text: kept, steps, status: 'queued', i: 0, log: [], outputs: [], count: 0, why: '', mode: o.mode || E.set.mode,
      limits: o.limits || (o.perm ? gbxPreset(o.perm) : null), brain: o.brain || E.set.brain, timeout: o.timeout || E.set.timeout, allowed: new Set(), tabId: null, own: [],
      created: Date.now(), started: 0, ended: 0, ask: null, need: '', paused: false, hits: {}, memory: {}, where: o.where || 'here', at: o.at || '', fixedTab: o.tabId || null, begun: 0, files: o.files || []};
    E.tasks.unshift(t); E.changed();
    return t;
  },
  async run(text, o = {}) {
    const t = E.create(text, o);
    await E.start(t);
    return {id: t.id, status: t.status, why: t.why, count: t.count, ms: t.ended - t.started, log: t.log, outputs: t.outputs, steps: t.steps.map(s => ({type: s.type, state: s.state, text: s.text}))};
  },
  log(t, e) { e.time = t.beat = Date.now(); t.log.push(e); if (t.log.length > 700) t.log.splice(20, 300, {t: 'note', time: e.time, text: '(earlier lines are left out)'}); E.changed(); return e; },
  async start(t, goingOn) {
    if (t.begun) return t; t.begun = Date.now(); t.stopAsked = false;  // one worker per task
    t.status = 'running'; if (!goingOn) t.started = Date.now(); E._busy = t.steps.some(s => s.type === 'long' || s.type === 'repeat'); E.changed(); E.onStart && E.onStart(t);
    try {
      const front = t.fixedTab ? null : await activeTab();
      if (goingOn) { /* its tab is known */ }
      else if (t.fixedTab) t.tabId = t.fixedTab;
      else if (t.where === 'new' || !front || E.tasks.some(x => x !== t && !x.ended && x.started && x.tabId === front.id)) {
        const tab = await ownTab(t, 'about:blank', false); if (t.at) await visit(t, t.at);
        if (t.where !== 'new') E.log(t, {t: 'note', text: 'Another task is using this tab, so this one works in a new tab.'});
      } else t.tabId = front.id;
      if (!goingOn) await unblock(t);
      for (let to = t.steps.length;;) {
      for (; t.i < to; t.i++) {
        const s = t.steps[t.i]; if (s.state === 'later') continue;
        if (s.state === 'rule' || (goingOn && s.state === 'done' && s.type !== 'repeat')) continue;
        if (s.type === 'repeat') { s.round = (s.round || 1) + 1; s.progress = {round: Math.min(s.round, s.times), times: s.times};
          if (s.round <= s.times) { goingOn = false; t.steps.slice(0, t.i).forEach(x => { if (x.state !== 'rule' && x.type !== 'remember') { x.state = 'todo'; x.st = null; x.subs = null; } }); t.i = -1; await E.saveRun(t); continue; }
          s.state = 'done'; continue; }
        if (s.type === 'remember' && s.state === 'done') continue;
        if (s.type === 'unknown') { E.log(t, {t: 'note', text: 'Not understood, skipped: \u201c' + s.src + '\u201d'}); continue; }
        await gate(t);
        await stopRules(t);
        s.state = 'doing'; s.sure0_ = t.sure_ || 0; t.partAt = t.count; E.log(t, {t: 'step', i: t.i, text: s.text, rule: s.rule});
        await E.saveRun(t);
        let r; try { r = await exec(t, s); } catch (e) { if (e === STOP || e.cap || !goesOn(t)) throw e; r = {ok: false, final: e.final, why: String(e && e.message ? e.message : e)}; if (globalThis.GBX_TRACE) t.stack = String(e && e.stack || '').slice(0, 600); }
        if (!r.ok && !r.stop && t.shut401) { r = {ok: false, final: true, why: t.shut401}; t.shut401 = ''; }  // the website was closed behind the browser's own login window
        if (t.grew) { to += t.grew; for (const x of t.later || []) if (x.i > t.i) { x.i += t.grew; x.to += t.grew; } t.grew = 0; }  // a step can bring further steps: one for each website it names
        // a simple step that found nothing the short way: the part that reads the whole page looks for it once more
        // "Click X", and here something is called nearly so: whoever sits before the page is shown the closest names
        if (!r.ok && !r.stop && !r.final && t.interactive && s.target && s.target.text && !s.target.quoted && ['click', 'doubleclick', 'rightclick', 'check', 'uncheck'].includes(s.type) && (r.seen || []).some(x => gbxLevel(gbxWords(s.target.text), x) >= 1) && mayAsk(t)) r = await pageStep(t, s, {timeout: 0.3});
        if (!r.ok && !r.stop && !r.final && !s.again && (ANOTHER.has(s.type) || (s.type === 'switchtab' && !/(?<!\p{L})(?:tabs?|windows?|fane\p{L}*|vindu\p{L}*)(?!\p{L})/iu.test(s.src || ''))) && E.steps.mission && (s.src || s.text)) { s.again = 1; E.log(t, {t: 'note', text: (r.why ? String(r.why).replace(/\.?$/, '. ') : '') + 'I look for another way.'});
          const m = {type: 'mission', src: s.src || s.text, text: s.src || s.text, rule: '', /* who says "Click X" and sits before the page means this page: when it is not here, they are asked */ ...(t.interactive && ['click', 'doubleclick', 'rightclick', 'hover', 'check', 'uncheck'].includes(s.type) ? {near: 1} : {})}, r2 = await E.steps.mission(t, m).catch(e => { if (e === STOP || e.cap) throw e; return {ok: false}; }); if (r2.ok || r2.stop) r = r2; }
        // another way before giving up: everything that can be done on this website, seen once (surveywork.js). Only when nothing was changed so far
        if (!r.ok && !r.stop && !(t.sure_ > (s.sure0_ || 0)) && !t.paid_ && !s.site_ && E.siteAgain && s.type === 'mission') { s.site_ = 1; const r2 = await E.siteAgain(t, s).catch(e => { if (e === STOP || e.cap) throw e; return null; }); if (r2) r = r2; }
        // nothing here is called the way it was said: the nearest things that can be done here are shown, and the one that is chosen is done
        if (!r.ok && !r.stop && t.interactive && mayAsk(t) && t.acts_ && E.oneOfThese) { const r2 = await E.oneOfThese(t, s); if (r2) r = r2; }
        if (!r.ok && !r.stop && goesOn(t)) { await setAside(t, r.why || 'The step failed', r.final); continue; }
        if (!r.ok) { s.state = 'failed'; throw r.stop ? STOP : new Error(r.why || 'The step failed'); }
        s.state = 'done'; E.changed(); await E.saveRun(t);
        if (PACE[t.mode].gap) await sleep(PACE[t.mode].gap);
        if (t.mode === 'step' && mayWait(t) && t.steps.slice(t.i + 1).some(x => x.state === 'todo')) t.paused = 'step';
      }
      if (t.now !== undefined) { const x = t.later[t.now]; if (t.steps.slice(x.i, x.to + 1).every(y => y.state !== 'later')) x.done = true; t.now = undefined; }
      const k = (t.later || []).findIndex(x => !x.done && x.n < retryAfter().length && x.at <= Date.now() + 200); if (k < 0 || !goesOn(t)) break;
      // what was set aside is tried again when its time has come; until then the task has ended with its report, and the clock (service.js) takes it up
      const x = t.later[k]; x.n++; t.now = k; t.i = x.i; to = x.to + 1; for (const y of t.steps.slice(x.i, to)) y.state = 'todo'; E.log(t, {t: 'note', text: 'Once more: ' + t.steps[x.i].text}); if (x.url) await visit(t, x.url).catch(() => {}); }
      // being on the page is not what was asked for, and neither is all but the last step
      const left = (t.later || []).filter(x => !x.done), WAY = new Set(['open', 'newtab', 'switchtab', 'back', 'forward', 'reload', 'wait', 'waitfor', 'scroll']), real = t.steps.filter(s => s.state !== 'rule'), did = t.steps.some(s => s.state === 'done' && (!WAY.has(s.type) || real.every(x => WAY.has(x.type)))) && !left.some(x => t.steps.indexOf(real[real.length - 1]) <= x.to && t.steps.indexOf(real[real.length - 1]) >= x.i);
      t.outputs = t.outputs.filter(o => o.title !== 'Not done'); if (left.length) t.outputs.push({title: 'Not done', text: left.map(x => '\u2022 ' + t.steps.slice(x.i, x.to + 1).map(y => y.text).join(', then ') + '\n   ' + x.why).join('\n')});
      if (did) await leaveField(t);
      end(t, !did && (left.length || !t.steps.some(s => s.state === 'rule')) ? 'failed' : 'done', left.length ? (did ? 'Finished, except: ' : '') + left.map(x => t.steps[x.i].text + ' (' + x.why.replace(/\.$/, '') + ')').join('; ') : did ? 'Finished' + ((t.check || []).length ? '. Please check: ' + t.check.slice(0, 3).map(x => x.replace(/\.?$/, '.')).join(' ') : '') : t.steps.some(s => s.state === 'rule') ? 'Your rule is noted, but there is no task yet to use it in' : 'I did not understand what to do');
    } catch (e) {
      if (e === STOP) end(t, 'stopped', t.why || 'Stopped by you');
      else end(t, 'failed', String(e && e.message ? e.message : e));
    }
    return t;
  },
  choose(t, label) { if (t.choice) t.choice.done(label); },
  stop(t) { t.stopAsked = true; if (t.choice) t.choice.done(null); t.paused = false; if (t.ask) t.ask.done('deny'); if (t.resume) t.resume(); E.changed(); },
  pause(t, on) { t.paused = on; if (!on && t.resume && !t.need) t.resume(); E.changed(); },
  answer(t, how) { if (t.ask) t.ask.done(how); },
  resume(t) { t.need = ''; t.paused = false; if (t.resume) t.resume(); E.changed(); },
  // Choosing a preset sets every switch at once. What was there before No limits comes back when it is turned off again.
  limits(p) {
    const s = E.set, now = () => JSON.parse(JSON.stringify({perm: s.perm, grid: s.grid, guard: s.guard}));
    if (p === 'back') Object.assign(s, s.before ? gbxLimitsFrom(s.before) : gbxPreset('careful'), {before: null});
    else { if (p === 'bypass' && s.perm !== 'bypass') s.before = now(); const l = gbxPreset(p); if (p !== 'bypass') { const was = s.perm === 'bypass' && s.before ? s.before.guard : s.guard; l.guard.away = [...was.away]; l.guard.cur = was.cur; s.before = null; } Object.assign(s, l); }
    E.relimit(); return E.save();
  },
  // The limits hold for work that is going on as well: a question that need not be asked any more is answered by them, or withdrawn.
  relimit() { for (const t of E.tasks) { if (t.ended) continue; if (t.ask) { const go = gbxMay(lim(t), t.ask.cat, t.ask.o).go; if (go === 'allow') t.ask.done('once'); else if (go === 'deny') t.ask.done('no'); }
    if (t.choice && !mayAsk(t)) t.choice.done(undefined); if (t.paused === 'step' && !mayWait(t)) t.paused = false; if (((t.need && !mayWait(t)) || (!t.need && !t.paused)) && t.resume) t.resume(); } E.changed(); },
  remove(t) { if (t.resumable) E.clearRun(t); E.tasks = E.tasks.filter(x => x !== t); E.saveTasks(); E.changed(); },
  task(id) { return E.tasks.find(t => t.id === id) || null; },
};

// A task keeps to the limits in Settings as they are now, unless it was given its own. No limits is for everything: also for work that
// was planned or begun before it was switched on.
// "ask me before you send it" is said with the order: for these steps it holds in every mode, also without any limits.
const lim = t => { const l = E.set.perm === 'bypass' ? E.set : t.limits || E.set; if (t.first === undefined) t.first = (globalThis.gbxAskFirst && gbxAskFirst(t.text || '')) || null; if (!t.first) return l; const grid = {...l.grid}; for (const k of t.first.cats) if (grid[k] === 'allow') grid[k] = 'ask'; return {...l, grid, ...(t.first.spend ? {guard: {...l.guard, spend: l.guard.spend > 0 ? Math.min(l.guard.spend, t.first.spend) : t.first.spend, cur: t.first.cur || l.guard.cur}} : {})}; };
// Does this task ask about what nobody has told it? Does it wait for what only a person can do?
const mayAsk = t => lim(t).guard.unknown === 'ask', mayWait = t => lim(t).guard.wall === 'ask';
// With No limits a task ends at the end of its list and nowhere else. A part that cannot be done now is set aside with the reason, the
// next step that stands on its own begins, and what was set aside is tried again later from the page where it stood.
const goesOn = t => !mayWait(t), retryAfter = () => E.again || [2 * 60000, 10 * 60000, 30 * 60000];
const ALONE = new Set(['open', 'search', 'sitesearch', 'newtab', 'switchtab', 'goal', 'long', 'lookfor', 'findjobs', 'remind', 'watch', 'listtabs', 'closetab', 'closeothers', 'makecv', 'remember', 'forget', 'mission', 'repeat', 'unknown']);
const ANOTHER = new Set(['click', 'doubleclick', 'rightclick', 'type', 'clear', 'select', 'check', 'uncheck', 'pick', 'submit', 'openmenu', 'hover', 'goal', 'sitesearch', 'fill']);
// What was paid, sent or deleted once is not done again by itself, even when the page never said whether it took it.
const once = t => t.log.filter(e => e.t === 'act' && e.n > (t.partAt || 0) && e.what === 'click' && !e.way && gbxRisk(String(e.label || ''), {langs: [e.lang || 'en', 'en'], submit: true}) && !/^(?:search|log ?in|sign ?in|next|continue)/i.test(e.label) && ['buy', 'remove', 'submit'].includes(gbxRisk(String(e.label || ''), {langs: ['en']}))).map(e => e.label).pop() || '';
async function setAside(t, why, final) { const did = !final && once(t); if (did) { final = true; why = String(why || '').replace(/\.?$/, '') + '. I pressed \u201c' + did + '\u201d and could not see whether it went through, so I do not do it a second time by myself'; }
  const tab = await chrome.tabs.get(t.tabId).catch(() => null), i = t.i, x = t.now !== undefined ? t.later[t.now] : null; let to = i; while (to + 1 < t.steps.length && !ALONE.has(t.steps[to + 1].type)) to++;
  for (const s of t.steps.slice(i, to + 1)) if (s.state !== 'rule') s.state = 'later';
  const url = tab && readable(tab.url) ? tab.url : ''; if (x) Object.assign(x, {i, why, url, at: Date.now() + (retryAfter()[x.n] || 0)}); else (t.later = t.later || []).push({i, to, why, url, n: final || /You told me to stay away|Memory holds no|Under Limits/i.test(why) ? 99 : 0, at: Date.now() + retryAfter()[0]});
  E.log(t, {t: 'note', text: 'Set aside: ' + t.steps[i].text + (to > i ? ' and the ' + (to - i) + ' after it' : '') + '. ' + why}); t.i = to; await E.saveRun(t, true); }
const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
E.sentToday = () => E.tally.day === today() ? E.tally.n : 0;
const sentOne = () => { E.tally = {day: today(), n: E.sentToday() + 1}; return E.write({tally: E.tally}); };
const often = (t, what, host) => { const k = what + '|' + host; t.often = t.often || {}; return (t.often[k] = (t.often[k] || 0) + 1); }, noWall = (t, host) => (t.noWall || []).includes(host), leaveWall = (t, host) => { t.noWall = [...new Set([...(t.noWall || []), host])]; };  // a cookie question without a way round it is only that website's
const barred = (t, url) => { const h = hostOf(url); return h && (lim(t).guard.away || []).map(x => String(x).toLowerCase().replace(/^\w+:\/\//, '').replace(/^www\./, '').replace(/[\/:?#].*$/, '').trim()).find(x => x && (h === x || h.endsWith('.' + x))) || ''; };
const keepOut = (t, url) => { const x = barred(t, url); if (x) throw Object.assign(new Error('You told me to stay away from ' + x), {final: true}); };
// The most actions a task may take, when the person has set such a limit: then it waits, and may go on for as many again.
async function within(t) {
  const most = lim(t).guard.actions; if (!most || t.count < most * (t.more || 1)) return;
  if (await needYou(t, 'it has done ' + t.count + ' actions, the most you allow in one task. Press Continue to let it go on')) { t.more = Math.floor(t.count / most) + 1; return; }
  if (lim(t).guard.actions) throw Object.assign(new Error('It has done ' + t.count + ' actions, the most you allow in one task'), {cap: true});
}

// The tab the person is looking at. The agent's own page (the panel as a full tab) is never meant: then it is the page used before it.
async function activeTab() {
  const own = x => String(x.url || x.pendingUrl || '').startsWith(chrome.runtime.getURL(''));
  const [t] = await chrome.tabs.query({active: true, lastFocusedWindow: true}); if (t && !own(t)) return t;
  const rest = (await chrome.tabs.query({})).filter(x => !own(x)).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0) || b.active - a.active);
  return rest[0] || null;
}
// A tab of the task's own. Chrome may not put it to sleep to save memory: a task that waits for hours needs its page as it left it.
async function ownTab(t, url, active) {
  keepOut(t, url); let tab; try { tab = await chrome.tabs.create({url, active: !!active}); } catch (e) { tab = (await chrome.windows.create({url, focused: !!active, ...(active ? {} : {state: 'minimized'})})).tabs[0]; }  // no window is open: Chrome runs on in the background
  t.tabId = tab.id; t.own.push(tab.id);
  for (let i = 0; i < 40; i++) { const x = await chrome.tabs.get(tab.id); if (x.status !== 'unloaded' && (x.status === 'complete' || x.pendingUrl || x.url === url)) break; await sleep(25); }  // a tab that is not there yet loses the first address it is given
  chrome.tabs.update(tab.id, {autoDiscardable: false}).catch(() => {}); await group(t, tab.id); return tab;
}
async function group(t, tabId) {
  if (!E.set.group || !chrome.tabGroups) return;
  try { t.groupId = await chrome.tabs.group(t.groupId ? {tabIds: [tabId], groupId: t.groupId} : {tabIds: [tabId]});
    await chrome.tabGroups.update(t.groupId, {title: 'Agent: ' + t.name.slice(0, 22), color: 'blue'}); } catch (e) {}  // never collapsed: Chrome stops the pages inside a collapsed group
}
function end(t, status, why) {
  if (t.gone) return;  // cut loose by the watchdog: its place has been taken by a fresh copy
  unwire(t); t.begun = 0; const more = goesOn(t) && status !== 'stopped' ? (t.later || []).filter(x => !x.done && x.n < retryAfter().length) : []; t.again = more.length ? Math.min(...more.map(x => x.at)) : 0;
  if (t.again) E.saveRun(t, true); else if (status === 'done' || status === 'failed' || !t.steps.some(s => s.st || s.type === 'repeat')) E.clearRun(t); else { t.resumable = true; E.saveRun(t, true); }
  t.status = status; t.why = why; t.ended = Date.now(); t.ask = null; t.choice = null; t.need = '';
  E.log(t, {t: 'end', text: why, cls: status === 'done' ? 'ok' : status === 'stopped' ? 'idle' : 'bad'});
  if (t.tabId && t.mode !== 'fast') overlay(t, status === 'done' ? 'done' : 'stopped', 'Glassbox Agent: ' + why.split('.')[0].toLowerCase());
  if (t.auto) for (const id of t.own) if (status !== 'failed' || id !== t.tabId) chrome.tabs.remove(id).catch(() => {});  // work nobody watches leaves no tabs behind; a failed page stays, to be looked at
  t.own = []; E.saveTasks(); E.changed(); if (E.onEnd) E.onEnd(t);
}
const endTask = end;
// between steps: honour stop and pause
async function gate(t) {
  t.beat = Date.now();
  if (t.stopAsked) throw STOP;
  if (t.paused) { t.status = 'paused'; E.changed(); await new Promise(res => { t.resume = res; }); t.resume = null; t.status = 'running'; E.changed(); }
  if (t.stopAsked) throw STOP;
}
// Something only a person can do: true when it is done. When the limits say that nobody is waited for it gives false at once, and the
// task goes on without it. done() is looked at every other second: what was done on the page needs no Continue.
async function needYou(t, why, done) {
  if (!mayWait(t)) return false;
  t.need = why; t.status = 'needs-you'; E.log(t, {t: 'note', text: 'Waiting for you: ' + why});
  overlay(t, 'waiting', 'Glassbox Agent needs you: ' + why); let ok = false;
  const look = done ? setInterval(async () => { if (t.resume && !ok && await done().catch(() => false)) { ok = true; if (t.resume) t.resume(); } }, 2000) : 0;
  await new Promise(res => { t.resume = res; }); clearInterval(look); t.resume = null; t.need = ''; t.status = 'running'; E.changed();
  if (t.stopAsked) throw STOP;
  return ok || mayWait(t);
}
// A page that wants to see a human. The agent never answers such a check. Many of them open by themselves in a few seconds, so it looks a
// few times first; then the person is asked, or the task goes on without this page (false).
async function humanWall(t) {
  const sorry = u => /google\.[a-z.]+\/sorry\//.test(u), shut = async () => { const tab = await chrome.tabs.get(t.tabId); if (sorry(tab.url) || tab.status !== 'complete') return true; const l = await callPage(t, {type: 'walls'}, {}).catch(() => []); return !l.length || l.some(r => r.human || r.verify); };
  const host = hostOf((await chrome.tabs.get(t.tabId)).url).replace(/^www\./, '');
  if (/(?:^|\.)(?:google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|search\.brave\.com|startpage\.com|qwant\.com)$/.test(host) && /[?&](?:q|p|query)=|\/sorry\//.test((await chrome.tabs.get(t.tabId)).url)) { E.log(t, {t: 'note', text: host + ' wants to see a human, so I ask another search engine.'}); t.shut = [...new Set([...(t.shut || []), host])]; return false; }
  if (!sorry((await chrome.tabs.get(t.tabId)).url)) for (let i = 0; i < 6; i++) { if (t.stopAsked) throw STOP; t.beat = Date.now(); await sleep(600); if (!await shut()) return true; }
  if (await needYou(t, 'this page wants to know that you are human. Do it on the page, then press Continue', async () => !await shut())) return true;
  E.log(t, {t: 'note', text: host + ' wants to see a human, so I go on without it.'}); t.shut = [...new Set([...(t.shut || []), host])]; return false;
}
const shutOut = async t => ({ok: false, human: true, why: hostOf((await chrome.tabs.get(t.tabId)).url).replace(/^www\./, '') + ' wants to see a human first'});
// Nothing on the page is called quite that: the closest names are offered instead of guessing. Returns a name, or null.
async function whichOne(t, title, options) {
  t.status = 'needs-you'; overlay(t, 'waiting', 'Glassbox Agent has a question');
  const said = await new Promise(res => { t.choice = {title, options, done: v => { t.choice = null; res(v); }}; E.changed(); });
  t.status = 'running'; E.changed();
  if (t.stopAsked) throw STOP;
  return said;
}
// A cookie question is in the way: answered the way the person chose, in Settings or now.
async function cookieWall(t) {
  const set = lim(t).guard.cookies; let how = t.cookies || (set !== 'ask' ? set : '');
  if (!how && t.interactive) { const said = await whichOne(t, 'This site asks about cookies. What should I answer?', ['Reject', 'Accept', 'I answered it myself']);
    if (!said) { how = lim(t).guard.cookies; if (how === 'ask') return false; }
    else if (/myself/.test(said)) return true; else how = t.cookies = said.toLowerCase(); }
  const gone = async () => { for (const until = Date.now() + 4000; Date.now() < until;) { await sleep(250); const tab = await settle(t.tabId); if (/^consent\./.test(hostOf(tab.url))) continue;
    // a strip that lets the page be used is no wall, but it is gone only when it is gone: a button that merely offers preferences has not answered it
    const strip = await inFrame(t, 0, () => !!(globalThis.gbxCookieBox && gbxCookieBox()), []).catch(() => false); if (strip && Date.now() > until - 3200) return false; if (strip) continue;
    const rs = await callPage(t, {type: 'observe'}, {}).catch(() => []); if (rs.length && !rs.some(x => x.cookie_wall)) return true; } return false; };
  let was = ''; for (const way of how === 'pass' ? ['reject', 'accept'] : [how]) for (let k = 0; way && k < 3; k++) { const r = await pageStep(t, {type: 'cookies', yes: way === 'accept', k, text: way === 'accept' ? 'Accept the cookies' : 'Reject the cookies'}, {timeout: 2}); if (r.stop) return false; if (!r.ok) break; if (await gone()) { await calm(t); return true; } const now_ = way + '|' + ((r.entry || {}).label || k); if (now_ === was) break; was = now_; }
  if (how !== 'pass' && await needYou(t, how ? 'this site has no simple \u201c' + how + '\u201d button for cookies. Answer it on the page, then press Continue' : 'the site asks about cookies first. Answer it, then press Continue', async () => !(await callPage(t, {type: 'observe'}, {})).some(x => x.cookie_wall))) return true;
  E.log(t, {t: 'note', text: 'The cookie question has no button I can find, so I work round it.'}); leaveWall(t, hostOf((await chrome.tabs.get(t.tabId)).url));
  return true;
}
// After an action: wait for a new page, or for a page that rebuilds itself in place, before looking again.
async function calm(t, was) {
  if (gbxWatched(t.tabId)) { let r = await gbxRest(t.tabId, {cap: 800, since: t.pressAt || 0}); if (!r.changed && r.mine) r = await gbxRest(t.tabId, {cap: 2000, since: t.pressAt}); t.rest = r; if (r.why !== 'closed') return settle(t.tabId); }
  if (was !== undefined) for (let i = 0; i < 10; i++) { const tab = await chrome.tabs.get(t.tabId); if (tab.url !== was || tab.status === 'loading') break; await sleep(25); }
  const tab = await settle(t.tabId);
  if (!readable(tab.url)) return tab;
  if (was !== undefined && tab.url !== was && /youtube\.com|instagram\.com|x\.com|facebook\.com|reddit\.com|github\.com/.test(tab.url)) await sleep(600);  // these change page without loading one
  try { const [r] = await inject({target: {tabId: t.tabId}, func: () => globalThis.gbxQuiet ? gbxQuiet(140, 1800) : document.hidden ? 'hidden' : null}); if (r && r.result === 'hidden') await still(t.tabId); } catch (e) {}
  return tab;
}
// The same for a page in the background: looked at from here until two looks in a row see the same.
async function still(tabId, max = 2500) {
  let was = ''; for (const until = Date.now() + max; Date.now() < until;) { const [r] = await inject({target: {tabId}, func: () => document.getElementsByTagName('*').length + ':' + (document.body ? document.body.textContent.length : 0)}); const now = r && r.result; if (now === was) return; was = now; await sleep(160); }
}
// May this be done? The limits say 'allow', 'deny' or 'ask', and 'ask' waits for the person. watch() can withdraw a question whose page
// moved on. o.amount is what a payment comes to.
const nameOf = cat => cat === 'numbers' ? 'Type a card, bank or ID number' : GBX_ACTS[cat][0];
async function permit(t, cat, text, watch, o = {}) {
  const {go, why} = gbxMay(lim(t), cat, {...o, sent: E.sentToday()});
  if (go === 'allow' || (go === 'ask' && t.allowed.has(cat) && !why)) return true;
  if (go === 'deny') { t.why = 'Stopped: under Limits, \u201c' + nameOf(cat) + '\u201d is set to never'; return false; }
  t.status = 'waiting';
  overlay(t, 'waiting', 'Glassbox Agent is waiting for approval');
  const said = await new Promise(res => {
    const timer = watch ? setInterval(async () => { const w = await watch().catch(() => 'gone'); if (w && t.ask) t.ask.done(w); }, 800) : null;
    t.ask = {cat, text, why, o, label: nameOf(cat), done: v => { clearInterval(timer); t.ask = null; res(v); }};
    E.changed();
  });
  t.status = 'running'; E.changed();
  if (said === 'always') { t.allowed.add(cat); return true; }
  if (said === 'once') return true;
  if (said === 'stale' || said === 'gone') return said;
  t.why = said === 'no' ? 'Stopped: under Limits, \u201c' + nameOf(cat) + '\u201d is set to never' : 'Stopped by you at: ' + text;
  return false;
}
// A page is there when its own words are there. Many websites go on loading counters and advertisements for ten seconds and more: that is not waited for.
const NAVS = new Map(); chrome.webNavigation.onBeforeNavigate.addListener(d => { if (!d.frameId) NAVS.set(d.tabId, {before: Date.now(), at: 0}); }); chrome.webNavigation.onCommitted.addListener(d => { if (!d.frameId) NAVS.set(d.tabId, {...(NAVS.get(d.tabId) || {}), at: Date.now()}); }); chrome.webNavigation.onErrorOccurred.addListener(d => { if (!d.frameId && NAVS.has(d.tabId)) NAVS.get(d.tabId).at = Date.now(); }); chrome.tabs.onRemoved.addListener(id => NAVS.delete(id));
// a new page was called, and its first word has not come yet (a slow website)
const underWay = tabId => { const n = NAVS.get(tabId); return !!n && n.before > (n.at || 0) && Date.now() - n.before < 12000; };
async function wordsThere(tabId) { const n = NAVS.get(tabId); if (!n || !n.at || n.at < (n.before || 0) || Date.now() - n.at < 900) return false; const r = await chrome.scripting.executeScript({target: {tabId}, func: () => document.readyState !== 'loading' && !!document.body && document.body.innerText.trim().length > 200}).then(r => r[0].result).catch(() => false); return r === true; }
async function settle(tabId, first = 0) {
  if (first) await sleep(first);
  for (let i = 0, dead = 0; i < 100; i++) { const tab = await chrome.tabs.get(tabId); if (tab.status === 'complete') return tab; if (i > 6 && i % 3 === 1 && await wordsThere(tabId)) return tab; if (tab.status === 'unloaded' && ++dead === 10) await chrome.tabs.reload(tabId).catch(() => {}); await sleep(100); }  // a tab the browser has put to sleep is woken
  return chrome.tabs.get(tabId);
}
// Go to an address and be there. The browser can drop such a request, or leave a tab with no process behind it (it happens
// when several tabs are opened at one moment): it is asked again, then the tab is loaded anew, then a fresh tab is used.
// A site that cannot be reached: Chrome puts a page of its own there, keeps the address, and lets no code run in it.
const NET = new Map(), SAYS = {NAME_NOT_RESOLVED: 'there is no site with this name', INTERNET_DISCONNECTED: 'this computer is not on the network', CONNECTION_REFUSED: 'it takes no connections', TIMED_OUT: 'it does not answer', CONNECTION_TIMED_OUT: 'it does not answer'};
chrome.webNavigation.onErrorOccurred.addListener(d => { if (!d.frameId) NET.set(d.tabId, String(d.error).replace(/^net::ERR_/, '')); });
async function noAnswer(tabId, url) { const e = await chrome.scripting.executeScript({target: {tabId}, func: () => 1}).then(() => '', x => String(x.message)); if (!/error page/i.test(e)) return ''; const n = NET.get(tabId) || ''; return hostOf(url).replace(/^www\./, '') + ' could not be opened: ' + (SAYS[n] || n.toLowerCase().replace(/_/g, ' ') || 'it does not answer'); }
async function visit(t, url) {
  keepOut(t, url); t.loaded = true; const was = (await chrome.tabs.get(t.tabId)).url; if (/^https?:/.test(was)) await leaveFreely(t);
  if (/^https?:/.test(was)) await realOn(t).catch(() => {});  // the tab is held before the page comes, so that a message box while it loads can be answered
  for (let k = 0; k < 4; k++) {
    if (k < 2) await chrome.tabs.update(t.tabId, {url}); else if (k === 2) await chrome.tabs.reload(t.tabId).catch(() => {});
    else { const old = t.tabId, mine = t.own.includes(old); await ownTab(t, url, (await chrome.tabs.get(old)).active && !t.auto); if (mine) chrome.tabs.remove(old).catch(() => {}); }
    let left = url === was, dead = 0;
    for (const start = Date.now(); Date.now() - start < 12000;) {
      const tab = await chrome.tabs.get(t.tabId); left = left || tab.status === 'loading' || tab.url !== was; dead = tab.status === 'unloaded' ? dead + 1 : 0;
      if (left && tab.status === 'complete' && (tab.url !== was || url === was || Date.now() - start > 400)) return tab;
      if (left && Date.now() - start > 1000 && tab.url !== was && await wordsThere(t.tabId)) return tab;
      if (dead > 8 || (!left && Date.now() - start > 1600)) break;  // nothing is coming
      await sleep(Date.now() - start < 300 ? 15 : 50);
    }
    if (left && !dead) break;  // it is loading, only slowly
  }
  return settle(t.tabId);
}
// A message box that was open before the agent came holds the whole page up, and nobody can answer it from outside. The page is loaded once more, now
// with somebody there to answer. Once the agent is connected to the tab there is no need for this: then it answers such boxes itself.
async function unblock(t) {
  const tab = t.tabId ? await chrome.tabs.get(t.tabId).catch(() => null) : null; if (!tab || !E.set.real || !chrome.debugger || steady.has(tab.id) || held.has(tab.id) || !/^(?:https?|file):/.test(tab.url || '')) return false;
  const alive = ms => Promise.race([chrome.scripting.executeScript({target: {tabId: tab.id}, func: () => 1, injectImmediately: true}).then(() => true, () => true), sleep(ms).then(() => false)]);
  if (await alive(1500) || await alive(2500)) return false; held.add(tab.id);
  try { E.log(t, {t: 'note', text: 'A message box holds this page up. I load the page again to get past it.'}); const on = realOn(t).catch(() => false); await sleep(400); await chrome.tabs.reload(tab.id).catch(() => {}); await sleep(200); await settle(tab.id); await on; t.noReal = 0; t.saidScript = false; return true; } finally { held.delete(tab.id); }
}
// after asking the browser to go somewhere: wait until it has really left, then until the new page is there
async function moved(tabId, before) {
  for (let i = 0; i < 80; i++) { const tab = await chrome.tabs.get(tabId); if (tab.url !== before || tab.status === 'loading') break; await sleep(50); }
  return settle(tabId);
}
// ---------------------------------------------------------------- real mouse and keyboard
// Clicks and keys go through chrome.debugger, so the page gets the same input as from a person's own mouse and
// keyboard. Chrome shows a bar while it is on; its Cancel button stops the tasks. A tab that is not in front, or in a
// minimised window, is told that it is looked at (focus emulation and a tiny picture stream), so the input arrives there too.
// Where Chrome refuses, the control is used by script and the log says so once.
const wired = new Map(), steady = new Set();  // tab id -> the promise of being connected; the tabs where that is done
const unseen = new Set();  // tabs that nobody looks at
let barGone = 0;  // when the last tab was let go: Chrome's bar stays for five seconds more, and while it is there nothing moves
const cdp = (tabId, method, args = {}) => late(chrome.debugger.sendCommand({tabId}, method, args), unseen.has(tabId) ? 10000 : 3000, 'the browser did not take the input in time');
async function realOn(t) {
  if (!E.set.real || !chrome.debugger) return false; if (t.noReal) { if (Date.now() - t.noReal < 60000) return false; t.noReal = 0; }
  const say = why => { if (!t.saidScript && !t.auto) { t.saidScript = true; E.log(t, {t: 'note', text: 'Working by script, without the real mouse: ' + why}); } return false; };
  const tab = await chrome.tabs.get(t.tabId), win = await chrome.windows.get(tab.windowId);
  const away = !tab.active || win.state === 'minimized';
  const bar = wired.size > 0 || Date.now() - barGone < 4000;
  if (!wired.has(tab.id)) wired.set(tab.id, (async () => { const tall = () => inject({target: {tabId: tab.id}, func: () => innerHeight}, 1500).then(r => (r[0] && r[0].result) || 0, () => 0), was = away || bar ? 0 : await tall(); await chrome.debugger.attach({tabId: tab.id}, '1.3'); const at = Date.now();
    await cdp(tab.id, 'Page.enable').catch(() => {}); await cdp(tab.id, 'Page.setInterceptFileChooserDialog', {enabled: true}).catch(() => {});
    await cdp(tab.id, 'Emulation.setFocusEmulationEnabled', {enabled: true}); await gbxWatch(tab.id).catch(() => {}); if (was) while (Date.now() - at < 300 && await tall() === was) await sleep(15); })());  // the bar moves the page down, once
  try { await wired.get(tab.id); steady.add(tab.id); (t.wires = t.wires || new Set()).add(tab.id);
    if (away !== unseen.has(tab.id)) { if (away) { unseen.add(tab.id); await cdp(tab.id, 'Page.startScreencast', {format: 'jpeg', quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 1000}).catch(() => {}); } else { unseen.delete(tab.id); cdp(tab.id, 'Page.stopScreencast').catch(() => {}); } }
    return true; }
  catch (e) { wired.delete(tab.id); return say(String(e.message || e)); }
}
function unwire(t) { for (const id of t.wires || []) { if (E.tasks.some(x => x !== t && !x.ended && x.wires && x.wires.has(id))) continue;
  barGone = Date.now(); wired.delete(id); steady.delete(id); unseen.delete(id); gbxUnwatch(id); chrome.debugger.detach({tabId: id}).catch(() => {}); } }
if (chrome.debugger) chrome.debugger.onDetach.addListener((src, reason) => { if (wired.has(src.tabId)) barGone = Date.now(); wired.delete(src.tabId); steady.delete(src.tabId); unseen.delete(src.tabId); gbxUnwatch(src.tabId);
  if (reason === 'canceled_by_user') E.tasks.filter(t => !t.ended && t.wires && t.wires.has(src.tabId)).forEach(t => { t.why = 'Stopped by you from the browser\u2019s bar'; E.stop(t); }); });
// A message box of the page stops the page and everything that waits for it. While the agent holds the tab it answers the box itself: a
// message is taken note of, "Are you sure?" and "Leave this page?" get a yes when nobody is waited for, a question for text gets what stood there.
if (chrome.debugger) chrome.debugger.onEvent.addListener((src, what, p) => {
  if (what === 'Page.screencastFrame') return void chrome.debugger.sendCommand({tabId: src.tabId}, 'Page.screencastFrameAck', {sessionId: p.sessionId}).catch(() => {});
  // a button that opens the computer's window for files: the window stays shut, and the page gets the file the order means (H.press in hands.js)
  if (what === 'Page.fileChooserOpened') { const t = E.tasks.find(x => !x.ended && (x.tabId === src.tabId || (x.wires && x.wires.has(src.tabId)))); if (t) t.chooser = {tabId: src.tabId, node: p.backendNodeId, multiple: p.mode === 'selectMultiple'}; return; }
  if (what !== 'Page.javascriptDialogOpening') return; const t = E.tasks.find(x => !x.ended && (x.tabId === src.tabId || (x.wires && x.wires.has(src.tabId)))); if (!t) return;
  let mine = ''; if (p.type === 'prompt') try { mine = E.promptFor(t, String(p.message || ''), p.defaultPrompt || ''); } catch (e) { E.trouble('prompt', e); }
  // a question for text with nothing to say, and a box that came up while the agent only looked around, get a no
  const yes = p.type === 'alert' || p.type === 'beforeunload' || !!mine || (!mayAsk(t) && !t.glance && (p.type !== 'prompt' || !!p.defaultPrompt)); if (p.type === 'prompt') t.prompted = {text: String(p.message || '').slice(0, 200), value: mine || (yes ? p.defaultPrompt || '' : ''), mine: !!mine};
  chrome.debugger.sendCommand({tabId: src.tabId}, 'Page.handleJavaScriptDialog', {accept: yes, ...(p.type === 'prompt' ? {promptText: mine || p.defaultPrompt || ''} : {})}).catch(() => {});
  E.log(t, {t: 'note', text: 'The page said \u201c' + String(p.message).slice(0, 200) + '\u201d. I answered ' + (mine ? '\u201c' + mine.slice(0, 80) + '\u201d' : yes ? 'yes' : 'no') + '.'}); });
async function realMouse(tabId, x, y, press = true, how = '', mods = []) {
  await cdp(tabId, 'Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
  if (!press) return; const button = how === 'rightclick' ? 'right' : 'left', buttons = how === 'rightclick' ? 2 : 1, modifiers = mods.reduce((a, k) => a | ({Alt: 1, Control: 2, Meta: 4, Shift: 8}[k] || 0), 0), held = k => ({key: k, code: k + 'Left', windowsVirtualKeyCode: {Shift: 16, Control: 17, Alt: 18, Meta: 91}[k]});
  for (const k of mods) await cdp(tabId, 'Input.dispatchKeyEvent', {type: 'rawKeyDown', ...held(k), modifiers});
  for (let n = 1; n <= (how === 'doubleclick' ? 2 : 1); n++) {
    await cdp(tabId, 'Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button, buttons, clickCount: n, modifiers});
    await cdp(tabId, 'Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button, clickCount: n, modifiers}).catch(() => {}); }  // the click may already have closed the page
  for (const k of mods) await cdp(tabId, 'Input.dispatchKeyEvent', {type: 'keyUp', ...held(k)}).catch(() => {});
}
// Take hold of something, carry it to another spot in small steps, let go.
// there: () => is it over its place? asked before it is let go; a list makes room when something is carried over it, and each has its own idea of when
async function realDrag(tabId, a, b, slow, there, size) {
  const ev = (type, x, y, o = {}) => cdp(tabId, 'Input.dispatchMouseEvent', {type, x, y, ...o}), n = slow ? 24 : 12;
  await ev('mouseMoved', a.x, a.y); await ev('mousePressed', a.x, a.y, {button: 'left', buttons: 1, clickCount: 1}); await sleep(60);
  for (let i = 1; i <= n; i++) { await ev('mouseMoved', a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, {button: 'left', buttons: 1}); await sleep(slow ? 25 : 8); }
  await ev('mouseMoved', b.x, b.y, {button: 'left', buttons: 1}); await sleep(60); let at = b;
  if (there && !await there()) { const [w, h] = size, sx = b.x < a.x ? -1 : 1, sy = b.y < a.y ? -1 : 1, go = async p => { for (let i = 1; i <= 4; i++) { await ev('mouseMoved', at.x + (p.x - at.x) * i / 4, at.y + (p.y - at.y) * i / 4, {button: 'left', buttons: 1}); await sleep(12); } at = p; await sleep(60); }; let ok = false;
    for (const [p, q] of [[.32, .32], [-.32, -.32], [.32, -.32], [-.32, .32], [.45, 0], [-.45, 0], [0, .45], [0, -.45], [0, 0]]) { await go({x: b.x + sx * p * w, y: b.y + sy * q * h}); if (ok = await there()) break; } if (!ok) await go(b); }
  await ev('mouseReleased', at.x, at.y, {button: 'left', clickCount: 1}).catch(() => {});
}
// The way of the mouse with the button held down: a line, a circle, a signature
async function realPath(tabId, path) {
  const ev = (type, p, o = {}) => cdp(tabId, 'Input.dispatchMouseEvent', {type, x: p.x, y: p.y, ...o}); await ev('mouseMoved', path[0]); await ev('mousePressed', path[0], {button: 'left', buttons: 1, clickCount: 1});
  for (const p of path.slice(1)) { await ev('mouseMoved', p, {button: 'left', buttons: 1}); await sleep(4); } await ev('mouseReleased', path[path.length - 1], {button: 'left', clickCount: 1}).catch(() => {});
}
const VK = {Enter: 13, Escape: 27, Tab: 9, ' ': 32, Backspace: 8, Delete: 46, PageDown: 34, PageUp: 33, Home: 36, End: 35, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39};
async function realKey(tabId, keys) {  // 'Enter', 'a', 'Control+a', 'Control+Shift+k'
  const parts = keys.split(/\+(?=.)/), key = parts.pop(), modifiers = parts.reduce((a, p) => a | ({Alt: 1, Control: 2, Meta: 4, Shift: 8}[p] || 0), 0);
  const text = modifiers & 7 ? '' : key === 'Enter' ? '\r' : key.length === 1 ? key : '', up = key.toUpperCase(), does = modifiers & 6 ? {a: 'selectAll', c: 'copy', x: 'cut', v: 'paste', z: 'undo', y: 'redo'}[key.toLowerCase()] : '';
  const k = {key, windowsVirtualKeyCode: VK[key] || (/^[A-Z0-9]$/.test(up) ? up.charCodeAt(0) : 0), code: key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? 'Key' + up : /^\d$/.test(key) ? 'Digit' + key : key.length > 1 ? key : '', ...(modifiers ? {modifiers} : {}), ...(does ? {commands: [does]} : {})};
  await cdp(tabId, 'Input.dispatchKeyEvent', {type: text ? 'keyDown' : 'rawKeyDown', ...k, ...(text ? {text} : {})});
  await cdp(tabId, 'Input.dispatchKeyEvent', {type: 'keyUp', ...k}).catch(() => {});
}
const landed = (tabId, frameId) => Promise.race([inject({target: {tabId, frameIds: [frameId || 0]}, func: () => globalThis.gbxLanded ? gbxLanded() : true}).then(x => x[0].result === null ? true : x[0].result), sleep(1200).then(() => true)]).catch(() => true);
// Is it still the very same page? A site may answer a search by loading the address it already had.
const sameDoc = async (t, url) => { const tab = await chrome.tabs.get(t.tabId); if (tab.url !== url || tab.status === 'loading') return false;
  return inject({target: {tabId: t.tabId}, func: () => !!window.__gbxHere}).then(x => x[0].result).catch(() => false); };
// A click made by script may not open a window: Chrome wants a person's own click for that. The address it asked for is kept,
// and the agent opens the tab itself.
// The page's own message boxes would stop everything. "Are you sure?" is answered with what the person allowed: yes when they have
// said yes to this press, otherwise no, and the question is kept, so that it can be put to them (askedBy).
const keepOpens = (t, frameId, yes = false) => inject({target: {tabId: t.tabId, frameIds: [frameId || 0]}, world: 'MAIN', args: [yes], func: yes => {
  window.__gbxMine = {yes, until: Date.now() + 6000}; delete document.documentElement.dataset.gbxAsked; if (window.__opensKept) return; window.__opensKept = true;  // after a press of the agent, and only then
  const mine = () => window.__gbxMine.until > Date.now(), keepText = (k, m) => { document.documentElement.dataset[k] = String(m).slice(0, 300); }, {alert, confirm} = window;
  window.alert = function (m) { return mine() ? keepText('gbxTold', m) : alert.apply(window, arguments); };
  window.confirm = function (m) { if (!mine()) return confirm.apply(window, arguments); if (!window.__gbxMine.yes) keepText('gbxAsked', m || 'Are you sure?'); return window.__gbxMine.yes; };
  const was = window.open, keep = u => { try { document.documentElement.dataset.gbxOpen = new URL(u, document.baseURI).href; } catch (e) {} };
  window.open = function (u) { const w = was.apply(this, arguments); if (w || !mine()) return w; if (u && u !== 'about:blank') keep(u);
    return {closed: false, focus() {}, close() {}, blur() {}, postMessage() {}, document: {write() {}, close() {}}, get location() { return {set href(v) { keep(v); }, assign: keep, replace: keep}; }, set location(v) { keep(v); }}; };
}}, 3000).catch(() => {});
const askedBy = (t, frameId) => inject({target: {tabId: t.tabId, frameIds: [frameId || 0]}, func: () => { const d = document.documentElement.dataset, r = {ask: d.gbxAsked || '', told: d.gbxTold || ''}; delete d.gbxAsked; delete d.gbxTold; return r; }}, 3000).then(x => x[0].result || {}).catch(() => ({}));
// a page with a half filled form asks "Leave this page?"; the agent leaves without being asked
const leaveFreely = t => inject({target: {tabId: t.tabId, allFrames: true}, world: 'MAIN', func: () => { window.onbeforeunload = null; addEventListener('beforeunload', e => { e.stopImmediatePropagation(); delete e.returnValue; }, true); }}, 4000).catch(() => {});
async function openKept(t, frameId) {
  const [r] = await inject({target: {tabId: t.tabId, frameIds: [frameId || 0]}, func: () => { const d = document.documentElement.dataset, u = d.gbxOpen; delete d.gbxOpen; return u || ''; }}, 3000).catch(() => [{}]);
  if (!r || !/^(https?|file):/.test(r.result || '')) return false;
  const tab = await ownTab(t, r.result, t.mode !== 'fast' && !t.auto); E.log(t, {t: 'note', text: 'The button opens a new tab; the task follows it.'}); await settle(tab.id, 100); return true;
}
async function realDo(t, step, r) {
  const id = t.tabId, d = r.real, inPage = (func, args) => inject({target: {tabId: id, frameIds: [r.frameId || 0]}, func, args}).then(x => x[0].result);
  if (d.do === 'hover') return realMouse(id, d.x, d.y, false);
  if (d.do === 'drag') { const q = step.slots; return realDrag(id, d, d.to, t.mode !== 'fast', q && (() => inPage(q => { const x = gbxSeekDo(q.l[q.me], 'gap', q); return !x.ok || x.gap === q.to; }, [q]).catch(() => true)), q && [q.at[q.to].w, q.at[q.to].h]); } if (d.do === 'draw') return realPath(id, d.path);
  await realMouse(id, d.x, d.y, true, d.do, step.mods); if (d.do === 'rightclick') { r.again = await inPage(() => { const l = globalThis.__gbxLand; return !!l && l.missed && (l.other || !l.t.isConnected); }, []).catch(() => false); return; }
  { const hit = await landed(id, r.frameId); if (hit === 'gone') { r.again = true; return; } if (hit === false) r.entry.note = 'The page moved under the mouse, so this was pressed by script.'; else if (hit === 'stayed') r.entry.note = 'The page asked whether to leave it. I stayed, and pressed again.'; }
  if (d.pick) { let spot = null; for (let i = 0; i < 8 && !spot; i++) { await sleep(150); spot = await inPage(v => gbxOption(v), [step.value]); }
    if (!spot) throw new Error('the opened list has no option \u201c' + step.value + '\u201d'); return realMouse(id, spot.x, spot.y); }
  if (d.do !== 'type' && d.do !== 'clear') return;
  if (!await inPage(i => gbxSelectIn(i), [d.id])) throw new Error('the field did not take the cursor');
  await realKey(id, 'Backspace');
  if (d.do === 'clear') return;
  const v = String(step.value == null ? '' : step.value);
  const keys = async () => { for (const ch of v) { if (t.stopAsked) throw STOP; await realKey(id, ch); if (t.mode === 'human') await sleep(35); } }, holds = () => inPage((i, x) => gbxHolds(i, x), [d.id, v]).catch(() => true);
  const anew = x => inPage((i, x) => !!(globalThis.gbxRedrawn && gbxRedrawn(i, x)), [d.id, x]).catch(() => false);
  if (v && await anew()) await cdp(id, 'Input.insertText', {text: v});
  else if (v.length > 200 || /[\n\r]/.test(v)) await cdp(id, 'Input.insertText', {text: v});
  else if (t.mode !== 'fast' || v.length < 4) await keys();
  else { await cdp(id, 'Input.insertText', {text: v.slice(0, -1)}); await realKey(id, v.slice(-1)); if (!await holds() && await inPage(i => gbxSelectIn(i), [d.id])) { await realKey(id, 'Backspace'); await keys(); } }
  if (v && v.length < 200 && await anew(v)) await cdp(id, 'Input.insertText', {text: v});
  if (!await holds()) r.entry.note = 'The field changed what was typed.';
  if (step.enter) await realKey(id, 'Enter');
}
async function overlay(t, state, text) {
  try { await inject({target: {tabId: t.tabId}, func: (s, x) => globalThis.gbxOverlay && gbxOverlay(s, x), args: [state, text]}); } catch (e) {}
}

// ---------------------------------------------------------------- pages
// Run gbxAct in every frame of the task's tab (loading the core where it is missing) and return what each frame said.
const LAME = new Map();  // tabs with a frame that does not answer: for a minute only the page itself is asked
async function callPage(t, step, o, frameIds) {
  t.beat = Date.now(); if (step.at && !frameIds) frameIds = [step.at.frame || 0]; const lame = !frameIds && LAME.get(t.tabId) > Date.now();
  const fn = (s, o, brain) => { if (typeof globalThis.gbxAct !== 'function' || (brain === 'nn' && !globalThis.GBX_NN)) return '__need'; globalThis.GBX_BRAIN = brain; return gbxAct(s, o); };
  const run = (target, ms) => inject({target, func: fn, args: [step, o, t.brain]}, ms);
  let res;
  try { res = await run(frameIds ? {tabId: t.tabId, frameIds} : lame ? {tabId: t.tabId} : {tabId: t.tabId, allFrames: true}, frameIds || lame ? 20000 : 2500); }
  catch (e) { res = await run({tabId: t.tabId}, 20000); if (!frameIds && !lame && /does not answer/.test(String(e.message))) LAME.set(t.tabId, Date.now() + MIN_); }
  const need = res.filter(r => r.result === '__need').map(r => r.frameId);
  for (const frameId of need) {
    try { await inject({target: {tabId: t.tabId, frameIds: [frameId]}, files: t.brain === 'nn' ? [...CORE, 'core/agent_nn.js'] : CORE});
      const [r] = await run({tabId: t.tabId, frameIds: [frameId]}); res = res.filter(x => x.frameId !== frameId).concat([r]); } catch (e) {}
  }
  return res.filter(r => r.result && r.result !== '__need').map(r => ({...r.result, frameId: r.frameId})).sort((a, b) => a.frameId - b.frameId);
}
const avoidOf = t => standing(t).filter(r => r.type === 'avoid').flatMap(r => r.q);
function standing(t) {  // the rules that hold for the whole task: its own, then the person's standing rules
  const own = t.steps.filter(s => s.standing), all = E.rules ? gbxParseTask(E.rules).filter(s => s.standing && (lim(t).guard.rules || !['never', 'stopif'].includes(s.type))) : [];
  return own.concat(all.map(s => ({...s, id: 'g' + s.id}))).map(s => ({id: s.id, type: s.type === 'never' ? 'avoid' : s.type === 'stopif' ? 'stop' : s.type, q: s.q, v: s.v, say: s.say, src: s.src, text: s.text, on: true}));
}
async function stopRules(t) {
  const texts = standing(t).filter(r => r.type === 'stop');
  if (!texts.length || !t.tabId) return;
  const tab = await chrome.tabs.get(t.tabId).catch(() => null);
  if (!tab || !readable(tab.url)) return;
  const rs = await callPage(t, {type: 'pagehas', texts: texts.flatMap(r => r.q)}, {}).catch(() => []);
  const hit = rs.find(r => r.hit);
  if (hit) { t.why = 'Your rule stopped the task: the page says \u201c' + hit.hit + '\u201d'; throw STOP; }
}
// The languages of the page, from what it says of itself and from the words on its buttons.
function langsOf(r) { const said = gbxLangCode(r.lang), g = gbxGuessLang(r.names || []); return [...new Set([g && g[1] > 2 && g[0] !== said ? g[0] : '', GBX_WORDS.send[said] ? said : '', g ? g[0] : '', 'en'].filter(Boolean))].slice(0, 3); }
// 'buy', 'remove', 'account', 'submit' or '': what using this control does to the world outside the browser.
function riskOf(step, r) {
  const on = r.on; if (!on) return '';
  const own = gbxRisk(on.label, {langs: langsOf(r), submit: !!on.sub, link: !!on.link, form: on.form || {}, pays: !!on.pays}) || (step.type === 'submit' && !(on.form && (on.form.search || on.form.login)) ? 'submit' : ''); if (own) return own;
  // a button without a name: what the agent knows of it (it sends what was typed), or what its picture shows (a bin), counts like a name
  return step.as || (step.looks && ['click', 'pick', 'submit'].includes(step.type) && !(on.form && on.form.search) ? gbxRisk(step.looks, {langs: ['en'], submit: !!on.sub, form: on.form || {}}) : '') || '';
}
// What a payment comes to, as far as the page says it.
const costOf = (t, label) => inject({target: {tabId: t.tabId}, func: () => globalThis.gbxTotals ? gbxTotals() : []}, 5000).then(x => { const own = gbxAmounts(label); if (own.length) return own[own.length - 1]; const l = x[0].result || [];
  let due = null; const all = []; for (const row of l) { const a = gbxAmounts(row.text, row.lang); if (!a.length) continue; if (gbxMeaning(row.head, [gbxLangCode(row.lang), 'en']).total) return a[a.length - 1]; if (!due && DUE.test(row.head)) due = a[a.length - 1]; all.push(...a); }
  // no line says "total": the one that says what is due, or the only sum there is
  return due || (all.length && all.every(x => x.n === all[0].n) ? all[0] : null); }).catch(() => null);
const DUE = /(?<!\p{L})(?:(?:amount|balance|sum|total)\s+(?:due|payable|owed)|due|to\s+pay|payable|you\s+pay|amount|balance|\u00e5\s+betale|bel\u00f8p(?:et)?|sum|zu\s+zahlen|f\u00e4llig|betrag|\u00e0\s+(?:payer|r\u00e9gler)|montant|a\s+pagar|importe|da\s+pagare|importo|valor|te\s+betalen|bedrag|att\s+betala|belopp|at\s+betale|bel\u00f8b|do\s+zap\u0142aty|kwota|\u043a\s+\u043e\u043f\u043b\u0430\u0442\u0435|\u0441\u0443\u043c\u043c\u0430|\u0434\u043e\s+\u0441\u043f\u043b\u0430\u0442\u0438|\u0441\u0443\u043c\u0430|\u00f6denecek|tutar|jumlah|s\u1ed1\s+ti\u1ec1n|\u0627\u0644\u0645\u0628\u0644\u063a)(?!\p{L})|\u5e94\u4ed8|\u61c9\u4ed8|\u91d1\u989d|\u91d1\u984d|\u5408\u8a08|\u304a\u652f\u6255\u3044|\uacb0\uc81c|\uae08\uc561|\u0e22\u0e2d\u0e14/iu;

// One step on the page: wait for the page, find the control (retrying while the page settles), ask if needed, act, record.
async function pageStep(t, step, o = {}) {
  await within(t);
  const pace = PACE[t.mode], passive = ['read', 'waitfor', 'find', 'results', 'summary'].includes(step.type), slow = ['pick', 'results', 'media'].includes(step.type);
  let deadline = Date.now() + (step.type === 'waitfor' ? 20 : slow && !o.timeout ? Math.max(step.type === 'media' ? 20 : 10, t.timeout) : o.timeout || t.timeout) * 1000;
  for (;;) {
    if (t.stopAsked) throw STOP;
    const tab = await settle(t.tabId);
    if (/^consent\./.test(hostOf(tab.url)) && step.type !== 'cookies') { if (often(t, 'consent', hostOf(tab.url)) > 5) return {ok: false, why: hostOf(tab.url) + ' does not let me past its cookie question'}; if (!await cookieWall(t)) return {ok: false, stop: true}; deadline = Date.now() + t.timeout * 1000; continue; }
    if (!readable(tab.url)) return {ok: false, why: 'The agent cannot read this kind of page (' + (tab.url || 'empty tab').slice(0, 40) + '). Open a web page first'};
    { const x = barred(t, tab.url); if (x) return {ok: false, why: 'You told me to stay away from ' + x}; }
    const opts = {avoid: avoidOf(t), secret: !!o.secret, human: t.mode === 'human'};
    const rs = await callPage(t, step, {...opts, dry: !passive}).catch(e => [{ok: false, why: String(e.message || e)}]);
    if (rs.some(r => r.verify) || /google\.[a-z.]+\/sorry\//.test(tab.url)) { if (!await humanWall(t)) return shutOut(t); deadline = Date.now() + t.timeout * 1000; continue; }
    const good = rs.filter(r => r.ok).sort((a, b) => ((b.entry || {}).score || 0) - ((a.entry || {}).score || 0))[0];
    if (!good) {
      if (Date.now() < deadline && !rs.some(r => r.retry === undefined && r.why)) { await sleep(200); continue; }
      if (t.from && step.target && step.target.text && await chrome.tabs.get(t.from).catch(() => null)) { const here = t.tabId, back = t.from; t.tabId = back; t.from = 0;
        if ((await callPage(t, step, {...opts, dry: true}).catch(() => [])).some(r => r.ok)) { E.log(t, {t: 'note', text: 'What I need is on the page that opened this one, so I go back to it.'}); deadline = Date.now() + t.timeout * 1000; continue; } t.tabId = here; t.from = back; }
      const bad = rs.find(r => r.why) || {}, seen = [...new Set(rs.flatMap(r => r.seen || []))].slice(0, 5);
      if (t.interactive && seen.length && step.target && step.target.text && !o.noAsk && mayAsk(t)) { const name = await whichOne(t, 'I can\u2019t find \u201c' + step.target.text + '\u201d. Did you mean one of these?', seen); if (!name && !mayAsk(t)) continue;  // switched off while the question stood
        if (name) { E.log(t, {t: 'note', text: 'You chose \u201c' + name + '\u201d.'}); step = {...step, target: {text: name, role: '', ord: 0, near: ''}}; deadline = Date.now() + t.timeout * 1000; continue; }
        return {ok: false, stop: true}; }
      return {ok: false, gone: !!bad.gone, why: bad.why || 'The page did not answer', seen, names: rs.flatMap(r => r.names || []), lang: bad.lang || '', missing: !!(step.target && step.target.text && bad.retry)};
    }
    if (passive) {
      if (['read', 'results', 'summary'].includes(step.type)) { const out = rs.filter(r => r.ok && r.out && (r.frameId === 0 || step.what === 'target' || step.what === 'selection')).map(r => r.out).join('\n'); t.outputs.push({title: step.text, text: out}); E.log(t, {t: 'out', title: step.text, text: out.slice(0, 400)}); }
      else if (good.out) E.log(t, {t: 'note', text: good.out});
      act(t, good.entry);
      return good;
    }
    if (good.wall === 'cookies' && often(t, 'cookies', hostOf(tab.url)) < 4) { if (!await cookieWall(t)) return {ok: false, stop: true}; deadline = Date.now() + t.timeout * 1000; continue; }
    const e = good.entry, risk = e.submit = riskOf(step, good), cat = risk || (o.numbers ? 'numbers' : o.secret || (e.secretField && step.a === 'type') ? 'credentials' : CAT_OF[step.type] || 'interact');
    { const x = e.href && ['click', 'pick'].includes(step.type) ? barred(t, e.href) : ''; if (x) return {ok: false, why: 'You told me to stay away from ' + x}; }
    // "... but do not send it": the last button stays with the person, whatever part of me is about to press it
    if (t.hold && ((t.hold.send !== false && (risk === 'submit' || risk === 'buy' || (risk === 'account' && good.on && good.on.sub))) || (t.hold.save && good.on && gbxMeaning(good.on.label, langsOf(good)).save > 1))) return {ok: false, held: true, why: 'I did not press ' + (good.on && good.on.label ? '\u201c' + good.on.label.slice(0, 60) + '\u201d' : 'the last button') + ', as you said'};
    if (risk && risk !== 'remove' && good.box && t.boxAt !== tab.url) {  // a box to tick for humans: the person's to tick. Nobody there: it is pressed as it is, and the site decides
      if (await needYou(t, 'the page wants to know that you are human before this can be sent. Tick its box, then press Continue')) { deadline = Date.now() + t.timeout * 1000; continue; }
      t.boxAt = tab.url; E.log(t, {t: 'note', text: hostOf(tab.url) + ' has a box that only a human may tick. I leave it as it is and go on.'}); }
    const may = async (cat, text) => { if (pace.glide && gbxMay(lim(t), cat).go !== 'allow') await cursor(t, good, 220);
      return permit(t, cat, text, async () => { const tb = await chrome.tabs.get(t.tabId); return readable(tb.url) ? '' : 'gone'; }, cat === 'buy' ? {amount: await costOf(t, e.label)} : {}); };
    const ok = o.yes && o.yes === describe(e) ? true : await may(cat, describe(e));  // one yes is for one press, and that one has not happened yet
    if (ok === 'gone') return {ok: false, why: 'The tab left the page while the agent waited for approval'};
    if (ok !== true) return {ok: false, stop: true};
    if (pace.glide) await cursor(t, good, pace.glide);
    if (t.mode !== 'fast') overlay(t, 'working', 'Glassbox Agent: ' + step.text.slice(0, 60));
    const real = ['click', 'type', 'clear', 'select', 'check', 'uncheck', 'hover', 'submit', 'press', 'pick', 'cookies', 'closepopup', 'openmenu', 'doubleclick', 'rightclick', 'drag', 'draw'].includes(step.type) && await realOn(t);
    const presses = ['click', 'pick', 'submit', 'press', 'check', 'uncheck', 'doubleclick'].includes(step.type), sure = !!risk || step.sure; if (presses) await keepOpens(t, good.frameId, sure);
    if (real && step.type === 'press') { await realKey(t.tabId, step.key); act(t, {...good.entry, by: 'mouse'}); await settle(t.tabId, pace.after); return good; }
    if (o.mustGo) await inject({target: {tabId: t.tabId}, func: () => { window.__gbxHere = 1; }}).catch(() => {});
    if (risk) { t.sending = {what: describe(e), url: tab.url, at: Date.now()}; await E.saveRun(t, true); }
    const wasTab = t.tabId, wasUrl = (await chrome.tabs.get(t.tabId)).url; if (real) await gbxWatch(wasTab).catch(() => {}); t.pressAt = performance.now(); t.rest = null;
    const mayOpen = !real && presses;
    const [r] = await callPage(t, step, {...opts, real}, [good.frameId]).catch(err => [{ok: false, why: String(err.message || err)}]);
    if (!r || !r.ok) { if (r && r.retry && Date.now() < deadline) { await sleep(200); continue; } return {ok: false, why: (r && r.why) || 'The page changed before the action could be done'}; }
    if (r.real) {
      try { await realDo(t, step, r); r.entry.by = 'mouse'; }
      catch (err) { if (err === STOP) throw err; const now = await chrome.tabs.get(t.tabId).catch(() => null); if (!now) return {ok: false, why: 'The tab was closed'}; if (now.url !== wasUrl) act(t, r.entry); else if (!t.noReal) { t.noReal = Date.now(); wired.delete(t.tabId); E.log(t, {t: 'note', text: 'The real mouse did not answer, so I do it by script.'}); continue; } else return {ok: false, why: 'The real mouse or keyboard failed: ' + String(err.message || err)}; return r; }
      // the page drew itself anew in the very moment of the press, and something else lay under the mouse: that one heard nothing of it
      if (r.again) { if ((o.missed || 0) > 3) return {ok: false, gone: true, why: 'The page kept changing under the mouse'}; if (!o.missed) E.log(t, {t: 'note', text: 'The page changed just as I pressed, so nothing was pressed. I look again.'}); o = {...o, missed: (o.missed || 0) + 1, yes: describe(e)}; deadline = Math.max(deadline, Date.now() + 1200); continue; }
      act(t, r.entry);
      if (r.real.blank) for (let i = 0; i < 20 && t.tabId === wasTab; i++) await sleep(50);  // the new tab is on its way; the task follows it
    } else act(t, r.entry);
    if (presses && t.tabId === wasTab) {
      const said = await askedBy(t, good.frameId); if (said.told) E.log(t, {t: 'note', text: 'The page says: \u201c' + said.told + '\u201d'});
      if (said.ask) {  // "Are you sure?": the answer was no until now. What it asks tells what the press would do
        const k = gbxRisk(said.ask, {langs: langsOf(good)}) || 'submit', ok = await may(k, describe(e) + '. The page asks: \u201c' + said.ask + '\u201d'); if (ok !== true) return {ok: false, stop: ok !== 'gone', why: 'The tab left the page while the agent waited for approval'};
        step = {...step, sure: true}; deadline = Date.now() + t.timeout * 1000; continue; }
    }
    if (risk === 'submit' || risk === 'buy' || risk === 'account') await sentOne();
    if (r.openTab) {  // a link meant for a new tab: opened here, and the task goes with it
      const tab = await ownTab(t, r.openTab, t.mode !== 'fast' && !t.auto);
      E.log(t, {t: 'note', text: 'The link opens a new tab; the task follows it.'}); await settle(tab.id, 100); }
    else if (mayOpen && t.tabId === wasTab) await openKept(t, good.frameId);
    if (r.goHere) { await visit(t, r.goHere); }
    if (step.type === 'pick' && r.href && t.tabId === wasTab) {  // a page that swallowed the click is opened by its address
      for (let i = 0; i < 25 && (await chrome.tabs.get(t.tabId)).url === wasUrl; i++) await sleep(100);
      const got = (await chrome.tabs.get(t.tabId)).url, vid = u => (/[?&]v=([\w-]+)/.exec(u) || [])[1];
      if (got === wasUrl || (vid(r.href) && vid(got) !== vid(r.href))) { if (got !== wasUrl) E.log(t, {t: 'note', text: 'Something else opened, so the chosen one is opened by its address.'}); await visit(t, r.href); } }
    if (step.type === 'pick' && step.what === 'result') for (let i = 0; i < 40; i++) {  // search engines send you on through a page of their own
      const at = await chrome.tabs.get(t.tabId); if (at.status === 'complete' && hostOf(at.url) !== hostOf(wasUrl) && hostOf(at.url)) break; if (hostOf(r.href) === hostOf(wasUrl) && !/bing|google|duckduckgo/.test(hostOf(wasUrl))) break; await sleep(100); }
    if (step.enter && r.entry.search) for (let i = 0; i < 25 && (await chrome.tabs.get(t.tabId)).url === wasUrl; i++) await sleep(60);
    if (o.mustGo && await sameDoc(t, wasUrl) && (await chrome.tabs.get(t.tabId)).url === wasUrl) {  // the site did not react to Enter: once more, then its search button
      const still = async n => { for (let i = 0; i < n; i++) { await sleep(100); if (!await sameDoc(t, wasUrl)) return false; } return true; };
      if (r.real) await realKey(t.tabId, 'Enter');
      if (await still(15)) { const b = await pageStep(t, {type: 'click', a: 'click', target: {text: 'search', role: 'button', ord: 0, near: ''}, text: 'Press the search button'}, {noAsk: true, timeout: 1.5}); if (b.stop) return b;
        if (await still(15)) return {ok: false, why: 'The site did not react to the search'}; } }
    if (['click', 'open', 'close'].includes(r.entry.what) || step.enter) await calm(t, t.tabId === wasTab ? wasUrl : undefined);
    else await settle(t.tabId);
    t.sending = null;
    if (pace.after > 100) await sleep(pace.after);
    return r;
  }
}
function act(t, entry) { t.count++; E.log(t, {t: 'act', n: t.count, ...entry}); }
const describe = e => `${e.what} ${e.kind} \u201c${e.label}\u201d` + (e.text ? ' \u2192 \u201c' + e.text + '\u201d' : '');
async function cursor(t, r, ms) {
  if (!r.at) return;
  try { await inject({target: {tabId: t.tabId, frameIds: [r.frameId || 0]}, func: (x, y, l, m) => globalThis.gbxCursor && gbxCursor(x, y, l, m), args: [r.at.x, r.at.y, r.entry.what, ms]}); await sleep(ms + 60); } catch (e) {}
}

// ---------------------------------------------------------------- tabs: the agent knows the browser it is in
async function findTab(t, s) {
  const me = await chrome.tabs.get(t.tabId).catch(() => null);
  const mine = await chrome.tabs.query(me ? {windowId: me.windowId} : {lastFocusedWindow: true});
  if (s.index) return mine[s.index - 1] || null;
  if (s.rel) { const i = me ? me.index : 0; return s.rel === 'first' ? mine[0] : s.rel === 'last' ? mine[mine.length - 1] : mine[(i + (s.rel === 'next' ? 1 : -1) + mine.length) % mine.length]; }
  if (!s.which) return me;
  const want = gbxWords(s.which), all = await chrome.tabs.query({});
  const scored = all.filter(x => x.id !== t.tabId || all.length === 1).map(x => [Math.max(gbxLevel(want, x.title), gbxLevel(want, (x.url || '').replace(/[\/._?=&-]+/g, ' ')) - 0.5), x]).sort((a, b) => b[0] - a[0]);
  return scored.length && scored[0][0] > 0 ? scored[0][1] : null;
}
// ---------------------------------------------------------------- goals: look, let the planner choose, act, look again
const mark = (s, a, text, rule, state) => { // the plan on screen follows what is really done
  let x = s.subs.find(y => y.action === a && y.state === 'todo');
  if (!x) { x = {action: a, text}; const i = s.subs.findIndex(y => y.state === 'todo'); s.subs.splice(i < 0 ? s.subs.length : i, 0, x); }
  x.rule = rule; x.state = state; E.changed(); return x; };
async function look(t, g, mem) {
  const tab = await settle(t.tabId), host = hostOf(tab.url), bareHost = String(g.host || '').replace(/^www\./, ''), url = decodeURIComponent(tab.url || '').toLowerCase().replace(/\+/g, ' ');
  const seen = {here: !!bareHost && ('.' + host).endsWith('.' + bareHost), webresults: /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|search\.brave\.com)$/.test(host) && /[?&](q|p)=/.test(tab.url),
    human_wall: /google\.[a-z.]+\/sorry\//.test(tab.url), cookie_wall: /^consent\./.test(host)};
  seen.article = /(^|\.)wikipedia\.org$/.test(host) && !!mem.did.other_source;
  if (!readable(tab.url)) return seen;
  await calm(t);
  if (/(^|\.)youtube\.com$/.test(host)) {
    const who = gbxWords(g.q).join(''), handle = (/youtube\.com\/(?:@|c\/|channel\/)([^\/?#]+)/.exec(url) || [])[1], mine = !!handle && (!!mem.did.open_channel || handle.replace(/[^\p{L}\p{N}]/gu, '') === who);
    seen.results = url.includes('/results?') && gbxWords(g.q).every(w => url.includes(w));
    seen.videos = mine && /\/videos/.test(url); seen.channel = mine && !seen.videos;
  }
  const rs = await callPage(t, {type: 'observe', what: ['latest', 'play', 'channel'].includes(g.goal) ? 'video' : ''}, {}).catch(() => []), top = rs.find(r => r.frameId === 0 && r.ok);
  if (rs.some(r => r.verify)) seen.human_wall = true;
  if (top) for (const k of ['sees_item', 'sees_channel', 'sees_box', 'cookie_wall', 'popup', 'menu', 'more_below', 'sees_result']) seen[k] = seen[k] || top[k];
  if (noWall(t, host)) seen.cookie_wall = seen.cookie_wall && /^consent\./.test(host);
  return seen;
}
// A source that refuses is left, never argued with: Wikipedia for a question, another search engine for the rest.
async function elsewhere(t, g) {
  const was = (await chrome.tabs.get(t.tabId)).url, about = g.goal === 'answer' ? g.q.replace(/^(?:what|who|where|when|which|how|hva|hvem|hvor|n\u00e5r)(?:'s| is| are| was| were| er| var)?\s+/i, '').replace(/^(?:the|a|an)\s+/i, '') : g.q;
  await visit(t, g.goal === 'answer' ? 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(about) : 'https://www.bing.com/search?q=' + encodeURIComponent(about)); await calm(t); act(t, {what: 'open', kind: 'browser', label: g.goal === 'answer' ? 'wikipedia.org' : 'bing.com', rule: ''});
  if (g.goal === 'answer' && /[?&]search=/.test((await chrome.tabs.get(t.tabId)).url)) await pageStep(t, {type: 'pick', what: 'result', ord: 1, about, text: 'Open the best article'}, {timeout: 4});
}
// The first result that fits what was searched for. A search engine that wants a human check, or has nothing that fits, is
// left for the next source, and the log says so. On any other site the agent stays where it was sent.
async function firstResult(t, s) {
  const engine = u => /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|search\.brave\.com)$/.test(hostOf(u)), q = t.asked, step = {...s, about: q};
  if (!engine((await chrome.tabs.get(t.tabId)).url)) return pageStep(t, step);
  let r = {ok: false, why: 'No search engine gave a result for \u201c' + q + '\u201d'};
  for (const source of ['', 'https://www.bing.com/search?q=', 'https://en.wikipedia.org/w/index.php?search=']) {
    const was = (await chrome.tabs.get(t.tabId)).url;
    if (source && hostOf(source) === hostOf(was)) continue;
    if (source) { E.log(t, {t: 'note', text: r.why + '. Trying ' + hostOf(source).replace(/^www\./, '') + ' instead.'}); await visit(t, source + encodeURIComponent(q)); await calm(t); act(t, {what: 'open', kind: 'browser', label: hostOf(source), rule: ''});
      if (/wikipedia\.org\/wiki\//.test((await chrome.tabs.get(t.tabId)).url)) return {ok: true}; }  // straight to the article
    await calm(t);
    const seen = await callPage(t, {type: 'observe'}, {}).catch(() => []);
    if (seen.some(x => x.verify) || /\/sorry\//.test((await chrome.tabs.get(t.tabId)).url)) { r = {ok: false, why: hostOf(was) && !source ? hostOf(was).replace(/^www\./, '') + ' wants a human check' : 'This search engine wants a human check'}; continue; }
    r = await pageStep(t, step, {timeout: 6});
    if (r.ok || r.stop) return r;
  }
  return r;
}
async function pursue(t, s, g) {
  const mem = {did: {}, fail: g.only ? {search_web: 2, other_source: 2} : {}},  // only: on this site or not at all
    box = {type: 'type', a: 'type', value: g.q, vk: 'search', target: null, enter: true, text: s.text}; let last = '';
  s.subs = gbxForesee(g).map(x => ({...x, state: 'todo'}));
  globalThis.GBX_BRAIN = t.brain;
  for (let n = 0; n < 30; n++) {
    if (t.stopAsked) throw STOP;
    if (t.paused) await gate(t);
    if (g.host && (t.shut || []).some(h => h.replace(/^www\./, '') === g.host.replace(/^www\./, ''))) { mem.fail.open_site = 2; mem.fail.search_site = 2; }  // a site that wants to see a human is not tried again and again
    const now = await look(t, g, mem), facts = gbxPlanFacts(g, now, mem), next = gbxPlanNext(facts, mem, gbxPlanReached(g, now, mem)), a = next.action, text = gbxPlanSay(g, a);
    if ((a === 'done' || gbxPlanReached(g, now, mem)) && !now.cookie_wall) { s.subs = s.subs.filter(x => x.state !== 'todo'); return {ok: true}; }
    if (a === 'give_up') return {ok: false, why: 'I tried ' + (Object.keys({...mem.did, ...mem.fail}).length) + ' ways and could not finish: ' + (last || 'nothing here fits')};
    if (a === 'wait') { mem.did.wait = (mem.did.wait || 0) + 1; await sleep(700); continue; }
    const x = mark(s, a, text, next.rule, 'doing');
    E.log(t, {t: 'step', text: 'Next: ' + text, rule: next.rule, facts: facts.join(', ')});
    let r;
    if (a === 'open_site') { await visit(t, 'https://' + g.host + '/'); act(t, {what: 'open', kind: 'browser', label: g.host, rule: ''}); r = {ok: true}; }
    else if (a === 'search_site') { r = await pageStep(t, box, {mustGo: true});
      if (!r.ok && !r.stop) { const icon = await pageStep(t, {type: 'click', a: 'click', target: {text: 'search', role: '', ord: 0, near: ''}, text}, {noAsk: true, timeout: 2}); r = icon.stop ? icon : icon.ok ? await pageStep(t, box, {timeout: 3, mustGo: true}) : r; } }
    else if (a === 'search_web') r = await exec(t, {type: 'search', web: true, q: g.goal === 'answer' ? g.q : g.q + (g.host ? ' ' + g.host.replace(/^www\./, '') : ''), src: s.src || '', inGoal: true, text});
    else if (a === 'open_channel') r = await pageStep(t, {type: 'pick', what: 'channel', ord: 1, name: g.q, text});
    else if (a === 'open_videos') r = await exec(t, {type: 'channelvideos', text});
    else if (a === 'open_item') r = await pageStep(t, {type: 'pick', what: 'video', ord: 1, text});
    else if (a === 'open_result') r = await pageStep(t, {type: 'pick', what: 'result', ord: 1, about: g.q, text});
    else if (a === 'other_source') { await elsewhere(t, g); r = {ok: true}; }
    else if (a === 'read_out') r = await pageStep(t, {type: 'results', about: g.goal === 'answer' ? g.q : '', text});
    else if (a === 'cookies') { const ok = await cookieWall(t); r = {ok, stop: !ok}; if (ok) leaveWall(t, hostOf((await chrome.tabs.get(t.tabId)).url)); }
    else if (a === 'ask_person') { if (await humanWall(t)) r = {ok: true}; else if (!g.only && !mem.did.other_source) { await elsewhere(t, g); mem.did.other_source = 1; r = {ok: true}; } else return shutOut(t); }
    else r = {ok: false, why: 'The planner chose \u201c' + a + '\u201d, which does not fit here'};
    if (r.stop) return r;
    const tally = r.ok ? mem.did : mem.fail; tally[a] = (tally[a] || 0) + 1;
    x.state = r.ok ? 'done' : 'failed'; if (!r.ok) { last = r.why; E.log(t, {t: 'note', text: r.why + '. Looking for another way.'}); }
    if (r.ok && a === 'read_out' && g.goal === 'answer') { const tab = await chrome.tabs.get(t.tabId); if (/wikipedia\.org\/wiki\//.test(tab.url)) t.found = tab.title.replace(/ [-\u2013\u2014] Wikipedia.*$/, ''); }
    if (r.ok) { t.went = true; mem.did.wait = 0; if (g.goal === 'find' && a.startsWith('search')) t.asked = g.q; }
  }
  return {ok: false, why: 'Stopped after 30 looks without reaching the goal'};
}
// "Remove the post" is the button "Delete post", "log in" is "Sign in": the same act on the same thing in other words. One such name, and no second, or nothing.
function twinOf(want, names, lang) {
  const L = [...new Set(['en', gbxLangCode(lang)].filter(Boolean))];
  const key = s => { const w = gbxPlain(s).split(' ').filter(x => x && !/^(?:the|a|an|my|this|that|button|link|please|now|on|to|of|for)$/.test(x)), out = [];
    for (let i = 0; i < w.length;) { let n = Math.min(3, w.length - i), hit = ''; for (; n >= 1 && !hit; n--) { const m = gbxMeaning(w.slice(i, i + n).join(' '), L); hit = Object.keys(m).find(k => m[k] === 3) || ''; if (hit) break; } out.push(hit ? '=' + hit : w[i].replace(/(?<=.{3})s$/, '')); i += hit ? n : 1; }
    return out.sort().join(' '); };
  const k = key(want); if (!k || !k.includes('=')) return ''; const hits = names.filter(x => key(x) === k); return hits.length === 1 ? hits[0] : '';
}
// A control that is not in sight: the planner closes what is in the way, opens the menu, looks further down, loads the page again.
async function reach(t, step, o = {}) {
  const whole = o.timeout || Math.min(3, t.timeout), first = Math.min(0.6, whole);
  let r = await pageStep(t, step, {...o, noAsk: true, timeout: first}), twin = r.missing ? twinOf(step.target.text, r.names || [], r.lang) : '';
  // the name is right, only the kind of thing is another one: a "link" that is a coloured word, a "button" that is a link
  if (r.missing && !twin && step.target.role && (r.names || []).some(x => gbxPlain(x).trim() === gbxPlain(step.target.text).trim())) { const k = await pageStep(t, {...step, target: {...step.target, role: ''}}, {...o, noAsk: true, timeout: 0.1}); if (k.ok || k.stop) return k; }
  const still = r.missing && !twin && globalThis.gbxIdle && gbxWatched(t.tabId) ? await gbxIdle(t.tabId) : null;  // a page that has stood still for a while brings nothing new
  if (r.missing && !twin && whole > first && !(still && still.ready === 'complete' && still.idle > 900 && !still.pending)) { r = await pageStep(t, step, {...o, noAsk: true, timeout: whole - first}); twin = r.missing ? twinOf(step.target.text, r.names || [], r.lang) : ''; }
  if (r.ok || r.stop || !r.missing) return r;
  if (twin) { E.log(t, {t: 'note', text: '\u201c' + twin + '\u201d says the same as \u201c' + step.target.text + '\u201d.'}); return pageStep(t, {...step, target: {...step.target, text: twin}}, {...o, timeout: 1}); }
  // what a mission can do as well is not looked for here by scrolling and loading the page again: it knows where things are kept, and it starts at once
  if (ANOTHER.has(step.type) && E.steps.mission && !o.alone) return r;
  const g = {goal: 'use', q: step.target.text}, mem = {did: {}, fail: {}}, start = (await chrome.tabs.get(t.tabId)).url;
  globalThis.GBX_BRAIN = t.brain;
  for (let n = 0; n < 12; n++) {
    if (t.stopAsked) throw STOP;
    const seen = await look(t, g, mem), dry = await callPage(t, step, {avoid: avoidOf(t), dry: true, quiet: true}).catch(() => []);
    seen.sees_target = dry.some(x => x.ok);
    const facts = gbxPlanFacts(g, seen, mem), next = gbxPlanNext(facts, mem, gbxPlanReached(g, seen, mem)), a = next.action, text = gbxPlanSay(g, a);
    if (a === 'done') return r;
    if (a === 'give_up') break;
    if (a === 'wait') { mem.did.wait = (mem.did.wait || 0) + 1; await sleep(500); continue; }
    if (a !== 'use_it') E.log(t, {t: 'step', text: '\u201c' + g.q + '\u201d is not in sight. ' + text, rule: next.rule, facts: facts.join(', ')});
    let k;
    if (a === 'use_it') k = r = await pageStep(t, step, {...o, noAsk: true, timeout: 2});
    else if (a === 'close_popup') k = await pageStep(t, {type: 'closepopup', text}, {timeout: 0.5});
    else if (a === 'open_menu') k = await pageStep(t, {type: 'openmenu', text}, {timeout: 0.5});
    else if (a === 'scroll_on') { k = await pageStep(t, {type: 'scroll', dir: 'down', times: 1, text}, {timeout: 1}); await sleep(350); }
    else if (a === 'reload') { if (dry.some(x => x.typed) || t.count || !t.loaded) k = {ok: false, why: 'Loading the page again would lose what was done there'}; else { await chrome.tabs.reload(t.tabId); await sleep(150); await settle(t.tabId); await calm(t); k = {ok: true}; } }
    else if (a === 'cookies') { const ok = await cookieWall(t); k = {ok, stop: !ok}; if (ok) leaveWall(t, hostOf((await chrome.tabs.get(t.tabId)).url)); }
    else if (a === 'ask_person') { if (!await humanWall(t)) return shutOut(t); k = {ok: true}; }
    else k = {ok: false, why: 'does not fit here'};
    if (k.stop) return k;
    const tally = k.ok ? mem.did : mem.fail; tally[a] = (tally[a] || 0) + 1;
    if (a === 'use_it' && k.ok) return k;
    if ((await chrome.tabs.get(t.tabId)).url.split('#')[0] !== start.split('#')[0]) break;
  }
  // left on its own, one close and unmistakable name is used; otherwise the person is asked, if there is one
  const want = gbxWords(step.target.text), near = (r.seen || []).filter(x => gbxLevel(want, x) >= 2);
  if (near.length && (lim(t).guard.unknown === 'decide' || (near.length === 1 && lim(t).guard.unknown === 'skip'))) { E.log(t, {t: 'note', text: 'Nothing is called exactly \u201c' + step.target.text + '\u201d; the closest is \u201c' + near[0] + '\u201d.'}); return pageStep(t, {...step, target: {...step.target, text: near[0]}}, {noAsk: true, timeout: 1}); }
  return t.interactive && (r.seen || []).length && !o.noAsk ? pageStep(t, step, {...o, timeout: 0.3}) : r;
}
const tabName = x => (x.title || x.url || 'tab').slice(0, 60);

async function exec(t, s) {
  if (t.found) for (const k of ['q', 'value']) if (typeof s[k] === 'string' && /^(?:it|that|this|there)$|\b(?:to|in|for|about|of|from) (?:it|there|that)$|\bits\b/i.test(s[k])) { const was = s[k];
    s = {...s, [k]: /^(?:it|that|this|there)$/i.test(was) ? t.found : was.replace(/\b(to|in|for|about|of|from) (?:it|there|that)$/i, '$1 ' + t.found).replace(/\bits\b/i, t.found)}; E.log(t, {t: 'note', text: '\u201c' + was + '\u201d is read as \u201c' + s[k] + '\u201d.'}); }
  // "Click Rename, type Holidays and press OK": when Rename asks in a window of the browser, the name was entered there and its OK pressed (promptFor)
  if (t.kept && ['click', 'submit'].includes(s.type) && E.keptIt(t, (s.target || {}).text || (s.type === 'submit' ? 'Submit' : ''))) return {ok: true};
  if (t.prompted && t.prompted.mine) { const P = t.prompted, low_ = x => String(x || '').trim().toLowerCase(); if (s.type === 'type' && low_(s.value) === low_(P.value)) { P.typed = true; return {ok: true}; } if (P.typed && (s.type === 'submit' || (s.type === 'press' && /^enter$/i.test(s.key || '')) || (s.type === 'click' && /^(?:ok|okay|enter|confirm|accept)$/i.test((s.target || {}).text || '')))) { t.prompted = null; return {ok: true}; } if (P.typed) t.prompted = null; }
  const cat = CAT_OF[s.type];
  const ask = async text => { const ok = await permit(t, cat, text || s.text); return ok === true; };
  const browser = (what, label) => { act(t, {what, kind: 'browser', label, rule: ''}); return {ok: true}; };
  // the open page may have a small form that does just this ("Find nurse jobs in Oslo" on a page with What and Where): it comes before every skill that would leave the page
  if (s.src && !s.tooled && !s.inGoal && ['search', 'findjobs', 'translate', 'lookfor', 'goal'].includes(s.type) && E.byTool) { s.tooled = 1; const r = await E.byTool(t, s.src); if (r && (r.ok || r.stop)) return r; }
  if (Object.hasOwn(E.steps, s.type)) return E.steps[s.type](t, s);
  const pageSteps = ['click', 'hover', 'clear', 'check', 'uncheck', 'select', 'press', 'scroll', 'read', 'find', 'waitfor', 'submit'];
  switch (s.type) {
    case 'open': {
      if (!(await ask())) return {ok: false, stop: true};
      if (s.newtab) await ownTab(t, s.url, !t.auto && (t.mode !== 'fast' || !t.own.length && !t.fixedTab));
      else await visit(t, s.url);
      await settle(t.tabId); t.went = true; const dead = await noAnswer(t.tabId, s.url); if (dead) return {ok: false, why: dead};
      return browser('open', s.url); }
    case 'long': { if (!(await ask())) return {ok: false, stop: true}; if ((s.goal === 'cheapest' || s.goal === 'compare') && !s.st) { const r = await placesFor(t, s); if (r) return r; } return pursueLong(t, s); }
    case 'goal': case 'sitesearch': {
      if (!(await ask())) return {ok: false, stop: true};
      // "Play Night Bus" on the page of a player: that player, not a website for videos
      if (s.goal === 'play' && s.src && !s.inGoal && !s.looked && E.hereFirst && await E.hereFirst(t, s)) { s.looked = 1; Object.assign(s, {type: 'mission', text: s.src}); return E.steps.mission(t, s); }
      return pursue(t, s, gbxGoalOf(s)); }
    case 'newtab': case 'newwindow': {
      if (!(await ask())) return {ok: false, stop: true};
      const tab = s.type === 'newwindow' ? (await chrome.windows.create(s.url ? {url: s.url} : {})).tabs[0] : await chrome.tabs.create(s.url ? {url: s.url} : {});
      t.tabId = tab.id; t.own.push(tab.id); if (s.type === 'newtab') await group(t, tab.id);
      await settle(t.tabId, 100);
      return browser(s.type === 'newwindow' ? 'new window' : 'new tab', s.url || 'empty'); }
    case 'search': {
      if (!(await ask())) return {ok: false, stop: true};
      // the page in front comes before the web: its own search, its own list
      if (s.src && !s.inGoal && !s.here && !s.looked && E.hereFirst && await E.hereFirst(t, s)) { s.looked = 1; const was = {type: s.type, text: s.text}; Object.assign(s, {type: 'mission', text: s.src}); const r = await E.steps.mission(t, s); if (r.ok || r.stop || !/^search(?!\p{L})/iu.test(s.src.trim())) return r; Object.assign(s, was, {st: null, rest: undefined, subs: undefined}); E.log(t, {t: 'note', text: 'It is not on this page, so I search the web.'}); }
      if (s.here) return pursue(t, s, gbxGoalOf(s));  // on a site this task has gone to, "search for" means that site's own search
      try { await chrome.search.query({text: s.q, tabId: t.tabId}); } catch (e) { await visit(t, 'https://duckduckgo.com/?q=' + encodeURIComponent(s.q)); }
      await settle(t.tabId, 300); await calm(t); t.went = false; t.asked = s.q;
      if (s.src !== undefined && !s.inGoal && (/google\.[a-z.]+\/sorry\//.test((await chrome.tabs.get(t.tabId)).url) || (await callPage(t, {type: 'walls'}, {}).catch(() => [])).some(r => r.human || r.verify))) { E.log(t, {t: 'note', text: 'Google wants a human check, so another search engine is used.'}); await elsewhere(t, {goal: 'lookup', q: s.q}); return {ok: true}; }
      return browser('search', s.q); }
    case 'channelvideos': {
      let base = null;
      for (let i = 0; i < 40 && !base; i++) { base = /^https:\/\/www\.youtube\.com\/(?:@[^\/?#]+|channel\/[^\/?#]+|c\/[^\/?#]+)/.exec((await chrome.tabs.get(t.tabId)).url); if (!base) await sleep(100); }
      if (!base) return {ok: false, why: 'The channel page did not open'};
      const tabbed = await pageStep(t, {type: 'click', a: 'click', target: {text: 'videos', role: 'tab', ord: 0, near: ''}, text: s.text}, {noAsk: true, timeout: 4});
      if (tabbed.stop) return tabbed;
      if (tabbed.ok) { for (let i = 0; i < 20 && !/\/videos/.test((await chrome.tabs.get(t.tabId)).url); i++) await sleep(100); await calm(t); if (/\/videos/.test((await chrome.tabs.get(t.tabId)).url)) return {ok: true}; }
      await visit(t, base[0] + '/videos'); await calm(t);
      return browser('open', 'the channel\u2019s videos'); }
    case 'translate': {
      if (!(await ask())) return {ok: false, stop: true};
      const was = (await chrome.tabs.get(t.tabId)).url; if (!/^https?:/.test(was)) return {ok: false, why: 'Open a web page first'};
      await visit(t, 'https://translate.google.com/translate?sl=auto&tl=' + s.to + '&u=' + encodeURIComponent(was));
      return browser('translate', hostOf(was)); }
    case 'lookfor': {
      const tab = await chrome.tabs.get(t.tabId);
      if (readable(tab.url)) { const rs = await callPage(t, {type: 'find', phrase: s.q}, {}).catch(() => []), hit = rs.find(r => r.ok); if (hit) { act(t, hit.entry); E.log(t, {t: 'note', text: hit.out}); return {ok: true}; } }
      return exec(t, {type: 'search', q: s.q, src: s.src, text: s.text}); }
    case 'back': case 'forward': case 'reload': {
      if (!(await ask())) return {ok: false, stop: true};
      const was = (await chrome.tabs.get(t.tabId)).url;
      // Back and forward go through the page's own history: the browser's Back button skips pages that were left
      // without a person touching them, which is every page an agent passes through.
      try { if (s.type === 'reload') await chrome.tabs.reload(t.tabId);
        else if (readable(was)) await inject({target: {tabId: t.tabId}, func: d => history.go(d), args: [s.type === 'back' ? -1 : 1]});
        else await (s.type === 'back' ? chrome.tabs.goBack(t.tabId) : chrome.tabs.goForward(t.tabId)); }
      catch (e) { return {ok: false, why: 'There is no page to go ' + s.type + ' to'}; }
      await moved(t.tabId, was);
      return browser(s.type, tabName(await chrome.tabs.get(t.tabId))); }
    case 'switchtab': case 'closetab': {
      if (s.type === 'switchtab' && E.hereTab) { const r = await E.hereTab(t, s).catch(e => { if (e && e.halt && e.halt.stop) return e.halt; if (e === STOP || (e && e.cap)) throw e; return null; }); if (r) return r; }
      const tab = await findTab(t, s);
      if (!tab) return {ok: false, why: 'No open tab matches \u201c' + (s.which || s.rel || s.index) + '\u201d'};
      if (!(await ask(s.text + ': ' + tabName(tab)))) return {ok: false, stop: true};
      if (s.type === 'switchtab') { await chrome.tabs.update(tab.id, {active: true}); await chrome.windows.update(tab.windowId, {focused: true}).catch(() => {}); t.tabId = tab.id; return browser('switch to tab', tabName(tab)); }
      await chrome.tabs.remove(tab.id);
      if (tab.id === t.tabId) { const next = await activeTab(); if (next) t.tabId = next.id; }
      return browser('close tab', tabName(tab)); }
    case 'closeothers': {
      const me = await chrome.tabs.get(t.tabId), rest = (await chrome.tabs.query({windowId: me.windowId})).filter(x => x.id !== me.id && !x.pinned && !/^chrome-extension:/.test(x.url || ''));
      if (!(await ask('Close ' + rest.length + ' other tabs in this window'))) return {ok: false, stop: true};
      await chrome.tabs.remove(rest.map(x => x.id));
      return browser('close tabs', rest.length + ' closed'); }
    case 'duptab': case 'pintab': case 'unpintab': case 'mutetab': case 'unmutetab': {
      if (!(await ask())) return {ok: false, stop: true};
      if (s.type === 'duptab') { const tab = await chrome.tabs.duplicate(t.tabId); t.tabId = tab.id; t.own.push(tab.id); await settle(tab.id, 100); }
      else await chrome.tabs.update(t.tabId, s.type.endsWith('pintab') ? {pinned: s.type === 'pintab'} : {muted: s.type === 'mutetab'});
      return browser(s.text.toLowerCase(), tabName(await chrome.tabs.get(t.tabId))); }
    case 'listtabs': {
      const wins = await chrome.windows.getAll({populate: true});
      const out = wins.map((w, i) => 'Window ' + (i + 1) + (w.focused ? ' (in front)' : '') + '\n' + w.tabs.map(x => '  ' + (x.index + 1) + '. ' + (x.active ? '\u25cf ' : '') + (x.title || '') + '\t' + x.url).join('\n')).join('\n');
      t.outputs.push({title: 'Open tabs', text: out}); E.log(t, {t: 'out', title: 'Open tabs', text: out.slice(0, 400)});
      return browser('list tabs', wins.reduce((n, w) => n + w.tabs.length, 0) + ' tabs in ' + wins.length + ' windows'); }
    case 'screenshot': {
      const tab = await settle(t.tabId);
      if (!tab.active) { await chrome.tabs.update(tab.id, {active: true}); await sleep(250); }
      try { const img = await chrome.tabs.captureVisibleTab(tab.windowId, {format: 'png'}); t.outputs.push({title: 'Screenshot of ' + tabName(tab), img}); E.log(t, {t: 'out', title: 'Screenshot', text: tabName(tab)}); }
      catch (e) { return {ok: false, why: 'The screenshot could not be taken: ' + e.message}; }
      return browser('screenshot', tabName(tab)); }
    case 'bookmark': { if (!(await ask())) return {ok: false, stop: true}; const tab = await chrome.tabs.get(t.tabId); await chrome.bookmarks.create({title: tab.title, url: tab.url}); return browser('bookmark', tabName(tab)); }
    case 'zoomin': case 'zoomout': case 'zoomreset': { if (!(await ask())) return {ok: false, stop: true}; const z = await chrome.tabs.getZoom(t.tabId), n = s.type === 'zoomreset' ? 1 : Math.min(3, Math.max(0.3, z + (s.type === 'zoomin' ? 0.2 : -0.2)));
      await chrome.tabs.setZoom(t.tabId, n); return browser('zoom', Math.round(n * 100) + '%'); }
    case 'download': {
      let url = s.url;
      if (!url) { const rs = await callPage(t, {...s, a: 'click', target: {...s.target, role: s.target.role || 'link'}}, {dry: true, quiet: true}); const g = rs.find(r => r.ok && r.entry.href); if (!g) return {ok: false, why: 'No link to download matches ' + s.text}; url = g.entry.href; }
      if (!(await ask('Download ' + url))) return {ok: false, stop: true};
      await chrome.downloads.download({url}); return browser('download', url); }
    case 'wait': for (const until = Date.now() + s.ms; Date.now() < until;) { if (t.stopAsked) throw STOP; t.beat = Date.now(); await sleep(Math.min(500, Math.max(1, until - Date.now()))); } return browser('wait', s.ms / 1000 + ' s');
    case 'remember': { const tab = await chrome.tabs.get(t.tabId).catch(() => null), site = s.site || (s.secret && lim(t).guard.passwords === 'own' && tab && readable(tab.url) ? hostOf(tab.url) : '');
      const word = s.secret && gbxPrivate(s.key) === 'password'; if (word && !site && lim(t).guard.passwords === 'own') return {ok: false, why: 'A password needs its site: write \u201cmy ' + s.key + ' for example.com is \u2026\u201d'};
      E.addFact({key: s.key, value: s.value, site: word || s.site ? site : '', secret: s.secret}); if (!s.secret && E.factHere) await E.factHere(t, s.key, s.value).catch(e => { if (e === STOP || (e && e.cap)) throw e; E.trouble('fact', e); }); s.value = s.secret ? '' : s.value;
      return browser('remember', s.key + (site ? ' for ' + site : '')); }
    case 'forget': { const n = s.all ? await E.forgetAll() : E.forget(s.key, s.site); return browser('forget', n + (n === 1 ? ' fact' : ' facts') + ' removed from memory'); }
    case 'type': {
      let value = s.value, secret = false, vk = s.vk || '', numbers = false;
      if (s.ref) { const host = hostOf((await chrome.tabs.get(t.tabId)).url), f = E.factFor(s.ref, host, lim(t).guard.passwords === 'any');
        /* a secret that is not there is not looked for in another way: the words around it would end up in the field */ if (!f) return {ok: false, final: E.facts.some(x => x.key === s.ref && x.secret) || /pass(?:word|code|phrase)|(?:^|_)pin(?:$|_)|secret|card|cvc|cvv|iban|token|key/i.test(s.ref), why: 'Memory holds no \u201c' + s.ref + '\u201d' + (E.facts.some(x => x.key === s.ref && x.secret) ? ' for ' + (host || 'this page') + ': a secret is only used on the site it was saved for' : '') + '. Add it under Memory'};
        value = f.value; secret = f.secret; vk = gbxSemKey(f.key); numbers = secret && !['', 'password'].includes(gbxPrivate(f.key)); }
      return s.target && s.target.text ? reach(t, {...s, value, vk}, {secret, numbers}) : pageStep(t, {...s, value, vk}, {secret, numbers}); }
    case 'login': return login(t);
    case 'fill': return E.steps.fillform(t, s);
    case 'click': { const known = s.target && gbxSite(s.target.text), r = known ? await pageStep(t, s, {noAsk: true, timeout: 2}) : await reach(t, s, {noAsk: /^(?:please |now |then )*(?:open|go to|visit)\b/i.test(s.src || '')}), w = !r.ok && !r.stop && s.target && gbxSite(s.target.text);
      if (r.ok) t.went = true;
      const name = s.target && s.target.text;
      if (!r.ok && !r.stop && !w && name && !E.steps.mission && /^(?:please |now |then )*(?:open|go to|visit|show me|take me to|\u00e5pne|g\u00e5 til)\b/i.test(s.src || '')) {  // "go to hacker news": not on this page, so look it up
        E.log(t, {t: 'note', text: 'Nothing here is called \u201c' + name + '\u201d, so the agent searches for it.'});
        return exec(t, {type: 'search', q: name, web: true, src: s.src, text: 'Search the web for ' + name}); }
      if (!w) return r;
      E.log(t, {t: 'note', text: r.why + '. It is a site the agent knows, so it is opened instead.'});
      return exec(t, {type: 'open', url: 'https://' + w.host + '/', text: 'Open ' + w.host}); }
    case 'pick': if (s.what === 'result' && s.ord === 1 && t.asked) return firstResult(t, s);  // falls through
    case 'media': { const r = !s.looked_ && E.mediaStep ? (s.looked_ = 1, await E.mediaStep(t, s)) : null; if (r) return r; return pageStep(t, s, {timeout: 6}); }
    case 'cookies': case 'closepopup': case 'results': case 'summary': return pageStep(t, s);
    default: return pageSteps.includes(s.type) ? (s.target && s.target.text && s.type !== 'scroll' ? reach(t, s) : pageStep(t, s)) : {ok: false, why: 'The agent does not know how to do \u201c' + s.type + '\u201d'};
  }
}

// Log in with the login saved for this site. Username first, then the password; a two-page login is followed.
async function login(t, o = {}) {  // o.wall: met on the way to something else, so the login of another site is not tried here
  const tab = await settle(t.tabId), host = hostOf(tab.url);
  const any = lim(t).guard.passwords === 'any' && !o.wall, pass = E.factFor('password', host, any), user = E.factFor(['username', 'email', 'login'], pass && pass.site ? pass.site : host, any);
  if (!pass) {  // the browser may have put its own saved login in already: then only the button is missing
    const [r] = await inject({target: {tabId: t.tabId}, func: () => { const l = [...document.querySelectorAll('input[type=password]')].filter(e => e.getBoundingClientRect().width > 3); return l.length > 0 && l.every(e => e.value || e.matches(':autofill')); }}).catch(() => []);
    if (r && r.result) { if (await permit(t, 'credentials', 'Log in on ' + host + ' with the login your browser has filled in') !== true) return {ok: false, stop: true}; return pageStep(t, {type: 'submit', text: 'Send the login form'}); }
    return {ok: false, why: 'Memory holds no password for ' + (host || 'this page') + '. Add one under Memory, with this site'}; }
  // a login that the site has turned down is not tried again: that is how accounts get locked
  const tried = pass.id + '|' + pass.value.length + '|' + host, refused = {ok: false, refused: true, why: host + ' did not take the saved login. Look it over under Memory'}; if ((t.refused = t.refused || {})[tried]) return refused;
  const ok = await permit(t, 'credentials', 'Log in on ' + host + (user ? ' as ' + user.value : ''));
  if (ok !== true) return {ok: false, stop: true};
  const had = new Set(t.allowed); t.allowed.add('credentials'); t.allowed.add('submit');
  const quick = t.timeout; t.timeout = 2;
  try {
    // a site's front page: go to its login page first
    const field = vk => callPage(t, {type: 'type', a: 'type', value: 'x', vk, target: null}, {dry: true, quiet: true}).then(rs => rs.some(r => r.ok && (r.entry.secretField || /user|e-?mail|login|brukernavn|e-?post/i.test(r.entry.label)))).catch(() => false);
    if (!await field('password') && !await field('username')) await pageStep(t, {type: 'click', a: 'click', target: {text: 'log in', role: '', ord: 0, near: ''}, text: 'Open the login page'}, {noAsk: true});
    if (user) await pageStep(t, {type: 'type', a: 'type', value: user.value, vk: gbxSemKey(user.key) === 'email' ? 'email' : 'username', target: null, text: 'Type the user name'});
    let p = await pageStep(t, {type: 'type', a: 'type', value: pass.value, vk: 'password', target: null, text: 'Type the password'}, {secret: true});
    if (!p.ok) { await pageStep(t, {type: 'submit', text: 'Go on to the password'}); await settle(t.tabId, 300); t.timeout = quick;
      p = await pageStep(t, {type: 'type', a: 'type', value: pass.value, vk: 'password', target: null, text: 'Type the password'}, {secret: true}); }
    if (!p.ok) return {ok: false, why: 'No password field was found on ' + host};
    const r = await pageStep(t, {type: 'submit', text: 'Send the login form'}); if (!r.ok || r.stop) return r;
    // still the same form with its password field, a few seconds later: turned down
    const still_ = () => inject({target: {tabId: t.tabId, allFrames: true}, func: () => [...document.querySelectorAll('input[type=password]')].filter(e => e.getBoundingClientRect().width > 3 && !/new-password/.test(e.autocomplete)).length}).then(l => l.reduce((n, x) => n + (x.result || 0), 0), () => 0);
    for (let i = 0; i < 12; i++) { await sleep(i < 4 ? 250 : 500); const now = await chrome.tabs.get(t.tabId); if (now.status !== 'loading' && !await still_()) return r; if (hostOf(now.url) !== host) return r; }
    t.refused[tried] = true; return refused;
  } finally { t.timeout = quick; for (const c of ['credentials', 'submit']) if (!had.has(c)) t.allowed.delete(c); }
}

// Some websites ask for name and password in a window of the browser itself. No page shows it, so nobody would answer while the person is away. In a tab that a
// task works in, the login Memory holds for that website is given once; without one the window is closed, and the task says so. Other tabs are left alone.
async function doorLogin(d) {
  const t = d.tabId >= 0 && !d.isProxy && E.tasks.find(t => !t.ended && (t.tabId === d.tabId || (t.own || []).includes(d.tabId))); if (!t) return {};
  const host = d.challenger.host, any = lim(t).guard.passwords === 'any', pass = E.factFor('password', host, any), user = E.factFor(['username', 'email', 'login'], pass && pass.site ? pass.site : host, any), seen = t.doors = t.doors || {}, again = seen[d.requestId];
  if (pass && !again && !seen['no ' + host]) { seen[d.requestId] = 1; const yes = seen['yes ' + host] || await permit(t, 'credentials', 'Log in on ' + host + (user ? ' as ' + user.value : '')) === true;
    if (yes) { if (!seen['yes ' + host]) E.log(t, {t: 'act', what: 'log in', kind: 'browser', label: host, text: '', rule: 'The website asks for it in a window of the browser'}); seen['yes ' + host] = 1; return {authCredentials: {username: user ? user.value : '', password: pass.value}}; } }
  if (again) seen['no ' + host] = 1; const why = host + (again ? ' did not take the saved login. Look it over under Memory' : ' asks for a login in a window of the browser, and Memory holds none for it');
  if (mayWait(t)) { E.log(t, {t: 'note', text: why + '. You can answer it there.'}); return {}; } t.shut401 = why; E.log(t, {t: 'note', text: why + '.'}); return {cancel: true}; }
if (chrome.webRequest && chrome.webRequest.onAuthRequired) chrome.webRequest.onAuthRequired.addListener((d, done) => { doorLogin(d).then(done, () => done({})); }, {urls: ['<all_urls>']}, ['asyncBlocking']);

// ---------------------------------------------------------------- the browser around the tasks
// A link that opens a new tab is followed; a closed tab is noticed.
// Which page opened it is told by webNavigation; the opener that chrome.tabs gives is only the tab in front, which may be another task's.
chrome.webNavigation.onCreatedNavigationTarget.addListener(d => { const t = E.tasks.find(x => !x.ended && x.started && x.tabId === d.sourceTabId);
  if (t && d.tabId !== t.tabId) { t.from = t.tabId; t.tabId = d.tabId; t.own.push(d.tabId); chrome.tabs.update(d.tabId, {autoDiscardable: false}).catch(() => {}); E.log(t, {t: 'note', text: 'The page opened a new tab; the task follows it.'}); }
  E.changed(); });
chrome.tabs.onCreated.addListener(() => E.changed());
chrome.tabs.onRemoved.addListener(async id => { for (const t of E.tasks.filter(x => !x.ended && x.started && x.tabId === id)) {
    if (t.from && t.from !== id && await chrome.tabs.get(t.from).catch(() => null)) { t.tabId = t.from; t.from = 0; E.log(t, {t: 'note', text: 'That window closed, so the task goes on with the page that opened it.'}); continue; }
    if (t.auto) { await ownTab(t, t.lastUrl || 'about:blank', false).catch(() => {}); E.log(t, {t: 'note', text: 'The task\u2019s tab was closed, so it was opened again.'}); continue; }
    const next = await activeTab().catch(() => null);
    if (next) { t.tabId = next.id; E.log(t, {t: 'note', text: 'The task\u2019s tab was closed; it continues in \u201c' + tabName(next) + '\u201d.'}); } else E.stop(t); }
  E.changed(); });
chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.url) for (const t of E.tasks) if (!t.ended && t.tabId === id && readable(ch.url)) t.lastUrl = ch.url; if (ch.title || ch.url || ch.status) E.changed(); });
chrome.tabs.onActivated.addListener(() => E.changed());

// The record of a task as a page a person can read and keep. Secrets were never written into the log, so none are here.
E.report = t => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])), clock = ms => new Date(ms).toISOString().slice(11, 19);
  const rows = t.log.map(e => e.t === 'step' ? `<tr class="run"><td colspan="5"><b>${esc(e.text)}</b>${e.rule ? '<br><code>' + esc(e.rule) + '</code>' : ''}</td></tr>`
    : e.t === 'act' ? `<tr><td>${e.n}</td><td>${clock(e.time)}</td><td>${esc(e.what)} ${esc(e.kind)}${e.question ? '<br>' + esc(e.question) : ''}</td><td><b>${esc(e.label)}</b>${e.text ? ' \u2192 ' + esc(e.text) : ''}${e.guard ? '<br>Guard: ' + esc(e.guard) : ''}${e.note ? '<br>Note: ' + esc(e.note) : ''}</td><td><code>${esc(e.rule)}</code></td></tr>`
    : `<tr class="${e.t}"><td></td><td>${clock(e.time)}</td><td colspan="3">${e.t === 'end' ? '<b>' + esc(e.text) + '</b>' : esc((e.title ? e.title + ': ' : '') + e.text)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Glassbox Agent task report</title><style>
body{font:14px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;color:#16203a}h1{font-size:20px}table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d5dbe6;padding:5px 8px;text-align:left;vertical-align:top}th,tr.run td{background:#eef2fb}tr.note td,tr.out td{color:#5b6477}tr.end td{background:#f6f3e6}
code{font:11px ui-monospace,Consolas,monospace;color:#555}pre{white-space:pre-wrap;background:#f6f7fa;padding:8px;border-radius:6px}</style></head><body>
<h1>Glassbox Agent: task report</h1><p><b>${esc(t.name)}</b><br>Result: ${esc(t.status)}. ${esc(t.why)}<br>Started ${new Date(t.started).toISOString()} \u00b7 ${t.count} actions \u00b7 pace ${esc(t.mode)} \u00b7 limits ${esc((GBX_PRESETS[lim(t).perm] || {name: 'set by hand'}).name)} \u00b7 model ${t.brain === 'nn' ? 'neural baseline' : 'Tsetlin Machine'}</p>
<pre>${esc(t.text)}</pre><table><tr><th>#</th><th>Time</th><th>Action</th><th>On</th><th>Rule that chose it</th></tr>${rows}</table>
${t.outputs.filter(o => !o.img).map(o => '<h3>' + esc(o.title) + '</h3><pre>' + esc(o.text) + '</pre>').join('')}</body></html>`;
};
