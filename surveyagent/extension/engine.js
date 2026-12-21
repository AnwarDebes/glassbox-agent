// The engine: tasks, permissions and memory. It runs in the side panel page and drives tabs through chrome.* APIs;
// everything that touches a page is done by core/*.js inside that page. sidepanel.js only draws what is here.
//   E.run(text, opts)   start a task and resolve when it ends          E.tasks   every task, newest first
//   E.facts / E.rules   what the agent knows about the person: nothing else holds personal data
//   E.set               settings (pace, permissions, which model decides)
const CORE = ['core/model.js', 'core/page.js', 'core/features.js', 'core/tm.js', 'core/step.js', 'core/overlay.js',
              'core/agent_model.js', 'core/ground.js', 'core/scan.js', 'core/act.js'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hostOf = u => { try { return new URL(u).hostname; } catch (e) { return ''; } };
const readable = u => /^(https?|file):/.test(u || '');
const STOP = Symbol('stop');

const CATS = {navigate: 'Open pages and search', interact: 'Click, type and choose on pages', tabs: 'Open and switch tabs', close: 'Close tabs',
  submit: 'Submit forms, send, buy or delete', credentials: 'Use saved logins and type into password fields', browser: 'Bookmarks, downloads and zoom'};
const PRESETS = {
  ask: Object.fromEntries(Object.keys(CATS).map(c => [c, 'ask'])),
  careful: {navigate: 'allow', interact: 'allow', tabs: 'allow', close: 'ask', submit: 'ask', credentials: 'ask', browser: 'ask'},
  bypass: Object.fromEntries(Object.keys(CATS).map(c => [c, 'allow'])),
};
const CAT_OF = {open: 'navigate', search: 'navigate', sitesearch: 'navigate', back: 'navigate', forward: 'navigate', reload: 'navigate', newtab: 'tabs', newwindow: 'tabs',
  switchtab: 'tabs', duptab: 'tabs', pintab: 'tabs', unpintab: 'tabs', mutetab: 'tabs', unmutetab: 'tabs', closetab: 'close', closeothers: 'close',
  click: 'interact', type: 'interact', select: 'interact', check: 'interact', uncheck: 'interact', clear: 'interact', press: 'interact', fill: 'interact',
  submit: 'submit', login: 'credentials', bookmark: 'browser', zoomin: 'browser', zoomout: 'browser', zoomreset: 'browser', download: 'browser'};
const PACE = {fast: {gap: 0, glide: 0, after: 60}, human: {gap: 650, glide: 450, after: 350}, step: {gap: 0, glide: 220, after: 120}};

const E = globalThis.E = {
  tasks: [], facts: [], rules: '', autos: [],
  set: {mode: 'fast', perm: 'careful', grid: {...PRESETS.careful}, brain: 'tm', showRules: true, group: true, real: true, timeout: 6},
  CATS, PRESETS, listeners: new Set(),
  changed() { clearTimeout(E._t); E._t = setTimeout(() => E.listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }), 30); },

  // ------------------------------------------------------------ storage
  async load() {
    const {gbx2, gbx2tasks} = await chrome.storage.local.get(['gbx2', 'gbx2tasks']);
    if (gbx2) { E.facts = gbx2.facts || []; E.rules = gbx2.rules || ''; E.autos = gbx2.autos || []; Object.assign(E.set, gbx2.set || {}); }
    try { const {gbx2s} = await chrome.storage.session.get('gbx2s'); if (gbx2s) E.facts.push(...gbx2s); } catch (e) {}
    if (Array.isArray(gbx2tasks)) E.tasks = gbx2tasks.map(t => ({...t, old: true, allowed: new Set()}));
  },
  async save() {
    if (E.noSave) return;
    await chrome.storage.local.set({gbx2: {facts: E.facts.filter(f => f.keep !== 'session'), rules: E.rules, autos: E.autos, set: E.set}});
    try { await chrome.storage.session.set({gbx2s: E.facts.filter(f => f.keep === 'session')}); } catch (e) {}
  },
  async saveTasks() {
    if (E.noSave) return;
    const slim = E.tasks.filter(t => t.ended).slice(0, 25).map(t => ({id: t.id, name: t.name, text: t.text, status: t.status, why: t.why, started: t.started, ended: t.ended, count: t.count,
      mode: t.mode, perm: t.perm, brain: t.brain, steps: t.steps.map(s => ({id: s.id, type: s.type, text: s.text, src: s.src, state: s.state, standing: s.standing})),
      log: t.log.slice(-250), outputs: t.outputs.filter(o => !o.img).map(o => ({...o, text: String(o.text).slice(0, 6000)}))}));
    await chrome.storage.local.set({gbx2tasks: slim});
  },

  // ------------------------------------------------------------ memory: the only place personal data lives
  addFact(f) {
    const key = String(f.key || '').toLowerCase().replace(/\s+/g, ' ').trim(), site = String(f.site || '').toLowerCase().replace(/^https?:\/\//, '').replace(/[\/:].*$/, '').trim();
    if (!key) return null;
    E.facts = E.facts.filter(x => !(x.key === key && (x.site || '') === site));
    const fact = {id: 'f' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), key, value: String(f.value == null ? '' : f.value), site, secret: !!f.secret, keep: f.keep === 'session' ? 'session' : 'always'};
    E.facts.push(fact); E.save(); E.changed();
    return fact;
  },
  delFact(id) { E.facts = E.facts.filter(f => f.id !== id); E.save(); E.changed(); },
  forget(key, site) {
    const n = E.facts.length, cat = key ? gbxSemKey(key) : '';
    E.facts = key === null ? [] : E.facts.filter(f => !((f.key === key || (cat && gbxSemKey(f.key) === cat)) && (!site || f.site === site)));
    E.save(); E.changed();
    return n - E.facts.length;
  },
  // A fact for this key on this site. A secret is only ever given to the site it was saved for.
  factFor(keys, host) {
    const fits = f => !f.site || host === f.site || host.endsWith('.' + f.site);
    for (const key of [].concat(keys)) {
      const k = String(key).toLowerCase().trim(), cat = gbxSemKey(k);
      const hit = E.facts.filter(f => (f.key === k || (cat && gbxSemKey(f.key) === cat)) && fits(f) && (!f.secret || f.site))
        .sort((a, b) => (b.key === k) - (a.key === k) || (b.site ? 1 : 0) - (a.site ? 1 : 0))[0];
      if (hit) return hit;
    }
    return null;
  },
  persona() {
    const v = (...k) => { const f = E.factFor(k, ''); return f && !f.secret ? f.value : ''; }, yes = s => /^(y|yes|ja|true|1)/i.test(s);
    const pick = (s, table, def) => { const l = String(s).toLowerCase(); for (const k in table) if (table[k].test(l)) return k; return def; };
    return {age: parseInt(v('age', 'alder'), 10) || 34, gender: /^(f|female|woman|kvinne)/i.test(v('gender', 'kj\u00f8nn', 'sex')) ? 'female' : 'male', country: v('country', 'land') || 'Norway',
      employment: pick(v('employment', 'work', 'job'), {part: /part/, self: /self|freelanc|own/, student: /student/, retired: /retire|pension/, unemployed: /unemploy|not working/}, 'full'),
      education: pick(v('education'), {primary: /primary/, high: /high|secondary/, master: /master/, phd: /phd|doctor/}, 'bachelor'),
      children: yes(v('children', 'kids')), car: !/^(n|no|nei|false|0)/i.test(v('car') || 'yes'), household: parseInt(v('household', 'household size'), 10) || 2,
      interests: (v('interests') || 'Music, Travel').split(',').map(s => s.trim()).filter(Boolean), devices: (v('devices') || 'Smartphone, Laptop').split(',').map(s => s.trim()).filter(Boolean),
      disposition: pick(v('attitude', 'disposition', 'mood'), {neu: /neu/, neg: /neg/}, 'pos'), zip: v('postcode', 'zip', 'postal code') || '0150', city: v('city', 'town') || 'Oslo',
      name: v('first name', 'name') || 'Alex', email: v('email') || 'test.user@example.com'};
  },

  // ------------------------------------------------------------ tasks
  create(text, o = {}) {
    const steps = gbxParseTask(text).map(s => ({...s, state: s.type === 'unknown' ? 'skip' : s.standing ? 'rule' : 'todo'}));
    // a secret written into an instruction goes to memory at once and is taken out of the text that is kept
    let kept = text;
    for (const s of steps) if (s.type === 'remember' && s.secret) { kept = kept.replace(gbxSplit(text).find(x => gbxParseStep(x).src === s.src) || '\u0000', s.src); }
    const t = {id: 't' + Date.now().toString(36) + Math.floor(Math.random() * 1e3), name: o.name || (steps.find(s => !s.standing && s.type !== 'unknown') || steps[0] || {text: 'Task'}).text.slice(0, 60),
      text: kept, steps, status: 'queued', i: 0, log: [], outputs: [], count: 0, why: '', mode: o.mode || E.set.mode, perm: o.perm || E.set.perm,
      grid: {...(o.perm ? PRESETS[o.perm] : E.set.grid)}, brain: o.brain || E.set.brain, timeout: o.timeout || E.set.timeout, allowed: new Set(), tabId: null, own: [],
      created: Date.now(), started: 0, ended: 0, ask: null, need: '', paused: false, hits: {}, memory: {}, persona: o.persona || null, where: o.where || 'here', fixedTab: o.tabId || null};
    E.tasks.unshift(t); E.changed();
    return t;
  },
  async run(text, o = {}) {
    const t = E.create(text, o);
    await E.start(t);
    return {id: t.id, status: t.status, why: t.why, count: t.count, ms: t.ended - t.started, log: t.log, outputs: t.outputs, steps: t.steps.map(s => ({type: s.type, state: s.state, text: s.text}))};
  },
  log(t, e) { e.time = Date.now(); t.log.push(e); E.changed(); return e; },
  async start(t) {
    t.status = 'running'; t.started = Date.now(); E.changed();
    try {
      const front = t.fixedTab ? null : await activeTab();
      if (t.fixedTab) t.tabId = t.fixedTab;
      else if (t.where === 'new' || !front || E.tasks.some(x => x !== t && !x.ended && x.started && x.tabId === front.id)) {
        const tab = await chrome.tabs.create({active: false}); t.tabId = tab.id; t.own.push(tab.id); await group(t, tab.id);
        if (t.where !== 'new') E.log(t, {t: 'note', text: 'Another task is using this tab, so this one works in a new tab.'});
      } else t.tabId = front.id;
      for (; t.i < t.steps.length; t.i++) {
        const s = t.steps[t.i];
        if (s.state === 'rule') continue;
        if (s.type === 'unknown') { E.log(t, {t: 'note', text: 'Not understood, skipped: \u201c' + s.src + '\u201d'}); continue; }
        await gate(t);
        await stopRules(t);
        s.state = 'doing'; E.log(t, {t: 'step', i: t.i, text: s.text, rule: s.rule});
        const r = await exec(t, s);
        if (!r.ok) { s.state = 'failed'; throw r.stop ? STOP : new Error(r.why || 'The step failed'); }
        s.state = 'done'; E.changed();
        if (PACE[t.mode].gap) await sleep(PACE[t.mode].gap);
        if (t.mode === 'step' && t.steps.slice(t.i + 1).some(x => x.state === 'todo')) t.paused = true;
      }
      end(t, 'done', t.steps.some(s => s.state === 'done') ? 'Finished' : 'Nothing to do: no instruction was understood');
    } catch (e) {
      if (e === STOP) end(t, 'stopped', t.why || 'Stopped by you');
      else end(t, 'failed', String(e && e.message ? e.message : e));
    }
    return t;
  },
  stop(t) { t.stopAsked = true; t.paused = false; if (t.ask) t.ask.done('deny'); if (t.resume) t.resume(); E.changed(); },
  pause(t, on) { t.paused = on; if (!on && t.resume && !t.need) t.resume(); E.changed(); },
  answer(t, how) { if (t.ask) t.ask.done(how); },
  resume(t) { t.need = ''; t.paused = false; if (t.resume) t.resume(); E.changed(); },
  remove(t) { E.tasks = E.tasks.filter(x => x !== t); E.saveTasks(); E.changed(); },
};

