// The planner: how a goal gets done. After every action the situation is written down as yes/no facts, and a Tsetlin
// Machine picks the next action from them, until it says "done". There is no fixed list of steps to run through: if
// the agent already stands on the channel it skips the search, if a cookie question appears it answers it, and if an
// action failed the facts say so and another way is chosen. The clause that decided is shown with each action.
//   gbxPlanFacts(goal, seen, mem)  the facts        gbxPlanNext(facts, spent)  the model's choice
//   gbxForesee(goal)               the plan shown beforehand: the same model, run on what should happen
// Plain data in and out, so the panel, the trainer (train/gen_plan.cjs) and the benchmark share this file.
(() => {
  const ACTIONS = ['open_site', 'search_site', 'search_web', 'open_channel', 'open_videos', 'open_item', 'read_out', 'cookies', 'ask_person', 'done', 'give_up',
    'use_it', 'close_popup', 'open_menu', 'scroll_on', 'reload', 'wait', 'open_result', 'other_source'];
  const GOALS = ['latest', 'play', 'channel', 'find', 'answer', 'use', 'lookup'];  // use: get hold of a control that is not in sight
  globalThis.GBX_PLAN_ACTIONS = ACTIONS;
  globalThis.GBX_PLAN_GOALS = GOALS;
  // seen: what is true of the page now.  mem: {did: {action: times}, fail: {action: times}} since the goal was taken on.
  globalThis.gbxPlanFacts = (g, seen, mem) => {
    const f = ['goal:' + g.goal];
    for (const k of ['here', 'results', 'webresults', 'channel', 'videos', 'sees_item', 'sees_channel', 'sees_box', 'cookie_wall', 'human_wall', 'sees_target', 'popup', 'menu', 'more_below', 'sees_result', 'article']) if (seen[k]) f.push(k);
    if (mem.did.scroll_on > 3) f.push('scrolled_far');
    if (mem.did.wait > 3) f.push('waited_long');
    for (const a of ACTIONS) { if (mem.did[a]) f.push('did:' + a); if (mem.fail[a]) f.push('fail:' + a); if (mem.fail[a] > 1) f.push('fail2:' + a); }
    return f;
  };
  // The teacher: what a careful person would do. Only used to label training situations and never by the extension.
  globalThis.gbxPlanTeacher = facts => {
    const h = x => facts.includes(x), g = facts[0].slice(5), out = a => h('fail2:' + a);
    // a search engine that wants proof of a human is left for another source; the check itself is never attempted
    if (h('human_wall')) return ['answer', 'lookup'].includes(g) && !h('did:other_source') && !out('other_source') ? 'other_source' : 'ask_person';
    if (h('cookie_wall')) return out('cookies') ? 'ask_person' : 'cookies';
    if (g === 'use') return h('did:use_it') ? 'done' : h('sees_target') && !out('use_it') ? 'use_it' : h('popup') && !out('close_popup') ? 'close_popup' : h('menu') && !h('did:open_menu') && !out('open_menu') ? 'open_menu'
      : h('more_below') && !h('scrolled_far') && !out('scroll_on') ? 'scroll_on' : !h('did:reload') && !out('reload') ? 'reload' : 'give_up';
    const wait = other => h('waited_long') ? other : 'wait';   // a page that is still loading shows nothing yet
    const web = () => h('did:search_web') || out('search_web') ? 'give_up' : 'search_web';
    const search = () => !h('here') ? (out('open_site') ? web() : 'open_site') : out('search_site') || !h('sees_box') && h('fail:search_site') ? web() : 'search_site';
    if (g === 'lookup') return h('did:open_result') ? 'done' : h('webresults') ? (h('sees_result') ? (out('open_result') ? 'give_up' : 'open_result') : wait(h('did:other_source') || out('other_source') ? 'give_up' : 'other_source')) : out('search_web') ? (h('did:other_source') || out('other_source') ? 'give_up' : 'other_source') : 'search_web';
    if (g === 'answer') return h('did:read_out') ? 'done' : h('webresults') || h('article') ? (out('read_out') ? (h('did:other_source') || out('other_source') ? 'give_up' : 'other_source') : 'read_out') : out('search_web') ? (h('did:other_source') || out('other_source') ? 'give_up' : 'other_source') : 'search_web';
    if (g === 'find') return h('did:search_site') || h('did:search_web') ? 'done' : search();
    if (g === 'channel') return h('channel') || h('videos') ? 'done' : h('results') ? (h('sees_channel') && !out('open_channel') ? 'open_channel' : wait('give_up')) : search();
    if (h('did:open_item')) return 'done';
    const item = () => h('sees_item') ? (out('open_item') ? 'give_up' : 'open_item') : wait('give_up');
    if (g === 'play') return h('results') ? item() : search();
    if (h('videos')) return item();
    if (h('channel')) return out('open_videos') ? item() : 'open_videos';
    if (h('results')) return h('sees_channel') && !out('open_channel') ? 'open_channel' : !h('sees_item') ? wait('give_up') : item();
    return search();
  };
  // Is the goal really reached? Checked apart from the model: it may only say "done" when this agrees.
  globalThis.gbxPlanReached = (g, seen, mem) => g.goal === 'answer' ? !!mem.did.read_out : g.goal === 'find' ? !!(mem.did.search_site || mem.did.search_web) : g.goal === 'channel' ? !!(seen.channel || seen.videos) : g.goal === 'use' ? !!mem.did.use_it : g.goal === 'lookup' ? !!mem.did.open_result : !!mem.did.open_item;
  // The model's choice, best first; an action that has failed twice is not offered again.
  globalThis.gbxPlanNext = (facts, mem, reached = true) => {
    const nn = globalThis.GBX_BRAIN === 'nn', sc = nn ? gbxNNScores(GBX_PLAN.nn, facts) : gbxScores(GBX_PLAN.tm, facts);
    const best = sc.map((v, i) => [v, i]).filter(([, i]) => !((mem.fail[ACTIONS[i]] || 0) > 1) && (reached || ACTIONS[i] !== 'done')).sort((a, b) => b[0] - a[0])[0];
    return {action: ACTIONS[best[1]], rule: nn ? '' : gbxExplain(GBX_PLAN.tm, facts, best[1]), score: best[0]};
  };
  // What should be true after an action that works.
  globalThis.gbxPlanEffect = (g, a, s) => {
    const n = {...s, cookie_wall: false, human_wall: false};
    if (a === 'open_site') Object.assign(n, {here: true, sees_box: true, results: false, webresults: false, channel: false, videos: false, sees_channel: false, sees_item: false});
    if (a === 'search_site') Object.assign(n, {results: true, sees_item: true, sees_channel: ['latest', 'channel', 'play'].includes(g.goal), channel: false, videos: false});
    if (a === 'search_web') Object.assign(n, {here: false, webresults: true, results: false, channel: false, videos: false, sees_box: false, sees_item: false, sees_channel: false, sees_result: true, article: false});
    if (a === 'other_source') Object.assign(n, {webresults: g.goal !== 'answer', article: g.goal === 'answer', sees_result: true, here: false});
    if (a === 'open_result') Object.assign(n, {webresults: false, sees_result: false});
    if (a === 'open_channel') Object.assign(n, {channel: true, results: false, sees_item: true});
    if (a === 'open_videos') Object.assign(n, {videos: true, channel: false, sees_item: true});
    if (a === 'open_item') Object.assign(n, {results: false, videos: false, channel: false});
    return n;
  };
  const bare = h => String(h || '').replace(/^www\./, ''), q = s => '\u201c' + s + '\u201d';
  // The goal inside a step of a task, or null when the step is a plain action.
  globalThis.gbxGoalOf = s => s.type === 'goal' ? {goal: s.goal, q: s.q, host: s.host} : s.type === 'sitesearch' ? {goal: 'find', q: s.q, host: s.site} : s.type === 'search' && s.here ? {goal: 'find', q: s.q, host: s.here} : null;
  globalThis.gbxPlanSay = (g, a) => ({open_site: 'Open ' + bare(g.host), search_site: 'Search ' + bare(g.host) + ' for ' + q(g.q), search_web: 'Search the web for ' + q(g.goal === 'answer' ? g.q : g.q + (g.host ? ' ' + bare(g.host) : '')),
    open_channel: 'Open the channel', open_videos: 'Go to its videos, newest first', open_item: g.goal === 'latest' ? 'Play the newest video' : 'Play the first video', read_out: 'Read out the answer',
    cookies: 'Answer the cookie question', use_it: 'Found it: use it', close_popup: 'Close what is in the way', open_menu: 'Look in the menu', scroll_on: 'Look further down', reload: 'Load the page again', wait: 'Wait for the page', open_result: 'Open the best result', other_source: g.goal === 'answer' ? 'Look it up on Wikipedia instead' : 'Use another search engine', ask_person: 'Ask you to help', done: 'Done', give_up: 'Stop: no way left to try'})[a];
  globalThis.gbxForesee = g => {
    let s = {}; const mem = {did: {}, fail: {}}, out = [];
    for (let i = 0; i < 8; i++) { const n = gbxPlanNext(gbxPlanFacts(g, s, mem), mem); if (n.action === 'done' || n.action === 'give_up') break;
      out.push({action: n.action, text: gbxPlanSay(g, n.action), rule: n.rule}); mem.did[n.action] = (mem.did[n.action] || 0) + 1; s = gbxPlanEffect(g, n.action, s); }
    return out;
  };
})();
