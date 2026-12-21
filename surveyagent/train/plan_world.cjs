// A small made-up web for the planner: sites that sometimes fail, hide their search box, have no such channel, or put a
// cookie or robot question in the way.   node train/plan_world.cjs          writes data/agent_plan.json (for training)
//                                        node train/plan_world.cjs --eval   plays goals with the trained models
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const HERE = path.join(__dirname, '..'), ctx = vm.createContext({});
const load = f => vm.runInContext(fs.readFileSync(path.join(HERE, 'extension', 'core', f), 'utf8'), ctx, {filename: f});
load('planner.js');
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// One goal, played to its end. choose(facts, mem) picks the action; trouble (0..1) is how often things go wrong.
function play(R, trouble, choose, visit) {
  const p = x => R() < x, g = {goal: ctx.GBX_PLAN_GOALS[Math.floor(R() * 7)], q: 'x', host: 'site'}, video = ['latest', 'play', 'channel'].includes(g.goal);
  const noChannel = p(trouble * 0.5), noBox = p(trouble * 0.3), deadSite = p(trouble * 0.15);
  let s = {}, reached = false; const mem = {did: {}, fail: {}};
  if (!['answer', 'lookup'].includes(g.goal) && p(0.35)) s = {here: true, sees_box: !noBox, sees_item: video && p(0.6)};               // already on the site
  if (g.goal === 'latest' && p(0.12)) s = {here: true, sees_box: true, [p(0.5) ? 'channel' : 'videos']: true, sees_item: true};
  if (g.goal === 'channel' && p(0.05)) s = {here: true, sees_box: true, channel: true};
  if (p(0.1)) s.webresults = !s.here;
  // "use": the control sits in the menu, further down, behind a pop-up, comes with a reload, or is not there at all
  const spot = ['menu', 'below', 'popup', 'reload', 'nowhere'][Math.floor(R() * 5)], depth = 1 + Math.floor(R() * 4); let down = 0, loading = 0;
  if (g.goal === 'use') s = {menu: spot === 'menu' || p(0.4), more_below: spot === 'below' || p(0.6), popup: spot === 'popup' || p(trouble * 0.3)};
  for (let n = 0; n < 24; n++) {
    if (p(trouble * 0.18)) s = {...s, cookie_wall: true};
    if (p(trouble * 0.05) || (mem.did.search_web === 1 && !mem.did.other_source && ['answer', 'lookup'].includes(g.goal) && p(trouble * 0.3))) s = {...s, human_wall: true};
    // what a real page also shows and the goal does not care about
    const extra = {}; if (g.goal !== 'use') for (const k of ['menu', 'more_below', 'popup']) if (p(0.4)) extra[k] = true;
    if (g.goal === 'use') for (const k of ['sees_box', 'sees_item', 'sees_channel', 'here']) if (p(0.25)) extra[k] = true;
    if (['find', 'answer'].includes(g.goal) && p(0.2)) extra.sees_item = true;
    if (g.goal !== 'lookup' && p(0.4)) extra.sees_result = true;
    const slow = loading > 0 ? {sees_item: false, sees_channel: false, sees_result: false} : {}, now = {...s, ...extra, ...slow};
    const facts = ctx.gbxPlanFacts(g, now, mem), a = choose(facts, mem, ctx.gbxPlanReached(g, now, mem));
    if (visit) visit(facts);
    if (a === 'done') return {ok: reached || (g.goal === 'channel' && !!(s.channel || s.videos)), n, a};
    if (a === 'give_up') return {ok: false, n, a, fair: noChannel || noBox || deadSite || (g.goal === 'use' && spot === 'nowhere') || Object.values(mem.fail).some(x => x > 1)};
    // does it work here and now?
    const blocked = (s.human_wall && a !== 'ask_person' && a !== 'other_source') || (s.cookie_wall && a !== 'cookies' && a !== 'ask_person' && a !== 'other_source');
    const can = {open_site: !deadSite, search_site: s.here && !noBox, search_web: true, wait: true, open_channel: now.sees_channel, open_videos: s.channel, open_item: now.sees_item && (s.results || s.videos || s.channel), read_out: s.webresults || s.article, open_result: now.sees_result && s.webresults, other_source: true, use_it: s.sees_target, close_popup: s.popup, open_menu: s.menu, scroll_on: s.more_below, reload: true, cookies: s.cookie_wall, ask_person: s.cookie_wall || s.human_wall}[a];
    if (blocked || !can || (a !== 'ask_person' && a !== 'wait' && p(trouble * 0.2))) { mem.fail[a] = (mem.fail[a] || 0) + 1; continue; }
    mem.did[a] = (mem.did[a] || 0) + 1;
    s = ctx.gbxPlanEffect(g, a, s);
    if (a === 'wait') loading--; else if (['open_site', 'search_site', 'search_web', 'other_source', 'open_channel', 'open_videos'].includes(a)) loading = p(0.3 + trouble * 0.3) ? 1 + Math.floor(R() * 3) : p(trouble * 0.05) ? 99 : 0;   // slow, or never loads
    if (a === 'close_popup') s = {...s, popup: false, sees_target: s.sees_target || spot === 'popup'};
    if (a === 'open_menu') s = {...s, menu: false, sees_target: s.sees_target || spot === 'menu'};
    if (a === 'scroll_on') { down++; s = {...s, sees_target: s.sees_target || (spot === 'below' && down >= depth), more_below: spot === 'below' ? down < 5 : p(0.6)}; }
    if (a === 'reload') s = {...s, sees_target: spot === 'reload', popup: false};
    if (noBox) s.sees_box = false;
    if (noChannel) s.sees_channel = false;
    if (a === 'search_site' && p(trouble * 0.15)) s.sees_item = false;
    // "find" is reached by searching, "answer" by reading the results, the video goals by opening a video from the right list
    if (a === 'use_it' || a === 'open_item' || a === 'read_out' || a === 'open_result' || (g.goal === 'find' && a.startsWith('search'))) reached = true;
  }
  return {ok: false, n: 24, a: 'endless'};
}