async function activeTab() { const [t] = await chrome.tabs.query({active: true, lastFocusedWindow: true}); if (t) return t; const [u] = await chrome.tabs.query({active: true}); return u; }
async function group(t, tabId) {
  if (!E.set.group || !chrome.tabGroups) return;
  try { t.groupId = await chrome.tabs.group(t.groupId ? {tabIds: [tabId], groupId: t.groupId} : {tabIds: [tabId]});
    await chrome.tabGroups.update(t.groupId, {title: 'Agent: ' + t.name.slice(0, 22), color: 'blue'}); } catch (e) {}
}
function end(t, status, why) {
  unwire(t);
  t.status = status; t.why = why; t.ended = Date.now(); t.ask = null; t.need = '';
  E.log(t, {t: 'end', text: why, cls: status === 'done' ? 'ok' : status === 'stopped' ? 'idle' : 'bad'});
  if (t.tabId && t.mode !== 'fast') overlay(t, status === 'done' ? 'done' : 'stopped', 'Tsetlin agent: ' + why.split('.')[0].toLowerCase());
  E.saveTasks(); E.changed();
}
// between steps: honour stop and pause
async function gate(t) {
  if (t.stopAsked) throw STOP;
  if (t.paused) { t.status = 'paused'; E.changed(); await new Promise(res => { t.resume = res; }); t.resume = null; t.status = 'running'; E.changed(); }
  if (t.stopAsked) throw STOP;
}
async function needYou(t, why) {
  t.need = why; t.status = 'needs-you'; E.log(t, {t: 'note', text: 'Waiting for you: ' + why});
  overlay(t, 'waiting', 'Tsetlin agent needs you: ' + why);
  await new Promise(res => { t.resume = res; }); t.resume = null; t.need = ''; t.status = 'running'; E.changed();
  if (t.stopAsked) throw STOP;
}
// May this be done? 'allow' goes on, 'deny' stops, 'ask' waits for the person. watch() can withdraw a question whose page moved on.
async function permit(t, cat, text, watch) {
  const p = t.grid[cat] || 'allow';
  if (p === 'allow' || t.allowed.has(cat)) return true;
  if (p === 'deny') { t.why = 'Stopped: your permissions do not allow \u201c' + CATS[cat].toLowerCase() + '\u201d'; return false; }
  t.status = 'waiting';
  overlay(t, 'waiting', 'Tsetlin agent is waiting for approval');
  const said = await new Promise(res => {
    const timer = watch ? setInterval(async () => { const w = await watch().catch(() => 'gone'); if (w && t.ask) t.ask.done(w); }, 800) : null;
    t.ask = {cat, text, label: CATS[cat], done: v => { clearInterval(timer); t.ask = null; res(v); }};
    E.changed();
  });
  t.status = 'running'; E.changed();
  if (said === 'always') { t.allowed.add(cat); return true; }
  if (said === 'once') return true;
  if (said === 'stale' || said === 'gone') return said;
  t.why = 'Stopped by you at: ' + text;
  return false;
}
async function settle(tabId, first = 0) {
  if (first) await sleep(first);
  for (let i = 0; i < 100; i++) { const tab = await chrome.tabs.get(tabId); if (tab.status === 'complete') return tab; await sleep(100); }
  return chrome.tabs.get(tabId);
}
// after asking the browser to go somewhere: wait until it has really left, then until the new page is there
async function moved(tabId, before) {
  for (let i = 0; i < 30; i++) { const tab = await chrome.tabs.get(tabId); if (tab.url !== before || tab.status === 'loading') break; await sleep(50); }
  return settle(tabId);
}
// ---------------------------------------------------------------- real mouse and keyboard
// Clicks and keys go through chrome.debugger, so the page gets the same input as from a person's own mouse and
// keyboard. Chrome shows a bar while it is on; its Cancel button stops the tasks. It needs a tab that is in front:
// in a background tab, or where Chrome refuses, the control is used by script as before and the log says so once.
const wired = new Map();  // tab id -> the promise of being connected
const cdp = (tabId, method, args = {}) => Promise.race([chrome.debugger.sendCommand({tabId}, method, args),
  sleep(3000).then(() => { throw new Error('the browser did not take the input in time'); })]);
