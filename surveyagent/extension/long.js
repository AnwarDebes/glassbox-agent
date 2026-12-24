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

async function pursueLong(t, s) {
  const g = {goal: s.goal, q: s.q, read: s.read};
  if (!s.st) {
    const url = (await chrome.tabs.get(t.tabId)).url;
    s.st = {pile: s.goal === 'compare' || s.goal === 'cheapest' ? s.hosts.map(h => ({host: h})) : [], seen: [], notes: [], skipped: [], list: url, page: 1, next: '', gathered: false, on: s.goal === 'collect' ? {url} : null, noted: false, fail: {}, waits: 0, actions: 0};
    if ((s.goal === 'each' || s.goal === 'collect') && !readable(url)) return {ok: false, why: 'Open the page with the list first'};
  }
  const st = s.st, seenSet = new Set(st.seen); let quick = 0;
  globalThis.GBX_BRAIN = t.brain;
  s.subs = gbxLongForesee(s).map(x => ({...x, state: 'todo'}));
  // Taken up again: the tab may have moved on since the last save, so what was in hand goes back on the pile, or the list is opened anew.
  if (st.back) { st.back = false; if (st.on && (st.on.href || st.on.host)) { if (!st.noted) st.pile.unshift(st.on); st.on = null; st.noted = false; } else if (/^https?:|^file:/.test(st.list || '') && s.goal !== 'research' && s.goal !== 'compare' && s.goal !== 'cheapest') await goTo(t, st.list); }
  const show = () => { const n = st.notes.length, k = s.subs.length; if (!k) return;
    s.progress = {n, skipped: st.skipped.length, left: st.pile.length, page: st.page, max: s.max, actions: st.actions}; E.changed(); };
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
      r = s.goal === 'research' ? await findSources(t, s) : await again(5, async () => { const x = await probe(t, {type: 'gather', what: s.what}); if (!x.ok && st.page > 1) await goTo(t, st.list); return x; });  // an empty list page is loaded again
      if (r.ok) { const fresh = r.links.filter(l => !seenSet.has(l.href)); fresh.forEach(l => { seenSet.add(l.href); st.seen.push(l.href); });
        const room = s.max ? Math.max(0, s.max + (s.goal === 'research' ? 8 : 0) - st.notes.length - st.skipped.length - st.pile.length) : 1e9;
        st.pile.push(...fresh.slice(0, room)); st.gathered = true; if (s.goal === 'each') { st.next = fresh.length ? r.next || '' : ''; st.list = tab.url; } if (!fresh.length) st.why = 'the page shows no list'; act(t, {what: 'gather', kind: 'list', label: fresh.length + ' on page ' + st.page, rule: ''}); }
    } else if (a === 'next_item') {
      const x = st.pile.shift(); st.on = x; st.noted = false; st.waits = 0;
      if (x.host) { await ownTab(t, 'about:blank', tab.active && !t.auto);
        const sub = {type: 'goal', text: 'Search ' + x.host, subs: []}; r = await pursue(t, sub, {goal: 'find', q: s.q, host: x.host, only: true}).catch(e => { if (e === STOP) throw e; return {ok: false, why: String(e.message || e)}; });
        if (r.stop) return r; if (!r.ok) { st.why = r.why; st.fail = {take_note: 2}; continue; } }
      else { await goTo(t, x.href); st.at = plainUrl((await chrome.tabs.get(t.tabId)).url); st.astray = 0; }
    } else if (a === 'take_note') {
      r = await noteDown(t, s, st);
      if (r.ok) { st.noted = true; act(t, {what: 'note', kind: s.goal === 'collect' ? 'rows' : 'item', label: r.label, rule: ''}); if (s.goal === 'each' || s.goal === 'collect') st.on = s.goal === 'collect' ? st.on : null; if (s.goal === 'each') st.noted = false; }
      else st.why = r.why;
    } else if (a === 'skip') {
      const x = st.on && !st.noted ? st.on : st.pile.shift();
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
const offers = (st, q = '') => { const all = st.notes.flatMap(n => (n.offers || []).map(o => ({...o, host: n.host}))).filter(o => o.price > 0), own = q ? all.filter(o => itself(o.title, q)) : all, l = own.length ? own : all;
  const mid = l.map(o => o.price).sort((x, y) => x - y)[Math.floor(l.length / 2)] || 0; return l.filter(o => o.price >= mid / 3).sort((x, y) => x.price - y.price); };

// One note: about this item, these rows, this source, or the offers this site shows.
async function noteDown(t, s, st) {
  const x = st.on, bad = why => ({ok: false, why});
  if (s.goal === 'collect') { const r = await again(3, () => probe(t, {type: 'rows'})); if (!r.ok) return bad(r.why); st.next = r.next || '';
    const room = s.max ? s.max - st.notes.length : 1e9, rows = r.rows.slice(0, room).map(x => Object.fromEntries(x)); st.notes.push(...rows); return {ok: true, label: rows.length + ' rows on page ' + st.page}; }
  if (x.host) { let r; for (let i = 0; i < 8; i++) { r = await probe(t, {type: 'offers', about: s.q}); if (r.ok) break; await sleep(700); }
    if (!r.ok) return bad(r.why); st.notes.push({host: x.host, offers: r.offers}); return {ok: true, label: r.offers.length + ' offers on ' + x.host}; }
  if (s.goal === 'research') { await calm(t); const r = await probe(t, {type: 'summary', about: s.q, strict: true}); if (!r.ok) return bad(r.why); const tab = await chrome.tabs.get(t.tabId); st.notes.push({title: tab.title, href: tab.url, text: r.out.split('\n').slice(1, 5).join('\n')}); return {ok: true, label: tab.title}; }
  const r = await again(2, () => probe(t, {type: 'item', field: s.read, href: x.href})); if (!r.ok) return bad(r.why);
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
const cell = v => String(v == null ? '' : v).replace(/[\t\n]+/g, ' ');
function report(t, s, st) {
  const lost = st.skipped.length ? '\n\nSkipped ' + st.skipped.length + ': ' + st.skipped.slice(0, 20).map(x => x.href + ' (' + x.why + ')').join('; ') : '';
  let text, rows = [];
  if (s.goal === 'research') text = 'About \u201c' + s.q + '\u201d, from ' + st.notes.length + ' sources' + (s.max > st.notes.length ? ' (you asked for ' + s.max + '; the other pages found were not really about it)' : '') + '\n\n' + st.notes.map((n, i) => (i + 1) + '. ' + n.title + '\n' + n.text + '\n' + n.href).join('\n\n');
  else if (s.goal === 'compare' || s.goal === 'cheapest') { const all = offers(st, s.q); rows = all.map(o => ({site: o.host.replace(/^www\./, ''), title: o.title, price: o.price, address: o.href}));
    const site = h => { const l = all.filter(o => o.host === h); return h.replace(/^www\./, '') + '\n' + (l.length ? l.slice(0, 4).map(o => '\u2022 ' + o.price.toLocaleString('nb-NO') + '  ' + o.title).join('\n') : '\u2022 no price found'); };
    text = '\u201c' + s.q + '\u201d\n\n' + st.notes.map(n => site(n.host)).join('\n\n') + (all[0] ? '\n\nLowest: ' + all[0].price.toLocaleString('nb-NO') + ' at ' + all[0].host.replace(/^www\./, '') + '. Covers, cables and other accessories were left out. Check the model: names that are alike are not always the same thing.' : ''); }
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
