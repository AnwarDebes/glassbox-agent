// Long work in a made-up world: lists of many pages, items that do not load, walls that appear.
//   node train/long_world.cjs          writes data/agent_long.json        node train/long_world.cjs --eval   long chains with the trained models
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const HERE = path.join(__dirname, '..'), ctx = vm.createContext({});
const load = f => vm.runInContext(fs.readFileSync(path.join(HERE, 'extension', 'core', f), 'utf8'), ctx, {filename: f});
load('longplan.js');
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function play(R, trouble, size, choose, visit) {
  const p = x => R() < x, int = n => Math.floor(R() * n), goal = ctx.GBX_LONG_GOALS[int(5)], g = {goal}, list = goal === 'each' || goal === 'collect';
  const pages = list ? 1 + int(size.pages) : 1, per = 1 + int(size.per), max = list && p(0.25) ? 1 + int(pages * per) : goal === 'research' ? 1 + int(5) : 0;
  let queue = goal === 'compare' ? 2 + int(4) : goal === 'cheapest' ? 1 : 0, page = 1, slow = 0, badItem = p(trouble * 0.1); const notes = {n: 0, skipped: 0, seen: 0};
  let s = {on_list: list, on_item: goal === 'collect'}, fail = {}, dead = 0;
  const truth = goal === 'each' ? Math.min(max || 1e9, pages * per) : goal === 'collect' ? pages : goal === 'research' ? Math.min(max, per) : queue;
  const ok = a => { fail = {}; dead = 0; return a; };
  for (let n = 1; n < 400000; n++) {
    s.left = queue > 0; s.has_notes = notes.n > 0; s.has_next = list && page < pages; s.enough = !!max && notes.n + notes.skipped >= max; s.loading = slow > 0;
    if (p(trouble * 0.02)) s.cookie_wall = true; if (p(trouble * 0.004)) s.human_wall = true;
    const f = ctx.gbxLongFacts(g, s, fail); if (visit) visit(f);
    let a = choose(f, fail);
    const can = ctx.gbxLongAllowed(a, s);
    if (a === 'done' && can) return {ok: notes.n + notes.skipped >= (goal === 'collect' && max ? Math.min(max, truth) : truth) || !!s.opened_best, n, lost: s.opened_best || (goal === 'collect' && max) ? 0 : truth - notes.n - notes.skipped, skipped: notes.skipped};
    if (a === 'give_up') return {ok: notes.n === 0 && (goal === 'cheapest' || goal === 'research' || notes.skipped > 0 || per === 0), n, a, lost: 0};
    if (++dead > 60) return {ok: false, n, a: 'circles', lost: truth - notes.n};
    // moving through lists is retried quietly before it counts as failed, so that fails rarely
    const blocked = (s.human_wall && !['ask_person', 'skip'].includes(a)) || (s.cookie_wall && !['cookies', 'ask_person', 'skip'].includes(a));
    if (blocked || !can || (!['wait', 'skip', 'ask_person', 'report'].includes(a) && p(['gather', 'next_page', 'back_to_list'].includes(a) ? (trouble * 0.08) ** 3 : trouble * 0.08))) { fail[a] = (fail[a] || 0) + 1; continue; }
    if (a === 'wait') { slow--; fail.waits = (fail.waits || 0) + 1; if (fail.waits > 5) fail.wait_long = true; if (slow > 50) slow++; }
    else if (a === 'ask_person') { s.human_wall = s.cookie_wall = false; ok(); }
    else if (a === 'cookies') { s.cookie_wall = false; ok(); }
    else if (a === 'gather') { if (s.gathered || !(goal === 'research' || s.on_list)) { fail.gather = (fail.gather || 0) + 1; continue; } queue = goal === 'research' ? Math.min(per, max + 2) : per; s.gathered = true; ok(); }
    else if (a === 'next_item') { if (s.on_item && !s.noted) notes.lostNow = 1; queue--; s = {...s, on_item: true, noted: false, on_list: false}; badItem = p(trouble * 0.05); slow = p(0.2) ? 1 + int(3) : p(trouble * 0.02) ? 99 : 0; ok(); }
    else if (a === 'take_note') { if (badItem) { fail.take_note = (fail.take_note || 0) + 1; continue; } notes.n++; s.noted = true; slow = 0; ok(); }
    else if (a === 'skip') { if (s.on_item && !s.noted) { s.noted = true; s.human_wall = false; notes.skipped++; } else if (queue > 0) { queue--; notes.skipped++; } slow = 0; badItem = false; ok(); }
    else if (a === 'back_to_list') { s = {...s, on_list: true, on_item: goal === 'collect'}; slow = p(0.2) ? 1 : 0; ok(); }
    else if (a === 'next_page') { page++; s = {...s, on_list: true, gathered: false, on_item: goal === 'collect', noted: false}; slow = p(0.2) ? 1 + int(2) : 0; ok(); }
    else if (a === 'report') s.reported = true;
    else if (a === 'open_best') s.opened_best = true;
  }
  return {ok: false, n: 400000, a: 'endless'};
}
if (process.argv.includes('--eval')) {
  for (const f of ['tm.js', 'long_model.js']) load(f);
  const out = {};
  for (const name of ['tm', 'nn', 'teacher']) { ctx.GBX_BRAIN = name; const choose = name === 'teacher' ? f => ctx.gbxLongTeacher(f) : (f, m) => ctx.gbxLongNext(f, m).action;
    out[name] = {};
    for (const [level, size, N] of [['short', {pages: 4, per: 8}, 1000], ['long', {pages: 60, per: 60}, 60]]) { const R = rng(515); let ok = 0, n = 0, most = 0, lost = 0;
      for (let i = 0; i < N; i++) { const r = play(R, 0.6, size, choose); ok += r.ok; n += r.n; most = Math.max(most, r.n); if (r.ok && r.lost > 0) lost += r.lost; }
      out[name][level] = {chains: N, finished: ok / N, actions: Math.round(n / N), longest: most, items_lost: lost}; }
    console.log(name, JSON.stringify(out[name])); }
  fs.writeFileSync(path.join(HERE, 'bench', 'results', 'long_worlds.json'), JSON.stringify(out, null, 1));
} else {
  const A = ctx.GBX_LONG_ACTIONS, R = rng(31), seen = new Map();
  for (let i = 0; i < 9000; i++) play(R, R() < 0.2 ? 0 : 1.5, {pages: 4, per: 4}, f => R() < 0.12 ? A[Math.floor(R() * A.length)] : ctx.gbxLongTeacher(f), f => { const k = f.join(' '); seen.set(k, (seen.get(k) || 0) + 1); });
  const S = rng(8), test = new Set([...seen.keys()].filter(() => S() < 0.2)), rows = keys => keys.map(k => ({f: k.split(' '), y: A.indexOf(ctx.gbxLongTeacher(k.split(' ')))}));
  const train = [...seen].filter(([k]) => !test.has(k)).flatMap(([k, n]) => Array(Math.min(6, 1 + Math.floor(Math.log2(n + 1)))).fill(k));
  fs.writeFileSync(path.join(HERE, 'data', 'agent_long.json'), JSON.stringify({actions: A, train: rows(train), test: rows([...test])}));
  console.log('situations', seen.size, 'training rows', train.length, 'held out', test.size);
}
