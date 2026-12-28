// Every limit on the agent stands in this file, and every one is the person's choice. Nothing else in the code holds it back.
//   acts     what it may do: 'allow', 'ask' (it waits for a yes) or 'deny'
//   guards   how far it may go
// A preset sets them all. 'bypass' is "No limits": no questions, no caps, no pauses, nothing held back.
// It is about this agent only. A lock on somebody else's door stays theirs: a website's own check for humans is never answered by the
// agent. With No limits it does not wait for the person either: it goes on another way, and says so at the end.
// The same file is used by the engine (which keeps to it) and by the panel (which shows it).
//   gbxMay(limits, act, o)   {go: 'allow' | 'ask' | 'deny', why}   the one place where it is decided
//   gbxPreset(name)          the settings of a preset               gbxPresetOf(grid, guard)   which preset these are, or 'custom'
//   gbxLimitsFrom(set)       settings of any earlier version, made whole
const GBX_ACTS = {
  navigate: ['Open pages and search', ''],
  interact: ['Click, type and choose on pages', ''],
  tabs: ['Open and switch tabs', ''],
  close: ['Close tabs', ''],
  submit: ['Send', 'messages, posts, applications and other forms'],
  buy: ['Buy', 'orders, bookings and payments'],
  remove: ['Delete', 'also cancelling and unsubscribing'],
  credentials: ['Log in', 'with a login saved in Memory'],
  account: ['Make accounts', 'and agree to terms'],
  upload: ['Hand over files', 'your CV, a picture, a document'],
  browser: ['Use the browser', 'downloads, bookmarks and zoom'],
};
const GBX_GUARDS = {
  unknown: {name: 'A question I have no answer for', pick: {ask: 'Ask me', skip: 'Leave it open and go on', decide: 'Choose an answer itself, and tell me which'}},
  numbers: {name: 'Card, bank and ID numbers saved in Memory', pick: {never: 'Never type them', ask: 'Ask me each time', use: 'Use them'}},
  passwords: {name: 'A saved password', pick: {own: 'Only on the site it belongs to', any: 'On any site I say'}},
  wall: {name: 'What only a person can do, such as a website\u2019s human check', pick: {ask: 'Wait for me', go: 'Go on without me, and tell me afterwards'}},
  codes: {name: 'A code sent by e-mail', pick: {ask: 'Ask me for it', mail: 'Look for it in my open mailbox'}},
  cookies: {name: 'Cookie questions', pick: {ask: 'Ask me', pass: 'Reject, or accept when that is the only way on', reject: 'Always reject', accept: 'Always accept'}},
  spend: {name: 'Ask me before it pays more than', number: true, none: 'any amount', cur: true},
  sends: {name: 'Most things it may send or buy in one day', number: true, none: 'no limit'},
  actions: {name: 'Most actions in one task', number: true, none: 'no limit'},
  gentle: {name: 'Go easy on websites', check: 'Pause between pages, and leave a site alone for a while when it refuses'},
  rules: {name: 'My standing rules', check: 'Keep to what I wrote under Rules with \u201cnever\u201d and \u201cstop when\u201d'},
  away: {name: 'Sites to stay away from', list: true},
};
const every = v => Object.fromEntries(Object.keys(GBX_ACTS).map(a => [a, v]));
const GBX_PRESETS = {
  ask: {name: 'Ask me first', text: 'It asks before everything it does.',
    grid: every('ask'), guard: {unknown: 'ask', numbers: 'ask', passwords: 'own', wall: 'ask', codes: 'ask', cookies: 'ask', spend: 0, sends: 0, actions: 0, gentle: true, rules: true}},
  careful: {name: 'Careful', text: 'It works alone, and asks before it sends, buys, deletes or makes an account.',
    grid: {...every('allow'), submit: 'ask', buy: 'ask', remove: 'ask', account: 'ask'}, guard: {unknown: 'ask', numbers: 'ask', passwords: 'own', wall: 'ask', codes: 'ask', cookies: 'pass', spend: 0, sends: 0, actions: 0, gentle: true, rules: true}},
  bypass: {name: 'No limits', text: 'Every limit is off. It never asks, never waits for you and never holds back.',
    grid: every('allow'), guard: {unknown: 'decide', numbers: 'use', passwords: 'any', wall: 'go', codes: 'mail', cookies: 'pass', spend: 0, sends: 0, actions: 0, gentle: false, rules: false}},
};
const gbxPreset = p => ({perm: p, grid: {...GBX_PRESETS[p].grid}, guard: {...GBX_PRESETS[p].guard, cur: '', away: []}});
// Sites to stay away from are the person's own list and belong to no preset, but No limits means that there is none.
const gbxPresetOf = (grid, guard) => Object.keys(GBX_PRESETS).find(p => Object.keys(GBX_ACTS).every(a => GBX_PRESETS[p].grid[a] === grid[a])
  && Object.keys(GBX_GUARDS).every(k => k === 'away' ? p !== 'bypass' || !(guard.away || []).length : GBX_PRESETS[p].guard[k] === guard[k])) || 'custom';