async function realOn(t) {
  if (!E.set.real || !chrome.debugger) return false;
  const say = why => { if (!t.saidScript) { t.saidScript = true; E.log(t, {t: 'note', text: 'Working by script, without the real mouse: ' + why}); } return false; };
  const tab = await chrome.tabs.get(t.tabId), win = await chrome.windows.get(tab.windowId);
  if (!tab.active || win.state === 'minimized') return say('the tab is in the background.');
  if (!wired.has(tab.id)) wired.set(tab.id, (async () => { await chrome.debugger.attach({tabId: tab.id}, '1.3');
    await cdp(tab.id, 'Emulation.setFocusEmulationEnabled', {enabled: true}); await sleep(350); })());  // the bar moves the page down
  try { await wired.get(tab.id); (t.wires = t.wires || new Set()).add(tab.id); return true; }
  catch (e) { wired.delete(tab.id); return say(String(e.message || e)); }
}
function unwire(t) { for (const id of t.wires || []) { if (E.tasks.some(x => x !== t && !x.ended && x.wires && x.wires.has(id))) continue;
  wired.delete(id); chrome.debugger.detach({tabId: id}).catch(() => {}); } }
if (chrome.debugger) chrome.debugger.onDetach.addListener((src, reason) => { wired.delete(src.tabId);
  if (reason === 'canceled_by_user') E.tasks.filter(t => !t.ended && t.wires && t.wires.has(src.tabId)).forEach(t => { t.why = 'Stopped by you from the browser\u2019s bar'; E.stop(t); }); });
