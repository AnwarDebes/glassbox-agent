// Long work: carries out what the long planner (core/longplan.js) chooses, for as many actions as it takes.
// Everything it needs to go on is in s.st, plain data that is saved every few seconds: the pile of addresses still to
// visit, the notes made, the page of the list. Closing the panel or the browser puts the work down; "Continue" takes it up.
const LOCAL = h => /^(localhost|127\.|\[::1\])|\.(test|localhost)$/.test(h) || h === '';
let lastLoad = 0;
async function politely(t, url) {  // thousands of pages are not asked for as fast as possible on somebody else's site, unless the person has switched that off
  if (LOCAL(hostOf(url)) || !lim(t).guard.gentle) return;
  const wait = lastLoad + 1500 - Date.now(); if (wait > 0) await sleep(wait); lastLoad = Date.now();
}
async function goTo(t, url) {
  await within(t); keepOut(t, url); await politely(t, url);
  const was = (await chrome.tabs.get(t.tabId)).url;
  if (url === was) { await chrome.tabs.reload(t.tabId); await sleep(80); } else await visit(t, url);
  for (let i = 0; i < 200; i++) { const tab = await chrome.tabs.get(t.tabId); if ((tab.url !== was || url === was) && tab.status === 'complete') break; await sleep(i < 40 ? 15 : 60); }
  act(t, {what: 'open', kind: 'page', label: url.replace(/^https?:\/\//, '').slice(0, 90), rule: ''});
}
const probe = async (t, step) => { const rs = await callPage(t, step, {}, [0]).catch(e => [{ok: false, why: String(e.message || e)}]); return rs[0] || {ok: false, why: 'The page did not answer'}; };
const again = async (n, f) => { let r; for (let i = 0; i < n; i++) { r = await f(); if (r && r.ok) return r; await sleep(300 * (i + 1)); } return r; };

// Where prices are looked up: the websites that are named; else the page in front; else the shop the person chose under Controls; else the shops a web search names.
// Gives null when pursueLong can begin, or the result of the task.
async function placesFor(t, s) {
  const asMission = () => { Object.assign(s, {type: 'mission', text: s.src, st: null, rest: undefined, subs: undefined}); return E.steps.mission(t, s); };
  if (s.hosts.some(h => /^site:/.test(h))) { if (E.tables) await E.tables(); const land = E.land ? E.land() : '', l = s.hosts.map(h => { if (!/^site:/.test(h)) return h; const x = globalThis.gbxSiteOf && gbxSiteOf(h.slice(5), land); return x && (x.how === 'name' || x.score >= 5) ? x.host : ''; });
    if (!l.every(Boolean)) return s.src ? asMission() : {ok: false, why: 'I do not know the website \u201c' + s.hosts[l.indexOf('')].slice(5) + '\u201d'}; s.hosts = l; }
  if (s.hosts.length) return null;
  if (s.src && !s.looked && E.hereFirst && await E.hereFirst(t, s)) { s.looked = 1; const was = {type: s.type, text: s.text}, r = await asMission(); if (r.ok || r.stop || !r.none) return r; Object.assign(s, was, {st: null, rest: undefined, subs: undefined}); E.log(t, {t: 'note', text: 'It is not on this page, so I look in shops.'}); }
  const mine = E.mySites && E.mySites().shopping; if (mine) { s.hosts = [hostOf(/^https?:/.test(mine) ? mine : 'https://' + mine)]; return null; }
  const l = await E.webPages(t, globalThis.gbxQueryOf ? gbxQueryOf(s.src || s.q) : s.q, {shop: true}); if (!l.length) return {ok: false, why: l.why ? 'I could not search the web: ' + l.why : 'I found no shop for \u201c' + s.q + '\u201d'};
  s.pages = l; s.hosts = l.map(x => x.host); E.log(t, {t: 'note', text: 'No shop is named, so I compare what the web search found: ' + s.hosts.map(h => h.replace(/^www\./, '')).join(', ') + '.'}); return null;
}

// o: {M, H} the eyes and hands of the mission this work is done for, top: the step the panel shows
async function pursueLong(t, s, o = {}) {
  const g = {goal: s.goal, q: s.q, read: s.read}, top = o.top || s;
  if (!s.st) {
    const url = (await chrome.tabs.get(t.tabId)).url;
    s.st = {pile: s.goal === 'compare' || s.goal === 'cheapest' ? s.hosts.map((h, i) => s.pages ? {host: h, href: s.pages[i].href, page: 1} : {host: h}) : [], seen: [], notes: [], skipped: [], list: url, page: 1, next: '', gathered: false, on: s.goal === 'collect' ? {url} : null, noted: false, fail: {}, waits: 0, actions: 0};
    if ((s.goal === 'each' || s.goal === 'collect') && !readable(url)) return {ok: false, why: 'Open the page with the list first'};
  }
  const st = s.st, seenSet = new Set(st.seen); let quick = 0;
  globalThis.GBX_BRAIN = t.brain;
  s.subs = gbxLongForesee(s).map(x => ({...x, state: 'todo'})); top.subs = s.subs;
  // Taken up again: the tab may have moved on since the last save, so what was in hand goes back on the pile, or the list is opened anew.
  if (st.back) { st.back = false; if (st.on && (st.on.href || st.on.host)) { if (!st.noted) st.pile.unshift(st.on); st.on = null; st.noted = false; } else if (/^https?:|^file:/.test(st.list || '') && s.goal !== 'research' && s.goal !== 'compare' && s.goal !== 'cheapest') await goTo(t, st.list); }
  const show = () => { const n = st.notes.length, k = s.subs.length; if (!k) return;
    top.progress = s.progress = {n, skipped: st.skipped.length, left: st.pile.length, page: st.page, max: s.max, actions: st.actions}; E.changed(); };
  const good = () => { st.fail = {}; st.waits = 0; quick = 0; };
  for (;;) {
    if (t.stopAsked) throw STOP;
    t.beat = Date.now();
    if (t.paused) { await E.saveRun(t, true); await gate(t); }
    const tab = await chrome.tabs.get(t.tabId).catch(() => null);
    if (!tab) { const nt = await ownTab(t, st.on && st.on.url || st.list, false); await settle(nt.id); continue; }
    // a note is only taken from the page that was opened for it: if the tab is somewhere else, that page is opened again
    if (st.on && st.on.href && !st.noted && st.at && tab.status === 'complete' && plainUrl(tab.url) !== st.at) {
      if ((st.astray = (st.astray || 0) + 1) < 3) { await goTo(t, st.on.href); if (st.astray > 1) st.at = plainUrl((await chrome.tabs.get(t.tabId)).url); continue; }
      st.at = plainUrl(tab.url); }  // the page itself changes its address: so be it
    // a quick look; the full one (walls, pop-ups) only when something is off, or every so often
    const w = await probe(t, {type: 'walls'}), fail = {...st.fail, wait_long: st.waits > 5};
    const seen = {on_item: !!st.on, noted: st.noted, loading: tab.status !== 'complete' || !w.ok, left: st.pile.length > 0, gathered: st.gathered, on_list: !st.on && sameList(tab.url, st), has_next: !!st.next, enough: s.max > 0 && st.notes.length + (s.goal === 'research' ? 0 : st.skipped.length) >= s.max,
      has_notes: st.notes.length > 0, reported: !!st.reported, opened_best: !!st.best, cookie_wall: !!w.cookie && !st.cookies, human_wall: !!w.human && !!st.on && !st.noted};
    let n = gbxLongNext(gbxLongFacts(g, seen, fail), fail);
    if (!gbxLongAllowed(n.action, seen)) { E.log(t, {t: 'note', text: 'The planner chose \u201c' + n.action + '\u201d, which does not fit here; the teacher\u2019s rule is used once.'}); n = {...n, action: gbxLongTeacher(n.facts), at: 0}; }
    const a = n.action; st.actions++;
    if (st.actions > 200000) return {ok: false, why: 'Stopped at 200 000 actions'};
    if (st.actions < 60 || st.actions % 100 === 0) E.log(t, {t: 'step', text: 'Next: ' + ({gather: 'gather the list', next_item: 'open the next one', take_note: 'note it', skip: 'skip this one', next_page: 'go on to the next page', back_to_list: 'go back to the list', report: 'report', open_best: 'open the cheapest', done: 'finished', give_up: 'stop', cookies: 'answer the cookie question', ask_person: 'ask you', wait: 'wait'}[a]), rule: gbxLongWhy(n), facts: n.facts.join(', ')});
    let r = {ok: true};
    if (a === 'done') { show(); return {ok: true}; }
    if (a === 'give_up') return {ok: false, why: st.why ? 'Nothing could be noted: ' + st.why : 'There was nothing to note'};
    if (a === 'wait') { st.waits++; await sleep(Math.min(2500, 250 * st.waits)); continue; }
    if (a === 'cookies') { const ok = await cookieWall(t); if (!ok) return {ok: false, stop: true}; st.cookies = true; good(); continue; }
    if (a === 'ask_person') { if (await humanWall(t)) { good(); continue; } if (st.on && (st.pile.length || st.notes.length)) { st.skipped.push({href: st.on.href || st.on.url || st.on.host || '', why: 'it wants to see a human'}); st.on = null; st.noted = false; good(); continue; } return shutOut(t); }
    if (a === 'gather') {
      if (s.still && o.H) { const x = await probe(t, {type: 'gather', what: s.what}), was = new Set(st.seen), l = (await rowsOf(s, o.H)).filter(r => !was.has(r.key)); st.rows = false; if (l.length) { st.pile.push(...l.slice(0, s.max ? Math.max(0, s.max - st.notes.length) : 500)); st.seen.push(...l.map(r => r.key)); } st.gathered = true; st.next = x.ok && l.length && !(s.max && st.seen.length >= s.max) ? x.next || '' : ''; st.list = (await chrome.tabs.get(t.tabId)).url; act(t, {what: 'gather', kind: 'list', label: l.length + ' here', rule: ''}); if (!l.length && !st.notes.length) st.why = 'the page shows no list'; good(); await E.saveRun(t); continue; }
      if (s.reads && o.H && !st.seen.length) { const x = await probe(t, {type: 'gather', what: s.what}), l = x.ok ? [] : await rowsOf(s, o.H); if (l.length) { st.rows = true; r = {ok: true, links: l}; } }
      if (!st.rows) r = s.goal === 'research' ? await findSources(t, s) : await again(5, async () => { const x = await probe(t, {type: 'gather', what: s.what}); if (!x.ok && st.page > 1) await goTo(t, st.list); return x; });  // an empty list page is loaded again
      if (r.ok && st.rows) { st.pile.push(...r.links.slice(0, s.max || 500)); st.seen.push('rows'); st.gathered = true; st.next = ''; st.list = (await chrome.tabs.get(t.tabId)).url; act(t, {what: 'gather', kind: 'list', label: r.links.length + ' here', rule: ''}); }
      else if (r.ok) { const fresh = r.links.filter(l => !seenSet.has(l.href)); fresh.forEach(l => { seenSet.add(l.href); st.seen.push(l.href); });
        const room = s.max ? Math.max(0, s.max + (s.goal === 'research' ? 8 : 0) - st.notes.length - st.skipped.length - st.pile.length) : 1e9;
        st.pile.push(...fresh.slice(0, room)); st.gathered = true; if (s.goal === 'each') { st.next = fresh.length ? r.next || '' : ''; st.list = tab.url; } if (!fresh.length) st.why = 'the page shows no list'; act(t, {what: 'gather', kind: 'list', label: fresh.length + ' on page ' + st.page, rule: ''}); }
    } else if (a === 'next_item') {
      const x = st.pile.shift(); st.on = x; st.noted = false; st.waits = 0;
      if (x.host && !x.page) { await ownTab(t, 'about:blank', tab.active && !t.auto);
        const sub = {type: 'goal', text: 'Search ' + x.host, subs: []}; r = await pursue(t, sub, {goal: 'find', q: s.q, host: x.host, only: true}).catch(e => { if (e === STOP) throw e; return {ok: false, why: String(e.message || e)}; });
        if (r.stop) return r; if (!r.ok) { st.why = r.why; st.fail = {take_note: 2}; continue; } }
      else if (x.key) { r = await openRow(t, s, st, o.H, x); if (r.stop) return r; if (!r.ok) { st.skipped.push({href: x.label, why: r.why}); st.on = null; r = {ok: true}; } }
      else { await goTo(t, x.href); st.at = plainUrl((await chrome.tabs.get(t.tabId)).url); st.astray = 0; }
    } else if (a === 'take_note') {
      r = await noteDown(t, s, st, o); if (r.stop) return r;
      if (r.ok) { st.noted = true; act(t, {what: 'note', kind: s.goal === 'collect' ? 'rows' : 'item', label: r.label, rule: ''}); if (s.goal === 'each' || s.goal === 'collect') st.on = s.goal === 'collect' ? st.on : null; if (s.goal === 'each') st.noted = false; }
      else st.why = r.why;
    } else if (a === 'skip') {
      const x = st.on && !st.noted ? st.on : st.pile.shift(); if (seen.human_wall && x) { st.why = 'it wants to see a human'; x.tries = 9; }
      if (x && x.href && (x.tries || 0) < 3 && s.goal === 'each') { st.pile.push({...x, tries: (x.tries || 0) + 1}); if (st.pile.length < 3) await sleep(500 * (x.tries || 1)); }  // later, once more: many pages fail only for a moment
      else if (x) { st.skipped.push({href: x.href || x.host || x.url, why: st.why || 'it did not open'}); E.log(t, {t: 'note', text: 'Skipped ' + (x.label || x.href || x.host || 'one') + ': ' + (st.why || 'it did not open')}); }
      if (s.goal === 'collect') st.noted = true; else { st.on = null; st.noted = false; }
    } else if (a === 'back_to_list') { await goTo(t, st.list); }
    else if (a === 'next_page') {
      r = await again(5, async () => { await goTo(t, st.next); const p = await probe(t, {type: 'walls'}); return p.ok && !p.empty ? p : {ok: false, why: 'The next page did not open'}; });
      if (r.ok) { st.page++; st.list = st.next; st.next = ''; if (s.goal === 'collect') { st.on = {url: st.list}; st.noted = false; } else { st.on = null; st.gathered = false; } }
    } else if (a === 'report') { report(t, s, st); st.reported = true; }
    else if (a === 'open_best') { const best = offers(st, s.q)[0]; if (best) { report(t, s, st); await goTo(t, best.href); st.best = true; } else r = {ok: false, why: 'No price was found'}; }
    if (r.stop) return r;
    if (r.ok) { good(); if (a === 'gather' || a === 'next_page') st.broke = ''; } else { if (a === 'gather' || a === 'next_page') st.broke = 'The list broke off at page ' + (a === 'gather' ? st.page : st.page + 1) + ': ' + (r.why || 'it did not open'); st.fail[a] = (st.fail[a] || 0) + 1; if (++quick > 40) return {ok: false, why: 'Going in circles: ' + (r.why || a)}; await sleep(200 * st.fail[a]); }
    show(); await E.saveRun(t);
    if (PACE[t.mode].gap) await sleep(PACE[t.mode].gap);
  }
}
const plainUrl = u => String(u || '').split('#')[0];
const sameList = (url, st) => String(url).split('#')[0] === String(st.list).split('#')[0];
// The offers for the thing itself. Its own title starts with its name, at most after the maker's ("Apple AirPods Pro 3"); a cover or
// a cable names it later, or says what it is. Those are left out unless they were asked for.
const EXTRA = /deksel|etui|veske|kabel|lader|reim|beskytt|propper|hook|holder|stativ|adapter|batteri|reservedel|tilbeh\u00f8r|silikon|\bcase\b|cover|cable|charger|strap|protector|\bstand\b|mount|sleeve|\btips\b|replacement|\bskins?\b|\bfor\b|\btil\b/i;
const itself = (title, q) => { const w = gbxWords(title), first = gbxWords(q)[0]; const at = w.findIndex(x => x === first || x.startsWith(first)); return at >= 0 && at <= 1 && gbxWords(q).every(x => w.some(y => y === x || (x.length > 4 && y.startsWith(x)))) && (EXTRA.test(q) || !EXTRA.test(title)); };
const offers = (st, q = '') => { const all = st.notes.flatMap(n => (n.offers || []).map(o => ({...o, host: n.host}))).filter(o => o.price > 0), own = q ? all.filter(o => itself(o.title, q)) : all, some = own.length ? own : all;
  // prices in different currencies cannot be compared: the most frequent one counts
  const cur = o => (a => a && a.cur || '')((globalThis.gbxAmounts && o.raw ? gbxAmounts(o.raw) : [])[0]), n = {}; for (const o of some) n[cur(o)] = (n[cur(o)] || 0) + 1; const most = Object.keys(n).sort((x, y) => n[y] - n[x])[0], l = some.filter(o => cur(o) === most);
  const mid = l.map(o => o.price).sort((x, y) => x - y)[Math.floor(l.length / 2)] || 0; return l.filter(o => o.price >= mid / 3).sort((x, y) => x.price - y.price); };

// ---- "for each lamp, open it, note the price and press Save"
// The rows of a list without addresses, as in an app of one page: the list whose heading or rows speak of the thing, else the biggest one.
const rowKeyOf = it => gbxPlain(it.title) + '|' + gbxPlain(it.lines.map(l => l[0]).join('|')).slice(0, 200);
async function rowsOf(s, H) {
  const L = await H.see(); if (!L) return []; const root = w => gbxPlain(w).replace(/ies$/, 'y').replace(/([^s])s$/, '$1'), w = root((s.thing || '').split(' ').pop()), says = x => gbxPlain(x).split(/[^\p{L}\p{N}]+/u).some(y => root(y) === w); let best = null;
  L.lists.forEach((l, i) => { if (/nav|header|footer/.test(l.reg)) return; const rows = L.items.filter(it => it.l === i && it.title); if (rows.length < 1) return; const v = Math.min(10, rows.length) + (l.big ? 3 : 0) + (says(l.head || '') ? 8 : 0) + (rows.some(it => it.lines.some(x => says(x[0]))) ? 2 : 0) - (/aside/.test(l.reg) ? 4 : 0) + (L.front && l.f ? 2 : 0); if (!best || v > best.v) best = {v, rows}; });
  if (!best) return []; const own = best.rows.filter(it => it.lines.some(x => String(x[0]).length < 90 && says(x[0]))), over = [L.lists[best.rows[0].l].head || '', L.title || '', ...L.lines.filter(x => x[7] && x[7] <= 2).slice(0, 4).map(x => x[0])].some(says);
  const l = (own.length && own.length < best.rows.length && !over ? own : best.rows).map(it => ({key: rowKeyOf(it), label: it.title})); l.sure = over || own.length > 0; return l;
}
// the page the things are kept on, when the page in front speaks of something else: "Invoices" in the menu
async function toList(s, H) {
  const L = await H.see(); if (!L) return; const root = w => gbxPlain(w).replace(/ies$/, 'y').replace(/([^s])s$/, '$1'), w = root((s.thing || '').split(' ').pop()); if (!w || (await rowsOf(s, H)).sure) return;
  const c = L.cands.filter(c => ['link', 'button', 'tab', 'menuitem', 'other'].includes(c.kind) && !c.disabled && !c.on && H.label(c).length < 40 && gbxPlain(H.label(c)).split(/[^\p{L}\p{N}]+/u).filter(x => x && !/^(?:my|all|the|your|view|see|show|open|\d+)$/.test(x)).every((x, i, a) => a.length < 3 && (root(x) === w || i < a.length - 1)) && gbxPlain(H.label(c)).split(/[^\p{L}\p{N}]+/u).some(x => root(x) === w) && !gbxActs(H.label(c)) && !gbxRisky(H.label(c), L.langs)).sort((a, b) => /nav|aside|header/.test(b.region) - /nav|aside|header/.test(a.region))[0];
  if (c) { await H.press(L, c, 'Open \u201c' + H.label(c) + '\u201d', 'These things are kept there'); await H.see(); }
}
// back to the list, without loading the page anew as long as there is another way: what was done in such an app may not be kept
// What a row of a list says about itself: under its column, after its name ("Rating: 4.5"), or as the only price in it
const inRow = (it, f) => {
  const c = (it.cells || []).find(c => c[0] && gbxFit(f, c[0]) > 0.85); if (c && c[1]) return c[1]; const l = it.lines.map(l => String(l[0])), w = gbxPlain(f), at = l.findIndex(x => gbxPlain(x).startsWith(w)); if (at >= 0) { const v = l[at].slice(f.length).replace(/^[\s:\u2013-]+/, '').trim(); return v || l[at + 1] || ''; }
  if (/price|cost/i.test(f)) { const p = l.filter(x => x.length < 60 && (gbxAmounts(x) || []).length && /[\p{Sc}]|(?<!\p{L})(?:kr|usd|eur|gbp|nok|sek|dkk|chf|euros?|dollars?|pounds?)(?!\p{L})/iu.test(x)); if (p.length) return p.length === 1 || gbxPlain(p[0]) !== gbxPlain(it.title) ? p[0] : p[1]; } return '';
};
async function openRow(t, s, st, H, x) {
  let L = await H.see(); const find = () => (L && (L.items.find(it => rowKeyOf(it) === x.key) || L.items.find(it => gbxPlain(it.title) === gbxPlain(x.label)))) || null, ways = [async () => { if (L && L.front) await H.closeFront(L); }, async () => { const b = L && L.cands.find(c => ['button', 'link', 'other'].includes(c.kind) && !c.disabled && !/footer/.test(c.region) && (gbxMeaning(H.label(c), L.langs).back || 0) > 1); if (b) await H.press(L, b, 'Press \u201c' + H.label(b) + '\u201d', 'Back to the list'); }, async () => { if (L && L.url !== st.list) await H.back(); }, async () => goTo(t, st.list)];
  let it = find(); for (const f of ways) { if (it) break; await f(); L = await H.see(); it = find(); } if (!it) return {ok: false, why: 'it is no longer in the list'}; if (s.still) { x.shut = x.at = true; x.row = {}; return {ok: true}; }
  x.row = Object.fromEntries(s.reads.map(f => [f, inRow(it, f)]).filter(p => p[1])); if (!s.acts.length && s.reads.every(f => x.row[f] || /^(?:titles?|names?)$/i.test(f))) { x.shut = true; return {ok: true}; }
  const r = await H.press(L, L.by.get(it.main) || H.itemAt(L, it), 'Open \u201c' + it.title.slice(0, 60) + '\u201d', 'One after the other', {quick: true}); if (!r.ok) return {ok: false, why: r.why || 'it did not open'}; for (let i = 0; i < 4 && !r.changed && H.X.L && H.X.L.sig === L.sig; i++) { await sleep(120); await H.see(); } { const words = L => L.lines.map(l => l[0]).join('|'); x.shut = !!H.X.L && (H.X.L.sig === L.sig || words(H.X.L) === words(L)); x.at = !x.shut || (!!H.X.L && (H.X.L.url !== L.url || H.X.L.items.some(y => y.sel && gbxPlain(y.title) === gbxPlain(it.title)))); } return {ok: true};
}
// "who it is assigned to", "how much it costs": the name such a thing has on a page
const NAMED = [[/^how much (?:it|this|that|one) (?:costs?|is)$/i, 'price'], [/^who (?:it|he|she|this|that) (?:is|was) (.+)$/i, '$1'], [/^when (?:it|this|that) (?:is|was) (.+)$/i, '$1'], [/^who (?:wrote|made|posted|created|sent) (?:it|this|that)$/i, 'author'], [/^where (?:it|this|that) (?:is|takes place)$/i, 'location'], [/^when (?:it|this|that) (?:takes place|starts|begins)$/i, 'date'], [/^how long (?:it|this|that) (?:takes|lasts|is)$/i, 'duration']];
const askHere = async (H, f) => {
  const L = await H.see(); if (!L) return ''; for (const [rx, to] of NAMED) if (rx.test(f)) { f = f.replace(rx, to); break; }
  { const w = gbxPlain(f), l = L.lines.filter(x => !L.front || x[8]).map(x => String(x[0]).trim()), i = l.findIndex(x => gbxPlain(x).replace(/[\s:]+$/, '') === w), j = l.findIndex(x => x.length < 200 && gbxPlain(x).startsWith(w + ':')); if (j >= 0) return l[j].slice(l[j].indexOf(':') + 1).trim(); if (i >= 0 && l[i + 1] && l[i + 1].length < 120 && !/[:?]$/.test(l[i + 1])) return l[i + 1]; } if (f === 'text') return (L.F.said || L.lines.map(l => l[0]).join(' ')).slice(0, 400);
  const ask = q => { const Q = gbxAsked(q, L.langs), l = gbxAnswerFrom(Q, L, {langs: L.langs, lang: L.lang, now: H.now()}); return l[0] && l[0].sure >= 0.4 ? String(l[0].value) : ''; }; let m;
  if ((m = /^(?:whether|if)\s+(?:it|they|he|she|there)\s+(?:has|have|is|are)\s+(?:(?:a|an|any)\s+)?(.+)$/i.exec(f))) { const has = L.lines.some(l => gbxFit(m[1], l[0]) > 0.88 && !/(?<!\p{L})(?:not|no|none|without|out of|un)(?!\p{L})/iu.test(l[0])); return has || (!/^(?:in|on|out|still|already)\s/i.test(m[1]) && ask('What is the ' + m[1] + '?')) ? 'yes' : 'no'; }
  return ask(/^(?:how|who|what|when|where|which|why)\s/i.test(f) ? f[0].toUpperCase() + f.slice(1) + '?' : 'What is the ' + f + '?');
};
async function noteEach(t, s, st, {H, M}, r) {
  const x = st.on, note = {title: x.key ? x.label : r.title || x.label}; let whole = true;
  // what is done with the thing, before or after something is read about it, in the order of the sentence
  const acts = async l => { for (const a of l) { if (!whole) { note[a] = 'not done'; continue; } const say = x.key ? a.replace(/(?<!\p{L})(?:it|this one|they|them|each(?: one| of them)?|one(?=\s+(?:is|has|was|costs?)\s))(?!\p{L})/iu, '\u201c' + note.title + '\u201d') : a, w = {type: 'mission', id: s.id, src: say, text: say, rest: say, ...(x.shut ? {} : {stay: true}), ...(x.at ? {here: note.title} : {})}, e = await E.oneMission(t, w).catch(e => { if (e && e.halt) return {ok: false, ...e.halt}; throw e; }); if (e.stop) return e;
    note[a] = e.ok ? e.said === 'Nothing to do' ? 'nothing to do' : 'done' : 'not done: ' + (e.why || 'it did not work'); if (!e.ok) whole = false; if (e.ok) st.did = (st.did || 0) + 1; else if (!st.did && (st.vain = (st.vain || 0) + 1) > 2) { st.notes.push(note); return {ok: false, stop: true, why: '\u201c' + a + '\u201d did not work for the first ' + st.vain + ': ' + (e.why || '')}; } } return null; };
  const first = await acts((s.acts || []).slice(0, s.before || 0)); if (first) return first;
  for (const f of s.reads) { if (/^(?:titles?|names?)$/i.test(f)) continue; if (x.row && x.row[f]) { note[f] = x.row[f]; continue; } if (x.shut) { note[f] = ''; continue; } note[f] = await askHere(H, f) || (/^prices?$/i.test(f) && r.price ? String(r.price) : f === s.read && r.value ? r.value : ''); }
  const last = await acts((s.acts || []).slice(s.before || 0)); if (last) return last;
  st.notes.push({...note, ...(x.href ? {href: x.href} : {})}); return {ok: true, label: note.title};
}
E.eachOne = async (t, s, M, H, z) => {
  M.noWay = 1;
  if (!s.each && (z.still || z.acts.length)) await toList(z, H);
  const e = s.each = s.each || {type: 'long', id: s.id, ...z, text: z.plan}; E.log(t, {t: 'note', text: e.plan + '.'}); const r = await pursueLong(t, e, {M, H, top: s}); s.progress = null;
  if (r.ok && e.st.notes.length && e.reads.length && !e.acts.length && e.st.notes.every(n => e.reads.every(f => !n[f] && !/^(?:titles?|names?)$/i.test(f)))) return {ok: false, why: 'I went through ' + e.st.notes.length + ' and found no ' + e.reads.map(f => '\u201c' + f + '\u201d').join(', ') + ' on any of them'};
  if (r.ok) { const bad = (e.st.notes || []).filter(n => e.acts.some(a => /^not done/.test(n[a] || ''))); return {ok: bad.length < e.st.notes.length || !e.acts.length, said: e.st.notes.length + ' gone through' + (bad.length ? ', ' + bad.length + ' not done' : ''), why: bad.length ? 'It did not work for ' + bad.length + ' of ' + e.st.notes.length : ''}; }
  if (r.stop || r.human || (e.st && e.st.notes.length)) { if (e.st && e.st.notes.length && !e.st.reported) report(t, e, e.st); return r; } s.each = null; return null;
};

// One note: about this item, these rows, this source, or the offers this site shows.
async function noteDown(t, s, st, o = {}) {
  const x = st.on, bad = why => ({ok: false, why});
  if (s.goal === 'collect') { const r = await again(3, () => probe(t, {type: 'rows'})); if (!r.ok) return bad(r.why); st.next = r.next || '';
    const room = s.max ? s.max - st.notes.length : 1e9, rows = r.rows.slice(0, room).map(x => Object.fromEntries(x)); st.notes.push(...rows); return {ok: true, label: rows.length + ' rows on page ' + st.page}; }
  if (x.host) { let r; for (let i = 0; i < (x.page ? 3 : 8); i++) { r = await probe(t, {type: 'offers', about: s.q}); if (r.ok) break; await sleep(700); }
    if (!r.ok && x.page) { const one = await probe(t, {type: 'item', href: x.href}); if (one.ok && one.price > 0 && gbxFit(s.q, String(one.title)) > 0.8) r = {ok: true, offers: [{title: one.title, price: one.price, href: x.href}]}; }  // a page about one thing
    if (!r.ok) return bad(r.why); st.notes.push({host: x.host, offers: r.offers}); return {ok: true, label: r.offers.length + ' offers on ' + x.host}; }
  if (s.goal === 'research') { await calm(t); const r = await probe(t, {type: 'summary', about: s.q, strict: true}); if (!r.ok) return bad(r.why); const tab = await chrome.tabs.get(t.tabId); st.notes.push({title: tab.title, href: tab.url, text: r.out.split('\n').slice(1, 5).join('\n')}); return {ok: true, label: tab.title}; }
  const r = await again(2, () => probe(t, {type: 'item', field: s.read, href: x.href})); if (!r.ok) return bad(r.why);
  if (s.reads && o.H) return noteEach(t, s, st, o, r);
  st.notes.push({title: r.title, price: r.price, href: x.href, ...(s.read && r.value !== undefined ? {[s.read]: r.value} : {})}); return {ok: true, label: r.title};
}
// Sources for a piece of research: a search engine first; when it refuses or has nothing that fits, Wikipedia.
async function findSources(t, s) {
  const engine = async (url) => { await goTo(t, url); await calm(t); if (/\/sorry\//.test((await chrome.tabs.get(t.tabId)).url)) return {ok: false, why: 'The search engine wants a human check'}; const w = await probe(t, {type: 'walls'}); if (w.human) return {ok: false, why: 'The search engine wants a human check'}; return again(3, () => probe(t, {type: 'gather', what: 'result', about: s.q})); };
  const wiki = 'https://en.wikipedia.org/w/index.php?fulltext=1&ns0=1&search=' + encodeURIComponent(s.q);
  for (const url of ['https://www.google.com/search?q=' + encodeURIComponent(s.q), 'https://www.bing.com/search?q=' + encodeURIComponent(s.q), wiki]) {
    const r = await engine(url).catch(e => ({ok: false, why: String(e.message || e)}));
    if (r.ok && r.links.length >= Math.min(2, s.max)) { const hosts = new Map(); const one = url === wiki ? r.links : r.links.filter(l => { const h = hostOf(l.href), n = hosts.get(h) || 0; hosts.set(h, n + 1); return n < 1; }); return {ok: true, links: one.length >= s.max ? one : r.links}; }
    E.log(t, {t: 'note', text: (r.why || 'Nothing that fits') + ' at ' + hostOf(url) + '. Trying the next source.'}); }
  return {ok: false, why: 'No sources were found'};
}
const cell = v => String(v == null ? '' : v).replace(/[\t\n]+/g, ' '), priceOf = o => o.raw && o.raw.length < 24 ? o.raw : o.price.toLocaleString();
function report(t, s, st) {
  const lost = st.skipped.length ? '\n\nSkipped ' + st.skipped.length + ': ' + st.skipped.slice(0, 20).map(x => x.href + ' (' + x.why + ')').join('; ') : '';
  let text, rows = [];
  if (s.goal === 'research') text = 'About \u201c' + s.q + '\u201d, from ' + st.notes.length + ' sources' + (s.max > st.notes.length ? ' (you asked for ' + s.max + '; the other pages found were not really about it)' : '') + '\n\n' + st.notes.map((n, i) => (i + 1) + '. ' + n.title + '\n' + n.text + '\n' + n.href).join('\n\n');
  else if (s.goal === 'compare' || s.goal === 'cheapest') { const all = offers(st, s.q); rows = all.map(o => ({site: o.host.replace(/^www\./, ''), title: o.title, price: o.price, address: o.href}));
    const site = h => { const l = all.filter(o => o.host === h), far = l.length ? [] : offers({notes: st.notes.filter(n => n.host === h)}, s.q); return h.replace(/^www\./, '') + '\n' + (far.length ? far.slice(0, 4).map(o => '\u2022 ' + priceOf(o) + '  ' + o.title + ' (another currency, not compared)').join('\n') : l.length ? l.slice(0, 4).map(o => '\u2022 ' + priceOf(o) + '  ' + o.title).join('\n') : '\u2022 no price found'); };
    text = '\u201c' + s.q + '\u201d\n\n' + st.notes.map(n => site(n.host)).join('\n\n') + (all[0] ? '\n\nLowest: ' + priceOf(all[0]) + ' at ' + all[0].host.replace(/^www\./, '') + '. Covers, cables and other accessories were left out. Check the model: names that are alike are not always the same thing.' : ''); }
  else if (s.reads) { rows = st.notes.map(n => { const {href, ...rest} = n; return href ? {...rest, address: href} : rest; }); const f = s.reads.filter(k => !/^(?:titles?|names?)$/i.test(k)), one = f.length === 1 && !s.acts.length, did = n => { if (!s.acts.length) return []; const miss = s.acts.find(a => n[a] !== 'done'); return [!miss ? (f.length || s.acts.length > 1 ? s.acts.join(', ') + ': done' : 'done') : (s.acts.length > 1 ? miss + ': ' : '') + (n[miss] || 'not done')]; };
    text = st.notes.map(n => '\u2022 ' + n.title + ([...f.map(k => (one ? '' : k + ' ') + (n[k] || 'not found')), ...did(n)].length ? ': ' + [...f.map(k => (one ? '' : k + ' ') + (n[k] || 'not found')), ...did(n)].join(', ') : '')).join('\n');
    if (s.top) { const v = n => { const a = (gbxAmounts(String(n[s.top.by] || '')) || [])[0], d = gbxDays(String(n[s.top.by] || ''), ['en'])[0], x = a ? (a.n === undefined ? a : a.n) : d && /date|day|when|newest|oldest/i.test(s.top.by) ? Date.parse(d.iso) : gbxNumber(String(n[s.top.by] || '').replace(/[^\d.,-]+/g, ' ').trim().split(' ')[0]); return Number.isFinite(x) ? x : null; }, l = st.notes.map(n => [v(n), n]).filter(x => x[0] !== null).sort((p, q) => (q[0] - p[0]) * s.top.dir); if (l[0]) text = 'The ' + s.top.say + ': ' + l[0][1].title + ' (' + l[0][1][s.top.by] + ')\n\n' + text; } }
  else { rows = st.notes.map(n => { const {href, ...rest} = n; return href ? {...rest, address: href} : rest; }); const keys = [...new Set(rows.flatMap(r => Object.keys(r)))].filter(k => rows.some(r => r[k] !== '' && r[k] != null));
    text = rows.length + ' noted on ' + st.page + (st.page === 1 ? ' page' : ' pages') + '\n\n' + rows.map(r => keys.filter(k => k !== 'address').map(k => cell(r[k])).join('  \u00b7  ')).join('\n'); }
  t.rows = rows; t.outputs.push({title: 'Report', text: (st.broke ? st.broke + '. What follows is not everything.\n\n' : '') + text + lost});
  E.log(t, {t: 'out', title: 'Report', text: text.slice(0, 300)}); act(t, {what: 'report', kind: 'notes', label: st.notes.length + ' notes', rule: ''});
}
E.csv = t => { const keys = [...new Set(t.rows.flatMap(r => Object.keys(r)))], q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; return '\ufeff' + [keys.map(q).join(';'), ...t.rows.map(r => keys.map(k => q(r[k])).join(';'))].join('\r\n'); };

// ---- putting work down and taking it up again. Every running task has an entry of its own in storage, 'run:' and its id.
E.saveRun = async (t, now) => {
  if (!now && Date.now() - (t._saved || 0) < 3000) return; t._saved = Date.now();
  const at = t.tabId ? await chrome.tabs.get(t.tabId).catch(() => null) : null; if (at && readable(at.url)) t.lastUrl = at.url;
  const {_tab, _saved, _told, allowed, ask, choice, resume, wires, log, outputs, memory, ...rest} = t;
  await E.write({['run:' + t.id]: JSON.parse(JSON.stringify({...rest, url: t.lastUrl || '', steps: t.steps.map(s => s.secret ? {...s, value: ''} : s), log: log.slice(-60), outputs: outputs.filter(o => !o.img).slice(-5)}))});
};
E.clearRun = t => { E._w = (E._w || Promise.resolve()).catch(() => {}).then(() => chrome.storage.local.remove('run:' + t.id)).catch(() => {}); return E._w; };
E.loadRuns = async () => {
  const all = await chrome.storage.local.get(null), out = [];
  for (const k in all) { if (!k.startsWith('run:')) continue; const r = all[k];
    const t = {...r, allowed: new Set(), ask: null, choice: null, need: '', status: 'interrupted', begun: 0, paused: false, stopAsked: false, memory: {}, fixedTab: null, why: '', resumable: true, wasStopped: !!r.ended, ended: r.ended || Date.now()};
    E.tasks = E.tasks.filter(x => x.id !== t.id); E.tasks.unshift(t); out.push(t); }
  if (out.length) E.changed();
  return out;
};
E.takeUp = async t => {
  const have = t.tabId ? await chrome.tabs.get(t.tabId).catch(() => null) : null;
  if (!have || (t.url && readable(t.url) && hostOf(have.url) !== hostOf(t.url))) { t.own = []; const nt = await ownTab(t, readable(t.url) ? t.url : 'about:blank', false); await settle(nt.id); }
  Object.assign(t, {ended: 0, old: false, resumable: false, wasStopped: false, stopAsked: false, why: '', begun: 0, taken: (t.taken || 0) + 1});
  // it was in the middle of sending something: whether that went through cannot be known from here, so it is not sent again
  if (t.sending) { const x = t.sending; t.sending = null; E.log(t, {t: 'note', text: 'The work was cut off while this was being sent: ' + x.what + '. It is not sent a second time.'});
    const s = t.steps[t.i]; if (s && s.state === 'doing') s.state = 'done'; }
  t.steps.forEach(s => { if (s.state === 'doing' || s.state === 'failed') s.state = 'todo'; if (s.st) s.st.back = true; });
  E.log(t, {t: 'note', text: 'Taken up again after ' + t.count + ' actions.'});
  return E.start(t, true);
};