const OUTWARD = ['submit', 'buy', 'account'];
// o: amount {n, cur} what a payment comes to, when the page says it; sent: how many things went out today
const gbxMay = ({grid, guard}, act, o = {}) => {
  if (act === 'numbers') return {go: {never: 'deny', use: 'allow'}[guard.numbers] || 'ask', why: ''};
  const go = grid[act] || 'allow'; if (go !== 'allow') return {go, why: ''};
  const a = o.amount, cur = guard.cur ? ' ' + guard.cur : '';
  const why = act === 'buy' && guard.spend > 0 ? !a ? 'I cannot read what it costs' : guard.cur && a.cur && a.cur !== guard.cur ? 'It costs ' + a.n + ' ' + a.cur + ', and your limit is in ' + guard.cur : a.n > guard.spend ? 'It costs ' + a.n + (a.cur ? ' ' + a.cur : '') + ', more than your limit of ' + guard.spend + cur : '' : '';
  if (why) return {go: 'ask', why};
  return OUTWARD.includes(act) && guard.sends > 0 && (o.sent || 0) >= guard.sends ? {go: 'ask', why: 'It has sent ' + o.sent + ' things today, the most you allow in a day'} : {go, why: ''};
};
// Settings of an earlier version, or a damaged copy: what is missing or impossible is taken from the preset it was nearest to.
const gbxLimitsFrom = set => {
  const old = {...(set.grid || {})}, base = gbxPreset(GBX_PRESETS[set.perm] ? set.perm : 'careful'), grid = {}, guard = {cur: ''}, was = set.guard || (set.cookies && set.cookies !== 'ask' ? {cookies: set.cookies} : {});
  if (!set.guard && GBX_PRESETS[set.perm]) Object.assign(old, base.grid);  // version 4 had seven acts: a preset stays the preset it was, and "send" stood for buying and deleting too
  else if (!set.guard) for (const a of ['buy', 'remove', 'account']) if (old.submit && !old[a]) old[a] = old.submit;
  for (const a in GBX_ACTS) grid[a] = ['allow', 'ask', 'deny'].includes(old[a]) ? old[a] : base.grid[a];
  for (const k in GBX_GUARDS) { const g = GBX_GUARDS[k], v = was[k]; guard[k] = g.pick ? (Object.hasOwn(g.pick, v) ? v : base.guard[k]) : g.number ? (v > 0 && isFinite(v) ? +v : 0) : g.list ? (Array.isArray(v) ? v.map(String) : []) : typeof v === 'boolean' ? v : base.guard[k]; }
  if (/^[A-Z]{3}$/.test(was.cur)) guard.cur = was.cur;
  return {grid, guard, perm: gbxPresetOf(grid, guard)};
};
Object.assign(globalThis, {GBX_ACTS, GBX_GUARDS, GBX_PRESETS, gbxPreset, gbxPresetOf, gbxMay, gbxLimitsFrom});
