// Every limit on the agent stands in this file, and every one is the person's choice. Nothing else in the code holds it back.
//   acts     what it may do: 'allow', 'ask' (it waits for a yes) or 'deny'
//   guards   how far it may go
// A preset sets them all. 'bypass' is "No limits": no questions, no caps, no pauses, nothing held back.
// It is about this agent only. A lock on somebody else's door stays theirs: a website that wants to see a human gets a human.
// The same file is used by the engine (which keeps to it) and by the panel (which shows it).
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
  cookies: {name: 'Cookie questions', pick: {ask: 'Ask me', pass: 'Reject, or accept when that is the only way on', reject: 'Always reject', accept: 'Always accept'}},
  spend: {name: 'Ask me before it pays more than', number: true, none: 'any amount'},
  sends: {name: 'Most things it may send in one day', number: true, none: 'no limit'},
  actions: {name: 'Most actions in one task', number: true, none: 'no limit'},
  gentle: {name: 'Go easy on websites', check: 'Pause between pages, and leave a site alone for a while when it refuses'},
  away: {name: 'Sites to stay away from', list: true},
};
const every = v => Object.fromEntries(Object.keys(GBX_ACTS).map(a => [a, v]));
const GBX_PRESETS = {
  ask: {name: 'Ask me first', text: 'It asks before everything it does.',
    grid: every('ask'), guard: {unknown: 'ask', numbers: 'ask', passwords: 'own', cookies: 'ask', spend: 0, sends: 0, actions: 0, gentle: true, away: []}},
  careful: {name: 'Careful', text: 'It works alone, and asks before it sends, buys, deletes or makes an account.',
    grid: {...every('allow'), submit: 'ask', buy: 'ask', remove: 'ask', account: 'ask'}, guard: {unknown: 'ask', numbers: 'ask', passwords: 'own', cookies: 'pass', spend: 0, sends: 0, actions: 0, gentle: true, away: []}},
  bypass: {name: 'No limits', text: 'It never asks and never holds back. Every limit is off.',
    grid: every('allow'), guard: {unknown: 'decide', numbers: 'use', passwords: 'any', cookies: 'pass', spend: 0, sends: 0, actions: 0, gentle: false, away: []}},
};
const gbxPreset = p => ({grid: {...GBX_PRESETS[p].grid}, guard: {...GBX_PRESETS[p].guard, away: []}});
// Which preset is this? 'custom' when something was changed by hand. A list of sites to stay away from is no part of a preset, but No limits has none.
const gbxPresetOf = (grid, guard) => Object.keys(GBX_PRESETS).find(p => Object.keys(GBX_ACTS).every(a => GBX_PRESETS[p].grid[a] === grid[a])
  && Object.keys(GBX_GUARDS).every(k => k === 'away' ? p !== 'bypass' || !(guard.away || []).length : GBX_PRESETS[p].guard[k] === guard[k])) || 'custom';
// Settings of an earlier version, or a damaged copy: what is missing or impossible is taken from the preset nearest to it.
const gbxLimitsFrom = set => {
  const old = set.grid || {}, base = gbxPreset(GBX_PRESETS[set.perm] ? set.perm : 'careful'), grid = {}, guard = {};
  if (!set.guard) {  // version 4: seven acts, "send" stood for sending, buying and deleting
    if (GBX_PRESETS[set.perm]) return {...base, guard: {...base.guard, ...(set.cookies && set.cookies !== 'ask' ? {cookies: set.cookies} : {})}, perm: gbxPresetOf(base.grid, {...base.guard, ...(set.cookies && set.cookies !== 'ask' ? {cookies: set.cookies} : {})})};
    for (const a of ['buy', 'remove', 'account']) if (old.submit && !old[a]) old[a] = old.submit; }
  for (const a in GBX_ACTS) grid[a] = ['allow', 'ask', 'deny'].includes(old[a]) ? old[a] : base.grid[a];
  for (const k in GBX_GUARDS) { const g = GBX_GUARDS[k], v = (set.guard || {})[k]; guard[k] = g.pick ? (g.pick[v] ? v : base.guard[k]) : g.number ? (v >= 0 && isFinite(v) ? +v : 0) : g.list ? (Array.isArray(v) ? v.map(String) : []) : typeof v === 'boolean' ? v : base.guard[k]; }
  return {grid, guard, perm: gbxPresetOf(grid, guard)};
};
Object.assign(globalThis, {GBX_ACTS, GBX_GUARDS, GBX_PRESETS, gbxPreset, gbxPresetOf, gbxLimitsFrom});
