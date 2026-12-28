// The table of limits on its own: node tests/limits_test.cjs. tests/run_limits.py proves the same in a browser.
require(require('path').join(__dirname, '../extension/limits.js'));
let bad = 0, n = 0; const is = (what, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, '\n   got ', JSON.stringify(got), '\n   want', JSON.stringify(want)); } };
const free = gbxPreset('bypass'), careful = gbxPreset('careful'), go = (l, a, o) => gbxMay(l, a, o).go;
for (const a of [...Object.keys(GBX_ACTS), 'numbers']) { is('No limits, ' + a, go(free, a, {sent: 9999, amount: {n: 1e9, cur: 'EUR'}}), 'allow'); is('Ask me first, ' + a, go(gbxPreset('ask'), a), 'ask'); }
is('No limits, a payment nobody can read', go(free, 'buy', {}), 'allow');
is('No limits leaves no guard on', [free.guard.unknown, free.guard.numbers, free.guard.passwords, free.guard.wall, free.guard.codes, free.guard.cookies, free.guard.spend, free.guard.sends, free.guard.actions, free.guard.gentle, free.guard.rules, free.guard.away], ['decide', 'use', 'any', 'go', 'mail', 'pass', 0, 0, 0, false, false, []]);
is('every guard has a value in every preset', Object.values(GBX_PRESETS).every(p => Object.keys(GBX_GUARDS).every(k => k === 'away' || k in p.guard)), true); is('settings saved before the guards for walls, codes and rules', (l => [l.perm, l.guard.wall, l.guard.codes, l.guard.rules])(gbxLimitsFrom({perm: 'bypass', grid: {...free.grid}, guard: {unknown: 'decide', numbers: 'use', passwords: 'any', cookies: 'pass', gentle: false, away: []}})), ['bypass', 'go', 'mail', false]);
is('Careful asks before', Object.keys(GBX_ACTS).filter(a => go(careful, a) === 'ask'), ['submit', 'buy', 'remove', 'account']);
const own = g => ({grid: {...free.grid}, guard: {...free.guard, ...g}});
is('spend: under', go(own({spend: 500}), 'buy', {amount: {n: 499, cur: 'NOK'}}), 'allow'); is('spend: over', go(own({spend: 500}), 'buy', {amount: {n: 501, cur: 'NOK'}}), 'ask'); is('spend: unreadable', go(own({spend: 500}), 'buy'), 'ask');
is('spend: other money', go(own({spend: 500, cur: 'NOK'}), 'buy', {amount: {n: 300, cur: 'USD'}}), 'ask'); is('spend: same money', go(own({spend: 500, cur: 'NOK'}), 'buy', {amount: {n: 300, cur: 'NOK'}}), 'allow'); is('spend: a message is no payment', go(own({spend: 5}), 'submit'), 'allow');
is('sends: below', go(own({sends: 3}), 'submit', {sent: 2}), 'allow'); is('sends: reached', go(own({sends: 3}), 'submit', {sent: 3}), 'ask'); is('sends: reading goes on', go(own({sends: 3}), 'navigate', {sent: 3}), 'allow');
is('deny stays deny', go({grid: {...free.grid, buy: 'deny'}, guard: free.guard}, 'buy'), 'deny'); is('numbers never', go(own({numbers: 'never'}), 'numbers'), 'deny');
for (const p in GBX_PRESETS) is('preset ' + p + ' is itself', gbxPresetOf(gbxPreset(p).grid, gbxPreset(p).guard), p);
is('one switch moved', gbxPresetOf({...careful.grid, close: 'ask'}, careful.guard), 'custom'); is('a site to stay away from is no longer No limits', gbxPresetOf(free.grid, {...free.guard, away: ['x.com']}), 'custom'); is('but Careful may have one', gbxPresetOf(careful.grid, {...careful.guard, away: ['x.com']}), 'careful');
is('version 4, careful', gbxLimitsFrom({perm: 'careful', grid: {navigate: 'allow', close: 'ask', submit: 'ask'}, cookies: 'ask'}).perm, 'careful'); is('version 4, bypass', gbxLimitsFrom({perm: 'bypass', grid: {submit: 'allow'}}).perm, 'bypass');
is('version 4, custom', (l => [l.grid.submit, l.grid.buy, l.grid.remove, l.grid.account, l.grid.navigate, l.guard.cookies])(gbxLimitsFrom({perm: 'custom', grid: {submit: 'deny', navigate: 'ask'}, cookies: 'reject'})), ['deny', 'deny', 'deny', 'deny', 'ask', 'reject']);
is('damaged', (l => [l.guard.spend, l.guard.unknown, l.guard.away, l.grid.buy])(gbxLimitsFrom({perm: 'x', grid: {buy: 'yes'}, guard: {spend: 'NaN', unknown: 'toString', away: 'a.com'}})), [0, 'ask', [], 'ask']); is('nothing at all', gbxLimitsFrom({}).perm, 'careful');
is('read twice', gbxLimitsFrom(gbxLimitsFrom({perm: 'bypass', grid: {}})).perm, 'bypass');
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' passed'); process.exit(bad ? 1 : 0);