async function realMouse(tabId, x, y, press = true) {
  await cdp(tabId, 'Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
  if (!press) return;
  await cdp(tabId, 'Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1});
  await cdp(tabId, 'Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1}).catch(() => {});  // the click may already have closed the page
}
const VK = {Enter: 13, Escape: 27, Tab: 9, ' ': 32, Backspace: 8, Delete: 46, PageDown: 34, PageUp: 33, Home: 36, End: 35, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39};
async function realKey(tabId, key) {
  const text = key === 'Enter' ? '\r' : key.length === 1 ? key : '', up = key.toUpperCase();
  const k = {key, windowsVirtualKeyCode: VK[key] || (/^[A-Z0-9]$/.test(up) ? up.charCodeAt(0) : 0), code: key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? 'Key' + up : /^\d$/.test(key) ? 'Digit' + key : key.length > 1 ? key : ''};
  await cdp(tabId, 'Input.dispatchKeyEvent', {type: text ? 'keyDown' : 'rawKeyDown', ...k, ...(text ? {text} : {})});
  await cdp(tabId, 'Input.dispatchKeyEvent', {type: 'keyUp', ...k}).catch(() => {});
}
async function realDo(t, step, r) {
  const id = t.tabId, d = r.real, inPage = (func, args) => chrome.scripting.executeScript({target: {tabId: id, frameIds: [r.frameId || 0]}, func, args}).then(x => x[0].result);
  if (d.do === 'hover') return realMouse(id, d.x, d.y, false);
  await realMouse(id, d.x, d.y);
  if (d.pick) { let spot = null; for (let i = 0; i < 8 && !spot; i++) { await sleep(150); spot = await inPage(v => gbxOption(v), [step.value]); }
    if (!spot) throw new Error('the opened list has no option \u201c' + step.value + '\u201d'); return realMouse(id, spot.x, spot.y); }
  if (d.do !== 'type' && d.do !== 'clear') return;
  if (!await inPage(i => gbxSelectIn(i), [d.id])) throw new Error('the field did not take the cursor');
  await realKey(id, 'Backspace');
  if (d.do === 'clear') return;
  const v = String(step.value == null ? '' : step.value);
  if (v.length > 200 || /[\n\r]/.test(v)) await cdp(id, 'Input.insertText', {text: v});
  else for (const ch of v) { if (t.stopAsked) throw STOP; await realKey(id, ch); if (t.mode === 'human') await sleep(35); }
  if (!await inPage((i, x) => gbxHolds(i, x), [d.id, v]).catch(() => true)) r.entry.note = 'The field changed what was typed.';
  if (step.enter) await realKey(id, 'Enter');
}
async function overlay(t, state, text) {
  try { await chrome.scripting.executeScript({target: {tabId: t.tabId}, func: (s, x) => globalThis.gbxOverlay && gbxOverlay(s, x), args: [state, text]}); } catch (e) {}
}

// ---------------------------------------------------------------- pages
// Run gbxAct in every frame of the task's tab (loading the core where it is missing) and return what each frame said.
async function callPage(t, step, o, frameIds) {
  const fn = (s, o, brain) => { if (typeof globalThis.gbxAct !== 'function' || (brain === 'nn' && !globalThis.GBX_NN)) return '__need'; globalThis.GBX_BRAIN = brain; return gbxAct(s, o); };
  const run = target => chrome.scripting.executeScript({target, func: fn, args: [step, o, t.brain]});
  let res;
  try { res = await run(frameIds ? {tabId: t.tabId, frameIds} : {tabId: t.tabId, allFrames: true}); }
  catch (e) { res = await run({tabId: t.tabId}); }
  const need = res.filter(r => r.result === '__need').map(r => r.frameId);
  for (const frameId of need) {
    try { await chrome.scripting.executeScript({target: {tabId: t.tabId, frameIds: [frameId]}, files: t.brain === 'nn' ? [...CORE, 'core/nn_model.js'] : CORE});
      const [r] = await run({tabId: t.tabId, frameIds: [frameId]}); res = res.filter(x => x.frameId !== frameId).concat([r]); } catch (e) {}
  }
  return res.filter(r => r.result && r.result !== '__need').map(r => ({...r.result, frameId: r.frameId})).sort((a, b) => a.frameId - b.frameId);
}
const avoidOf = t => standing(t).filter(r => r.type === 'avoid').flatMap(r => r.q);
function standing(t) {  // the rules that hold for the whole task: its own, then the person's standing rules
  const own = t.steps.filter(s => s.standing), all = E.rules ? gbxParseTask(E.rules).filter(s => s.standing) : [];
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
// One step on the page: wait for the page, find the control (retrying while the page settles), ask if needed, act, record.
async function pageStep(t, step, o = {}) {
  const pace = PACE[t.mode], passive = ['read', 'waitfor', 'find'].includes(step.type);
  let deadline = Date.now() + (step.type === 'waitfor' ? 20 : t.timeout) * 1000;
  for (;;) {
    if (t.stopAsked) throw STOP;
    const tab = await settle(t.tabId);
    if (/^consent\./.test(hostOf(tab.url))) { await needYou(t, 'the site asks about cookies first. Answer it, then press Continue'); deadline = Date.now() + t.timeout * 1000; continue; }
    if (!readable(tab.url)) return {ok: false, why: 'The agent cannot read this kind of page (' + (tab.url || 'empty tab').slice(0, 40) + '). Open a web page first'};
    const opts = {avoid: avoidOf(t), secret: !!o.secret, human: t.mode === 'human'};
    const rs = await callPage(t, step, {...opts, dry: !passive}).catch(e => [{ok: false, why: String(e.message || e)}]);
    if (rs.some(r => r.verify)) { await needYou(t, 'the page asks for human verification. Do it yourself, then press Continue'); deadline = Date.now() + t.timeout * 1000; continue; }
    const good = rs.filter(r => r.ok).sort((a, b) => ((b.entry || {}).score || 0) - ((a.entry || {}).score || 0))[0];
    if (!good) {
      if (Date.now() < deadline && !rs.some(r => r.retry === undefined && r.why)) { await sleep(200); continue; }
      const bad = rs.find(r => r.why) || {};
      return {ok: false, why: bad.why || 'The page did not answer'};
    }
    if (passive) {
      if (step.type === 'read') { const out = rs.filter(r => r.ok && r.out).map(r => r.out).join('\n'); t.outputs.push({title: step.text, text: out}); E.log(t, {t: 'out', title: step.text, text: out.slice(0, 400)}); }
      else if (good.out) E.log(t, {t: 'note', text: good.out});
      act(t, good.entry);
      return good;
    }
    const e = good.entry, cat = e.submit ? 'submit' : o.secret || (e.secretField && step.a === 'type') ? 'credentials' : CAT_OF[step.type] || 'interact';
    if (pace.glide && t.grid[cat] !== 'allow') await cursor(t, good, 220);
    const ok = await permit(t, cat, describe(e), async () => { const tb = await chrome.tabs.get(t.tabId); return readable(tb.url) ? '' : 'gone'; });
    if (ok === 'gone') return {ok: false, why: 'The tab left the page while the agent waited for approval'};
    if (ok !== true) return {ok: false, stop: true};
    if (pace.glide) await cursor(t, good, pace.glide);
    if (t.mode !== 'fast') overlay(t, 'working', 'Tsetlin agent: ' + step.text.slice(0, 60));
    const real = ['click', 'type', 'clear', 'select', 'check', 'uncheck', 'hover', 'submit', 'press'].includes(step.type) && await realOn(t);
    if (real && step.type === 'press') { await realKey(t.tabId, step.key); act(t, {...good.entry, by: 'mouse'}); await settle(t.tabId, pace.after); return good; }
    const wasTab = t.tabId;
    const [r] = await callPage(t, step, {...opts, real}, [good.frameId]).catch(err => [{ok: false, why: String(err.message || err)}]);
    if (!r || !r.ok) { if (r && r.retry && Date.now() < deadline) { await sleep(200); continue; } return {ok: false, why: (r && r.why) || 'The page changed before the action could be done'}; }
    if (r.real) {
      try { await realDo(t, step, r); r.entry.by = 'mouse'; }
      catch (err) { if (err === STOP) throw err; return {ok: false, why: 'The real mouse or keyboard failed: ' + String(err.message || err)}; }
      act(t, r.entry);
      if (r.real.blank) for (let i = 0; i < 20 && t.tabId === wasTab; i++) await sleep(50);  // the new tab is on its way; the task follows it
    } else act(t, r.entry);
    if (r.openTab) {  // a link meant for a new tab: opened here, and the task goes with it
      const tab = await chrome.tabs.create({url: r.openTab, active: t.mode !== 'fast'}); t.tabId = tab.id; t.own.push(tab.id); await group(t, tab.id);
      E.log(t, {t: 'note', text: 'The link opens a new tab; the task follows it.'}); await settle(tab.id, 100); }
    if (['click', 'type', 'select', 'check', 'uncheck'].includes(r.entry.what)) await settle(t.tabId, r.entry.what === 'click' || step.enter ? pace.after : 0);
    return r;
  }
}
function act(t, entry) { t.count++; E.log(t, {t: 'act', n: t.count, ...entry}); }
const describe = e => `${e.what} ${e.kind} \u201c${e.label}\u201d` + (e.text ? ' \u2192 \u201c' + e.text + '\u201d' : '');
async function cursor(t, r, ms) {
  if (!r.at) return;
  try { await chrome.scripting.executeScript({target: {tabId: t.tabId, frameIds: [r.frameId || 0]}, func: (x, y, l, m) => globalThis.gbxCursor && gbxCursor(x, y, l, m), args: [r.at.x, r.at.y, r.entry.what, ms]}); await sleep(ms + 60); } catch (e) {}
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
const tabName = x => (x.title || x.url || 'tab').slice(0, 60);

async function exec(t, s) {
  const cat = CAT_OF[s.type];
  const ask = async text => { const ok = await permit(t, cat, text || s.text); return ok === true; };
  const browser = (what, label) => { act(t, {what, kind: 'browser', label, rule: ''}); return {ok: true}; };
  const pageSteps = ['click', 'hover', 'clear', 'check', 'uncheck', 'select', 'press', 'scroll', 'read', 'find', 'waitfor', 'submit'];
  switch (s.type) {
    case 'open': {
      if (!(await ask())) return {ok: false, stop: true};
      if (s.newtab) { const tab = await chrome.tabs.create({url: s.url, active: t.mode !== 'fast' || !t.own.length && !t.fixedTab}); t.tabId = tab.id; t.own.push(tab.id); await group(t, tab.id); }
      else { const was = (await chrome.tabs.get(t.tabId)).url; await chrome.tabs.update(t.tabId, {url: s.url}); await moved(t.tabId, was); }
      await settle(t.tabId); t.went = true;
      return browser('open', s.url); }
    case 'sitesearch': {
      if (!(await ask())) return {ok: false, stop: true};
      const was = await chrome.tabs.get(t.tabId), bare = s.site.replace(/^www\./, '');
      if (!('.' + hostOf(was.url)).endsWith('.' + bare)) { await chrome.tabs.update(t.tabId, {url: 'https://' + s.site + '/'}); await moved(t.tabId, was.url); browser('open', s.site); }
      t.went = true;
      return pageStep(t, {type: 'type', a: 'type', value: s.q, vk: 'search', target: null, enter: true, text: s.text}); }
    case 'newtab': case 'newwindow': {
      if (!(await ask())) return {ok: false, stop: true};
      const tab = s.type === 'newwindow' ? (await chrome.windows.create(s.url ? {url: s.url} : {})).tabs[0] : await chrome.tabs.create(s.url ? {url: s.url} : {});
      t.tabId = tab.id; t.own.push(tab.id); if (s.type === 'newtab') await group(t, tab.id);
      await settle(t.tabId, 100);
      return browser(s.type === 'newwindow' ? 'new window' : 'new tab', s.url || 'empty'); }
    case 'search': {
      if (!(await ask())) return {ok: false, stop: true};
      // on a site this task has gone to, "search for" means that site's own search box, unless the web is named
      if (t.went && !/google|\bweb\b|internet|online|nettet/i.test(s.src)) {
        const find = {type: 'type', a: 'type', value: s.q, vk: 'search', target: null, enter: true, text: s.text};
        const rs = await callPage(t, find, {dry: true, quiet: true}).catch(() => []);
        if (rs.some(r => r.ok && r.entry.search)) return pageStep(t, find); }
      try { await chrome.search.query({text: s.q, tabId: t.tabId}); } catch (e) { await chrome.tabs.update(t.tabId, {url: 'https://duckduckgo.com/?q=' + encodeURIComponent(s.q)}); }
      await settle(t.tabId, 300);
      return browser('search', s.q); }
    case 'back': case 'forward': case 'reload': {
      if (!(await ask())) return {ok: false, stop: true};
      const was = (await chrome.tabs.get(t.tabId)).url;
      // Back and forward go through the page's own history: the browser's Back button skips pages that were left
      // without a person touching them, which is every page an agent passes through.
      try { if (s.type === 'reload') await chrome.tabs.reload(t.tabId);
        else if (readable(was)) await chrome.scripting.executeScript({target: {tabId: t.tabId}, func: d => history.go(d), args: [s.type === 'back' ? -1 : 1]});
        else await (s.type === 'back' ? chrome.tabs.goBack(t.tabId) : chrome.tabs.goForward(t.tabId)); }
      catch (e) { return {ok: false, why: 'There is no page to go ' + s.type + ' to'}; }
      await moved(t.tabId, was);
      return browser(s.type, tabName(await chrome.tabs.get(t.tabId))); }
    case 'switchtab': case 'closetab': {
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
    case 'wait': await sleep(s.ms); return browser('wait', s.ms / 1000 + ' s');
    case 'remember': { const tab = await chrome.tabs.get(t.tabId).catch(() => null), site = s.site || (s.secret && tab && readable(tab.url) ? hostOf(tab.url) : '');
      if (s.secret && !site) return {ok: false, why: 'A secret needs a site: write \u201cmy ' + s.key + ' for example.com is \u2026\u201d'};
      E.addFact({key: s.key, value: s.value, site, secret: s.secret}); s.value = s.secret ? '' : s.value;
      return browser('remember', s.key + (site ? ' for ' + site : '')); }
    case 'forget': { const n = E.forget(s.all ? null : s.key, s.site); return browser('forget', n + (n === 1 ? ' fact' : ' facts') + ' removed from memory'); }
    case 'type': {
      let value = s.value, secret = false, vk = s.vk || '';
      if (s.ref) { const host = hostOf((await chrome.tabs.get(t.tabId)).url), f = E.factFor(s.ref, host);
        if (!f) return {ok: false, why: 'Memory holds no \u201c' + s.ref + '\u201d' + (E.facts.some(x => x.key === s.ref && x.secret) ? ' for ' + (host || 'this page') + ': a secret is only used on the site it was saved for' : '') + '. Add it under Memory'};
        value = f.value; secret = f.secret; vk = gbxSemKey(f.key); }
      return pageStep(t, {...s, value, vk}, {secret}); }
    case 'login': return login(t);
    case 'fill': return fill(t);
    case 'click': { const r = await pageStep(t, s), w = !r.ok && !r.stop && s.target && gbxSite(s.target.text);
      if (r.ok) t.went = true;
      if (!w) return r;
      E.log(t, {t: 'note', text: r.why + '. It is a site the agent knows, so it is opened instead.'});
      return exec(t, {type: 'open', url: 'https://' + w.host + '/', text: 'Open ' + w.host}); }
    default: return pageSteps.includes(s.type) ? pageStep(t, s) : {ok: false, why: 'The agent does not know how to do \u201c' + s.type + '\u201d'};
  }
}

// Log in with the login saved for this site. Username first, then the password; a two-page login is followed.
async function login(t) {
  const tab = await settle(t.tabId), host = hostOf(tab.url);
  const pass = E.factFor('password', host), user = E.factFor(['username', 'email', 'login'], host);
  if (!pass) return {ok: false, why: 'Memory holds no password for ' + (host || 'this page') + '. Add one under Memory, with this site'};
  const ok = await permit(t, 'credentials', 'Log in on ' + host + (user ? ' as ' + user.value : ''));
  if (ok !== true) return {ok: false, stop: true};
  t.allowed.add('credentials'); t.allowed.add('submit');
  const quick = t.timeout; t.timeout = 2;
  try {
    if (user) await pageStep(t, {type: 'type', a: 'type', value: user.value, vk: gbxSemKey(user.key) === 'email' ? 'email' : 'username', target: null, text: 'Type the user name'});
    let p = await pageStep(t, {type: 'type', a: 'type', value: pass.value, vk: 'password', target: null, text: 'Type the password'}, {secret: true});
    if (!p.ok) { await pageStep(t, {type: 'submit', text: 'Go on to the password'}); await settle(t.tabId, 300); t.timeout = quick;
      p = await pageStep(t, {type: 'type', a: 'type', value: pass.value, vk: 'password', target: null, text: 'Type the password'}, {secret: true}); }
    if (!p.ok) return {ok: false, why: 'No password field was found on ' + host};
    return pageStep(t, {type: 'submit', text: 'Send the login form'});
  } finally { t.timeout = quick; t.allowed.delete('credentials'); t.allowed.delete('submit'); }
}

// Fill in the form or survey on the page: the survey skill of earlier versions, one action at a time, until the page is done.
async function fill(t) {
  const persona = t.persona || E.persona(), rules = standing(t).filter(r => r.type !== 'stop' || true), pace = PACE[t.mode];
  const frame = async () => {
    const run = (target, what) => chrome.scripting.executeScript({target, ...what});
    let res;
    try { res = await run({tabId: t.tabId, allFrames: true}, {func: () => typeof globalThis.gbxStep === 'function'}); }
    catch (e) { res = await run({tabId: t.tabId}, {func: () => typeof globalThis.gbxStep === 'function'}); }
    for (const r of res.filter(r => !r.result)) { try { await run({tabId: t.tabId, frameIds: [r.frameId]}, {files: CORE}); } catch (e) {} }
    let best = null;
    for (const r of res) { try { const [c] = await run({tabId: t.tabId, frameIds: [r.frameId]}, {func: () => gbxFrameState()}); if (!c || !c.result) continue;
      if (c.result.stop && c.result.stop.reason === 'verification') return {stop: c.result.stop};
      if (!best || c.result.count > best.n || (c.result.count === best.n && r.frameId === 0)) best = {frameId: r.frameId, n: c.result.count}; } catch (e) {} }
    return best || {stop: {reason: 'error', why: 'The extension could not read any frame', unread: true}};
  };
  const one = async (dry, quiet) => { const real = !dry && await realOn(t); const f = await frame(); if (f.stop) return {done: true, ...f.stop};
    const [r] = await chrome.scripting.executeScript({target: {tabId: t.tabId, frameIds: [f.frameId]}, func: (p, m, o) => gbxStep(p, m, o), args: [persona, t.memory, {dry, real, lean: true, quiet: !!quiet, rules}]});
    return {...(r && r.result ? r.result : {done: true, reason: 'error', why: 'The page did not answer', unread: true}), frameId: f.frameId}; };
  let waits = 0, n = 0, lastUrl = '';
  for (let i = 0; i < 400; i++) {
    if (t.stopAsked) throw STOP;
    if (t.paused) await gate(t);
    const tab = await chrome.tabs.get(t.tabId).catch(() => null);
    if (!tab) return {ok: false, why: 'The tab was closed'};
    if (!readable(tab.url)) return {ok: false, why: 'The tab left the form for a page the agent cannot read'};
    if (lastUrl && tab.url !== lastUrl) E.log(t, {t: 'note', text: 'Page changed: ' + tabName(tab)});
    lastUrl = tab.url;
    const peek = await one(true);
    if (peek.done) {
      if (peek.reason === 'verification') { await needYou(t, 'the page asks for human verification. Do it yourself, then press Continue'); continue; }
      if ((peek.reason === 'unconfirmed' || peek.unread || tab.status !== 'complete') && waits < 8 && peek.reason !== 'rule') { waits++; await sleep(600); continue; }
      if (peek.reason === 'completed' || (n > 0 && peek.reason === 'unconfirmed')) { E.log(t, {t: 'note', text: peek.why + '. ' + n + (n === 1 ? ' action' : ' actions') + ' on the form.'}); return {ok: true}; }
      if (peek.reason === 'rule') { t.why = peek.why; return {ok: false, stop: true}; }
      return {ok: false, why: peek.why};
    }
    const e = peek.entry, ok = await permit(t, e.submit ? 'submit' : 'interact', describe({...e, text: e.what === 'type' ? e.text : ''}) + (e.submit ? '. This hands in the answers' : ''),
      async () => { const tb = await chrome.tabs.get(t.tabId); if (!readable(tb.url)) return 'gone'; if (tb.status !== 'complete') return ''; const now = await one(true, true); return now.done || now.key !== peek.key ? 'stale' : ''; });
    if (ok === 'stale') { E.log(t, {t: 'note', text: 'The page changed while the agent waited for approval, so that question was withdrawn.'}); continue; }
    if (ok === 'gone') return {ok: false, why: 'The tab left the form while the agent waited for approval'};
    if (ok !== true) return {ok: false, stop: true};
    if (pace.glide) await cursor(t, {at: peek.at, frameId: peek.frameId, entry: {what: e.what === 'click' ? 'click' : e.what === 'type' ? 'type' : 'set'}}, pace.glide);
    if (t.mode !== 'fast') overlay(t, 'working', 'Tsetlin agent is working \u00b7 action ' + (t.count + 1));
    const r = await one(false);
    if (r.done) continue;
    if (r.real) { await realMouse(t.tabId, r.real.x, r.real.y); r.entry.by = 'mouse'; }
    t.memory[r.key] = (t.memory[r.key] || 0) + 1; n++; waits = 0;
    if (r.entry.ruleId) t.hits[r.entry.ruleId] = (t.hits[r.entry.ruleId] || 0) + 1;
    act(t, r.entry);
    if (r.entry.error) return {ok: false, why: 'An action on the form failed: ' + r.entry.error};
    if (r.entry.kind === 'button' || r.entry.kind === 'link') await settle(t.tabId, 250);
    if (r.entry.what === 'open list') await sleep(350);
    if (pace.gap) await sleep(pace.gap);
  }
  return {ok: false, why: 'Stopped at the 400 action limit. Completion is unconfirmed'};
}

// ---------------------------------------------------------------- the browser around the tasks
// A link that opens a new tab is followed; a closed tab is noticed.
chrome.tabs.onCreated.addListener(tab => { const t = E.tasks.find(x => !x.ended && x.started && x.tabId === tab.openerTabId);
  if (t && tab.id !== t.tabId) { t.tabId = tab.id; t.own.push(tab.id); E.log(t, {t: 'note', text: 'The page opened a new tab; the task follows it.'}); }
  E.changed(); });
chrome.tabs.onRemoved.addListener(async id => { for (const t of E.tasks.filter(x => !x.ended && x.tabId === id)) { const next = await activeTab().catch(() => null);
    if (next) { t.tabId = next.id; E.log(t, {t: 'note', text: 'The task\u2019s tab was closed; it continues in \u201c' + tabName(next) + '\u201d.'}); } else E.stop(t); }
  E.changed(); });
chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.title || ch.url || ch.status) E.changed(); });
chrome.tabs.onActivated.addListener(() => E.changed());

// The record of a task as a page a person can read and keep. Secrets were never written into the log, so none are here.
E.report = t => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])), clock = ms => new Date(ms).toISOString().slice(11, 19);
  const rows = t.log.map(e => e.t === 'step' ? `<tr class="run"><td colspan="5"><b>${esc(e.text)}</b>${e.rule ? '<br><code>' + esc(e.rule) + '</code>' : ''}</td></tr>`
    : e.t === 'act' ? `<tr><td>${e.n}</td><td>${clock(e.time)}</td><td>${esc(e.what)} ${esc(e.kind)}${e.question ? '<br>' + esc(e.question) : ''}</td><td><b>${esc(e.label)}</b>${e.text ? ' \u2192 ' + esc(e.text) : ''}${e.guard ? '<br>Guard: ' + esc(e.guard) : ''}${e.note ? '<br>Note: ' + esc(e.note) : ''}</td><td><code>${esc(e.rule)}</code></td></tr>`
    : `<tr class="${e.t}"><td></td><td>${clock(e.time)}</td><td colspan="3">${e.t === 'end' ? '<b>' + esc(e.text) + '</b>' : esc((e.title ? e.title + ': ' : '') + e.text)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tsetlin Agent task report</title><style>
body{font:14px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;color:#16203a}h1{font-size:20px}table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d5dbe6;padding:5px 8px;text-align:left;vertical-align:top}th,tr.run td{background:#eef2fb}tr.note td,tr.out td{color:#5b6477}tr.end td{background:#f6f3e6}
code{font:11px ui-monospace,Consolas,monospace;color:#555}pre{white-space:pre-wrap;background:#f6f7fa;padding:8px;border-radius:6px}</style></head><body>
<h1>Tsetlin Agent: task report</h1><p><b>${esc(t.name)}</b><br>Result: ${esc(t.status)}. ${esc(t.why)}<br>Started ${new Date(t.started).toISOString()} \u00b7 ${t.count} actions \u00b7 pace ${esc(t.mode)} \u00b7 permissions ${esc(t.perm)} \u00b7 model ${t.brain === 'nn' ? 'neural baseline' : 'Tsetlin Machine'}</p>
<pre>${esc(t.text)}</pre><table><tr><th>#</th><th>Time</th><th>Action</th><th>On</th><th>Rule that chose it</th></tr>${rows}</table>
${t.outputs.filter(o => !o.img).map(o => '<h3>' + esc(o.title) + '</h3><pre>' + esc(o.text) + '</pre>').join('')}</body></html>`;
};
