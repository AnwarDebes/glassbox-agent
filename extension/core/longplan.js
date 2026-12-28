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
  // a website by its name: a known one, an address, or "site:<name>", which is looked up in the table of websites when the work begins (placesFor in long.js)
  const hostOfName = s => { s = s.trim(); const w = globalThis.gbxSite && gbxSite(s); if (w) return w.host; const d = /^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})$/i.exec(s); return d ? d[1].toLowerCase() : /^[\p{L}\p{N}&'.-]+(?: [\p{L}\p{N}&'.-]+){0,2}$/u.test(s) && !/^(?:sale|offer|stock|(?:the |this |my )?(?:page|list|site|website|table|cart|top|left|right|menu|web|internet|market)|here|there|it|them|home|work|time|line)$/i.test(s) ? 'site:' + s : ''; };
  const bareHosts = l => l.map(h => h.replace(/^(?:www\.|site:)/, '')).join(', ');
  const make = (goal, o, text) => ({type: 'long', goal, max: 0, read: '', ...o, text});
  globalThis.gbxLongGoal = s => {
    let r;
    if ((r = /^(?:compare|sammenlign)(?: the)?(?: (?:prices?|prisen|priser|cost)(?: (?:of|for|on|p\u00e5|av))?)? (.+?) (?:on|at|between|across|from|p\u00e5|hos|mellom) (.+)$/i.exec(s))) {
      const hosts = r[2].split(/\s*(?:,|\band\b|\bog\b|&|\bwith\b)\s*/i).filter(Boolean).map(hostOfName);
      if (hosts.length > 1 && hosts.every(Boolean)) return [make('compare', {q: noThe(r[1]), hosts}, 'Compare \u201c' + noThe(r[1]) + '\u201d on ' + bareHosts(hosts))]; }
    if ((r = /^(?:find|get|show|open|finn|vis)(?: me| meg)? (?:the |den |det )?(?:cheapest|lowest price (?:for|on|of)|best price (?:for|on|of)|billigste) (.+?)(?: (?:on|at|from|p\u00e5|hos) (\S+))?$/i.exec(s))) {
      const q = noThe(r[1]), hosts = r[2] ? [hostOfName(r[2])] : []; // no shop is named: the page in front, the shop the person chose, or what a web search names. A wish with more to it than a name is a mission.
      if (r[2] ? hosts[0] : q.split(/\s+/).length < 6 && !/(?<!\p{L})(?:on|in|at|from|to|that|which|who|with|without|under|over|near|for|and|or|this|these|my|p\u00e5|i|fra|til|som|med|under|for|og|eller)(?!\p{L})/iu.test(q)) return [make('cheapest', {q, hosts}, 'Find the cheapest \u201c' + q + '\u201d' + (hosts.length ? ' on ' + bareHosts(hosts) : ''))]; }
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
  // ---- "For each lamp, open it and read the price", "Open every job, note the salary and press Save": any kind of thing, what is to be read about
  // each of them, and what is to be done with each. The mission takes the sentence in this way when the page has such a list (long.js does the work).
  const DOING = 'open|visit|view|click|press|tap|hit|select|read|note|get|list|write|record|collect|copy|extract|find|tell|say|give|show|report|check|see|look|grab|fetch|save|download|add|put|like|follow|share|star|bookmark|archive|delete|remove|mark|send|reply|answer|forward|print|buy|order|apply|subscribe|unsubscribe|rate|vote|comment|close|go|come|fill|type|write|choose|pick|set|tick|check|untick|change|move|accept|decline|approve|reject|confirm|join|leave|export|enter|post|rename|assign|tag|label|pin|mute|unfollow|unlike|request|book|reserve|cancel|scroll|play|watch|summari[sz]e';
  const LEAD = /^\W*(?:(?:please|now|then|can you|could you)\s+)*(?:(?:for|with|on)\s+(each|every|all)|(?:open|visit|go\s+(?:through|over|into|to)|click(?:\s+on)?|check|look\s+(?:at|through|into)|view|walk\s+through)\s+(each|every|all)|(?:for|open|visit|go\s+(?:through|over)|check|click(?:\s+on)?)\s+the\s+first\s+(\d+|two|three|four|five|six|seven|eight|nine|ten))\s+(?:(?:one\s+)?of\s+)?(?:(?:the|these|those|my|our)\s+)?(?:single\s+)?/iu;
  const THINGS = /^((?:[\p{L}\p{M}][\p{L}\p{M}\p{N}'\u2019-]*)(?:\s+(?!(?:on|in|from|with|without|and|of|that|which|who|under|over|above|below|by|to|at|for|open|read|click|press|note)(?!\p{L}))[\p{L}\p{M}][\p{L}\p{M}\p{N}'\u2019-]*){0,3}?)(?:\s+(?:on|in|from)\s+(?:this|the|all(?: the)?|every|each)(?:\s+(?:search\s+)?(?:pages?|lists?|site|website|table|results?|catalogue?|section))?)?(\s*[,:]\s*(?:and\s+)?(?:then\s+)?|\s+and\s+(?:then\s+)?|\s*\.\s+(?=(?:if|unless|then)\s)|\s+(?=(?:DOING)(?!\p{L})))([\s\S]+)$/.source.replace('DOING', DOING);
  const CUTS = new RegExp('(?:\\s*[,;]\\s*(?:and\\s+)?(?:then\\s+)?|\\s+and\\s+(?:then\\s+)?|\\s+then\\s+|\\.\\s+(?:then\\s+)?)(?=(?:' + DOING + ')(?!\\p{L}))', 'iu'), ITSELF = '(?:it|them|this|each(?: one)?|its page|the (?:page|link|details?|detail page|thing|item))';
  globalThis.gbxEachDo = text => {
    const s = String(text || '').trim().replace(/[.!\s]+$/, ''); if (s.length > 600 || /\?$/.test(s)) return null; const m = LEAD.exec(s); if (!m) return null; const forEach = /^\W*(?:(?:please|now|then|can you|could you)\s+)*(?:for|with|on)\s/i.test(s), r = new RegExp(THINGS, 'iu').exec(s.slice(m[0].length)); if (!r) return null;
    const thing = r[1].trim(); let rest = r[3].trim(), when = '';
    // "For each invoice, if it is overdue, send a reminder, otherwise archive it": what depends on something stays in one piece (core/truth.js)
    if (globalThis.gbxIf) { const k = rest.search(/(?:^|[.;:,]\s+|\s+and\s+|\s+then\s+)(?:if|unless)\s/iu); if (k >= 0 && !/(?<!\p{L})(?:see|check|tell me|find out|note|know|say|ask|read)\s*$/iu.test(rest.slice(0, k))) { const w = rest.slice(k).replace(/^[.;:,\s]+/, '').replace(/^(?:and|then)\s+/i, ''); if (gbxIf(w)) { when = w; rest = rest.slice(0, k).trim(); } } }
    const still = !!when && !rest; if (/^\W*(?:check|click)/i.test(s) && /^(?:check ?)?(?:box|boxes|options?|stars?|buttons?|tabs?|fields?|answers?|images?|pictures?|squares?|tiles?|cells?)$/i.test(thing)) return null; if (/^(?:time|times|day|week|month|year|hour|minute|morning|evening|one|person who|it|them|that|this|other)$/i.test(thing) || /(?<!\p{L})(?:the|an?) (?:ones?|others?)(?!\p{L})|(?<!\p{L})(?:those|(?<!(?:me|out|see|say|tell|know|report|and)\s)which|whose|except|unless)(?!\p{L})/iu.test(rest)) return null;
    let open = !forEach, top = null, before = 0; const reads = [], acts = [];
    for (const p of rest.split(CUTS).map(x => x.trim()).filter(Boolean)) {
      if (new RegExp('^(?:open|visit|view|click(?: on)?|press|tap|select|go (?:to|into)|enter|look at|check)\\s+' + ITSELF + '$', 'i').test(p)) { open = true; continue; } if (/^(?:go|come)\s+back|^close\s+(?:it|them|the)|^(?:continue|go on)(?:\s|$)/i.test(p)) continue;
      const k = /^(?:read|note(?:\s+down)?|get|list|write\s+down|record|collect|copy|extract|find(?:\s+out)?|tell(?:\s+me)?|say|give\s+me|show\s+me|report|check|see|look\s+up|grab|fetch|take\s+down)\s+(.+)$/iu.exec(p), o = k && k[1].replace(/\s+(?:of|for|from|on|in|about)\s+(?:each(?: one)?|it|them|every one|there|that page|the page)$/i, '').replace(/\s+(?:down|there)$/i, '').trim();
      if (k && !/^(?:the |its |their |an? )?(?:pdf|file|files|image|photo|picture|invoice|receipt|box|boxes|checkbox|button)$/i.test(o)) { if (/^(?:it|them|everything|the (?:whole )?(?:text|page|content|story|article)|what it says)$/i.test(o)) { reads.push('text'); continue; }
        const TOP = /^(?:which|what|who)\s+(?:(?:one|of them)\s+)?(?:is|has|have|was|are|costs?)\s+(?:the\s+)?(cheapest|least expensive|most expensive|dearest|lowest|highest|best|worst|longest|shortest|newest|oldest|biggest|largest|smallest)(?:\s+(\p{L}[\p{L}\s]*))?$/iu, cutAt = o.search(/(?:\s*,\s*(?:and\s+)?|\s+and\s+)(?=(?:which|what|who)\s+(?:(?:one|of them)\s+)?(?:is|has|was|costs?)\s)/i), last = cutAt > 0 ? o.slice(cutAt).replace(/^\s*,?\s*(?:and\s+)?/i, '') : o, b = TOP.exec(last), o_ = b && cutAt > 0 ? o.slice(0, cutAt) : b ? '' : o; if (b) { top = {dir: /^(?:cheap|least|low|worst|short|oldest|small)/i.test(b[1]) ? -1 : 1, by: b[2] || (/cheap|expens|dear/i.test(b[1]) ? 'price' : /best|worst/i.test(b[1]) ? 'rating' : /new|old/i.test(b[1]) ? 'date' : reads[0] || 'price'), say: b[1].toLowerCase()}; }
        const ASKS = /^(?:how|who|what|when|where|which|whether|if|why)\s/i; for (const x of !o_ ? [] : ASKS.test(o_) ? [o_] : o_.split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*/i)) { const f = ASKS.test(x) ? x.trim() : x.replace(/^(?:(?:the|its|their|his|her|a|an|any|both|all)\s+)+/i, '').trim(); if (!f || (!ASKS.test(f) && f.split(/\s+/).length > 5)) return null; reads.push(f); } if (top && !reads.includes(top.by)) { /* "which one is the oldest" after "the due date": it is that date */ const k = reads.find(f => top.by === 'date' ? /(?<!\p{L})(?:date|day|deadline|due|published|updated|created)(?!\p{L})/iu.test(f) : top.by === 'price' ? /(?<!\p{L})(?:price|cost|costs|fee|rent|amount|total)(?!\p{L})/iu.test(f) : top.by === 'rating' ? /(?<!\p{L})(?:rating|score|stars?|reviews?)(?!\p{L})/iu.test(f) : false); if (k) top.by = k; else reads.push(top.by); } continue; }
      acts.push(p); if (!reads.length) before = acts.length; }
    if (when) acts.push(when); if (!open && !reads.length && !when) return null; if (!reads.length && !acts.length) return null; if (acts.length > 4) return null;
    const max = num(m[3]), say = [reads.length ? 'note the ' + reads.join(', ') : '', ...acts].filter(Boolean).join(', then ');
    return {goal: 'each', max, what: kind(thing), thing: thing.toLowerCase(), read: reads.find(x => !/^(?:title|name|price)$/i.test(x)) || reads[0] || '', reads, acts, before: reads.length ? before : 0, open, still, top, plan: 'Go through ' + (max ? 'the first ' + max : 'every') + ' ' + thing + ': ' + say}; };

  // The plan shown beforehand.
  globalThis.gbxLongForesee = g => ({each: ['Gather the list on this page', 'Open each one and note ' + (g.read || 'its title and price'), 'Go on to the next page, until there is none', 'Report everything'], collect: ['Note every row on this page', 'Go on to the next page, until there is none', 'Report everything'],
    compare: (g.hosts || []).map(h => 'Search ' + h.replace(/^(?:www\.|site:)/, '') + ' and note the prices').concat(['Report the comparison']), research: ['Search for sources', 'Read each one and note the main points', 'Report with the sources'], cheapest: ['Search and note the prices', 'Open the cheapest']}[g.goal] || []).map(text => ({text}));
})();