if (process.argv.includes('--eval')) {
  for (const f of ['tm.js', 'plan_model.js']) load(f);
  const out = {};
  for (const [name, choose] of [['tm', (f, m, r) => ctx.gbxPlanNext(f, m, r).action], ['nn', (f, m, r) => ctx.gbxPlanNext(f, m, r).action], ['teacher', f => ctx.gbxPlanTeacher(f)]]) {
    ctx.GBX_BRAIN = name;
    for (const [level, trouble] of [['smooth', 0], ['usual', 0.5], ['rough', 1]]) {
      const R = rng(4242), N = 2000; let ok = 0, fair = 0, steps = 0, endless = 0;
      for (let i = 0; i < N; i++) { const r = play(R, trouble, choose); ok += r.ok; fair += !r.ok && !!r.fair; endless += r.a === 'endless'; steps += r.n; }
      (out[name] = out[name] || {})[level] = {goals: N, reached: ok / N, gave_up_rightly: fair / N, endless: endless / N, actions: steps / N};
    }
    console.log(name, JSON.stringify(out[name]));
  }
  fs.writeFileSync(path.join(HERE, 'bench', 'results', 'plan_worlds.json'), JSON.stringify(out, null, 1));
} else {
  // situations met on the way, labelled by the teacher. One in five moves is random, so that odd situations are seen too.
  const A = ctx.GBX_PLAN_ACTIONS, gather = (seed, n, skip) => { const R = rng(seed), seen = new Map();
    for (let i = 0; i < n; i++) play(R, R() < 0.2 ? 0 : 1, f => R() < 0.2 ? A[Math.floor(R() * A.length)] : ctx.gbxPlanTeacher(f), f => { const k = f.join(' '); if (!skip || !skip.has(k)) seen.set(k, (seen.get(k) || 0) + 1); });
    return seen; };
  const all = gather(7, 14000), R = rng(99), test = new Set([...all.keys()].filter(() => R() < 0.25));  // a quarter of the situations is never trained on
  const rows = keys => keys.map(k => ({f: k.split(' '), y: A.indexOf(ctx.gbxPlanTeacher(k.split(' ')))}));
  const train = [...all].filter(([k]) => !test.has(k)).flatMap(([k, n]) => Array(Math.min(4, Math.ceil(Math.log2(n + 1)))).fill(k));
  fs.mkdirSync(path.join(HERE, 'data'), {recursive: true});
  fs.writeFileSync(path.join(HERE, 'data', 'agent_plan.json'), JSON.stringify({actions: A, train: rows(train), test: rows([...test])}));
  console.log('situations', all.size, 'training rows', train.length, 'held out', test.size);
}
