// The long planner: work that goes on for hundreds or thousands of actions. Like planner.js it is a Tsetlin Machine that
// picks one action at a time from yes/no facts, but its facts speak of a pile of work: is something left on it, is this
// one noted, is there another page. The pile, the notes and the place in it are plain data that is saved as it goes, so
// the chain can be put down and taken up again, and one broken page is skipped without losing count.
//   goals: each      open every item of a list, on every page of it, and note something about it
//          collect   note the rows of a list itself, page after page
//          compare   look for the same thing on several sites
//          research  read several sources about something
//          cheapest  find the lowest price and open it
(() => {
  const ACTIONS = ['gather', 'next_item', 'take_note', 'skip', 'next_page', 'back_to_list', 'report', 'open_best', 'done', 'give_up', 'cookies', 'ask_person', 'wait'];
  const GOALS = ['each', 'collect', 'compare', 'research', 'cheapest'];
  globalThis.GBX_LONG_ACTIONS = ACTIONS; globalThis.GBX_LONG_GOALS = GOALS;
  const FACTS = ['on_item', 'noted', 'loading', 'left', 'gathered', 'on_list', 'has_next', 'enough', 'has_notes', 'reported', 'opened_best', 'cookie_wall', 'human_wall'];
  globalThis.gbxLongFacts = (g, seen, fail) => ['goal:' + g.goal, ...FACTS.filter(k => seen[k]), ...ACTIONS.flatMap(a => fail[a] > 1 ? ['fail:' + a, 'fail2:' + a] : fail[a] ? ['fail:' + a] : []), ...(fail.wait_long ? ['waited_long'] : [])];
  // The teacher, for labelling training situations only.
  globalThis.gbxLongTeacher = f => {
    const h = x => f.includes(x), g = f[0].slice(5), out = a => h('fail2:' + a), list = g === 'each' || g === 'collect';
    if (h('reported') || h('opened_best')) return 'done';
    if (h('human_wall')) return h('on_item') && !h('noted') && !out('skip') ? 'skip' : 'ask_person';
    if (h('cookie_wall')) return out('cookies') ? 'ask_person' : 'cookies';
    const finish = () => !h('has_notes') ? 'give_up' : g === 'cheapest' ? (out('open_best') ? 'report' : 'open_best') : 'report';
    if (h('on_item') && !h('noted')) return h('loading') && !h('waited_long') ? 'wait' : out('take_note') ? 'skip' : 'take_note';
    if (h('enough')) return finish();
    if (h('left')) return out('next_item') ? 'skip' : 'next_item';
    if (!h('gathered') && (g === 'each' || g === 'research')) return out('gather') ? finish() : g === 'each' && !h('on_list') ? 'back_to_list' : h('loading') && !h('waited_long') ? 'wait' : 'gather';
    if (list && h('has_next')) return out('next_page') ? finish() : 'next_page';
    return finish();
  };
  globalThis.gbxLongNext = (facts, fail) => {
    const nn = globalThis.GBX_BRAIN === 'nn', m = nn ? GBX_LONG.nn : GBX_LONG.tm, sc = nn ? gbxNNScores(m, facts) : gbxScores(m, facts);
    const best = sc.map((v, i) => [v, i]).filter(([, i]) => !(fail[ACTIONS[i]] > 1)).sort((a, b) => b[0] - a[0])[0];
    return {action: ACTIONS[best[1]], at: best[1], facts};
  };
  globalThis.gbxLongWhy = n => globalThis.GBX_BRAIN === 'nn' ? '' : gbxExplain(GBX_LONG.tm, n.facts, n.at);
  // Does the action make sense at all here? A choice that cannot be carried out is refused before it is tried.
  globalThis.gbxLongAllowed = (a, s) => ({next_item: s.left, take_note: s.on_item && !s.noted, skip: s.left || s.on_item, next_page: s.has_next, report: s.has_notes, open_best: s.has_notes, done: s.reported || s.opened_best})[a] !== false && !(a === 'done' && !(s.reported || s.opened_best)) &&
    !(a === 'report' && !s.has_notes) && !(a === 'next_item' && !s.left) && !(a === 'next_page' && !s.has_next);

  // ---- which requests are long ones
  const NUM = {two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, to: 2, tre: 3, fire: 4, fem: 5, hundred: 100, thousand: 1000};
  const num = s => s ? NUM[String(s).toLowerCase()] || parseInt(String(s).replace(/[ .,]/g, ''), 10) || 0 : 0;
  const THING = '(products?|items?|articles?|results?|videos?|links?|posts?|stories|story|pages?|books?|ads?|jobs?|rows?|produkter|produkt|artikler|artikkel|treff|annonser|annonse)';
  const kind = s => /^(?:video)/i.test(s) ? 'video' : /^(?:link|page)/i.test(s) ? 'link' : 'result';
  const noThe = s => String(s).trim().replace(/^(?:the|a|an|den|det|en|et)\s+/i, '');
  const hostOfName = s => { const w = globalThis.gbxSite && gbxSite(s); if (w) return w.host; const d = /^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})$/i.exec(s.trim()); return d ? d[1].toLowerCase() : ''; };
  const make = (goal, o, text) => ({type: 'long', goal, max: 0, read: '', ...o, text});
  globalThis.gbxLongGoal = s => {
    let r;
    if ((r = /^(?:compare|sammenlign)(?: the)?(?: (?:prices?|prisen|priser|cost)(?: (?:of|for|on|p\u00e5|av))?)? (.+?) (?:on|at|between|across|from|p\u00e5|hos|mellom) (.+)$/i.exec(s))) {
      const hosts = r[2].split(/\s*(?:,|\band\b|\bog\b|&|\bwith\b)\s*/i).filter(Boolean).map(hostOfName);
      if (hosts.length > 1 && hosts.every(Boolean)) return [make('compare', {q: noThe(r[1]), hosts}, 'Compare \u201c' + noThe(r[1]) + '\u201d on ' + hosts.map(h => h.replace(/^www\./, '')).join(', '))]; }
    if ((r = /^(?:find|get|show|open|buy|finn|vis)(?: me| meg)? (?:the |den |det )?(?:cheapest|lowest price (?:for|on|of)|best price (?:for|on|of)|billigste) (.+?)(?: (?:on|at|from|p\u00e5|hos) (\S+))?$/i.exec(s))) {
      const hosts = r[2] ? [hostOfName(r[2])] : ['www.prisjakt.no', 'www.elkjop.no', 'www.power.no']; if (hosts[0]) return [make('cheapest', {q: noThe(r[1]), hosts}, 'Find the cheapest \u201c' + noThe(r[1]) + '\u201d on ' + hosts.map(h => h.replace(/^www\./, '')).join(', '))]; }
    if ((r = /^(?:research|do research on|investigate|read up on|write a report (?:on|about)|make a report (?:on|about)|gather information (?:on|about)|unders\u00f8k) (.+?)(?:,? (?:from|using|with|across|in|fra|med) (\w+) (?:different )?(?:sources?|sites?|pages?|articles?|kilder|sider))?$/i.exec(s)))
      return [make('research', {q: noThe(r[1]), max: num(r[2]) || 3}, 'Read ' + (num(r[2]) || 3) + ' sources about \u201c' + noThe(r[1]) + '\u201d')];
    // "for each product on all pages, open it", "open every product on every page", "go through the first 200 products"
    if ((r = new RegExp('^(?:for |go through |open |visit |check |click (?:on )?|read |g\u00e5 gjennom |\u00e5pne )(?:(?:every|each|all(?: of)?(?: the)?|hver|alle)|(?:the )?first ([\\d ., ]+|\\w+)|up to ([\\d., ]+|\\w+)) (?:single )?' + THING + '(?: (?:on|in|from|p\u00e5|i) (?:every|each|all(?: the)?|this|the|alle|hver)(?: (?:page|pages|site|list|side|sider|listen))?)?(?:,? (?:and )?open (?:it|them|each))?$', 'i').exec(s))) {
      const max = num(r[1] || r[2]); return [make('each', {what: kind(r[3]), max}, 'Go through ' + (max ? 'the first ' + max : 'every') + ' ' + r[3].replace(/s$/i, max ? 's' : '') + ', page after page')]; }
    if ((r = new RegExp('^(?:collect|list|gather|extract|scrape|save|get|hent|samle)(?: all| every)?(?: the| of the)* (?:names?|titles?|prices?|names and prices|titles and prices|' + THING.slice(1, -1) + ')(?: (?:and|with) (?:their |the )?(?:names?|titles?|prices?))*(?: of (?:all|every) ' + THING + ')? (?:from|on|across|over|p\u00e5|fra) (?:all|every|alle|hver)(?: the)? (?:pages?|sider?|side)$', 'i').exec(s)))
      return [make('collect', {what: 'result'}, 'Collect the list, page after page')];
    if ((r = /^(?:repeat|do)(?: this| that| it| the above| all of (?:this|that))? ([\d ., ]+|\w+) (?:more )?times$/i.exec(s)) && num(r[1])) return [{type: 'repeat', times: Math.min(20000, num(r[1])), text: 'Repeat everything above, ' + num(r[1]) + ' times in all'}];
    return null;
  };
  // The plan shown beforehand.
  globalThis.gbxLongForesee = g => ({each: ['Gather the list on this page', 'Open each one and note ' + (g.read || 'its title and price'), 'Go on to the next page, until there is none', 'Report everything'], collect: ['Note every row on this page', 'Go on to the next page, until there is none', 'Report everything'],
    compare: (g.hosts || []).map(h => 'Search ' + h.replace(/^www\./, '') + ' and note the prices').concat(['Report the comparison']), research: ['Search for sources', 'Read each one and note the main points', 'Report with the sources'], cheapest: ['Search and note the prices', 'Open the cheapest']}[g.goal] || []).map(text => ({text}));
})();
