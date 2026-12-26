// Finding work and applying for it. The jobs, what is known about each and how far each application has come are in E.apps; what the
// person said yes and no to is in E.likes, and a small Tsetlin Machine learns their taste from it, on this computer (core/learn.js).
//   findjobs   looks through the job sites, reads the advertisements, judges each one and keeps those that are new
//   apply      carries an application from the advertisement to the receipt, or to a card that waits for the person's yes
// Filling in the form itself is done by forms.js, as for every other form.
// Nothing is sent twice: an application is written down as "sending" before the button is pressed, and one that was cut off there is
// never sent again by itself. Nothing is sent without a yes, unless the person has switched that question off in the permissions.
const DAY = 24 * HOUR, FITS = 55;
Object.assign(E, {apps: [], likes: []});
Object.assign(E.set, {jobSites: '', ...E.set});
Object.assign(CAT_OF, {findjobs: 'navigate', apply: 'navigate', fillform: 'interact'});
const isoToday = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const who = a => [a.title, a.company].filter(Boolean).join(', ') || a.url, sayDay = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', {day: 'numeric', month: 'long', ...(y === new Date().getFullYear() ? {} : {year: 'numeric'})}); };

// ---------------------------------------------------------------- the list of applications: one record each, so that years of them cost nothing to save
E.app = id => E.apps.find(a => a.id === id) || null;
E.saveApp = a => { if (a.temp) return null; a.changed = Date.now(); E.touch('apps'); return E.write({['app:' + a.id]: a, appIds: E.apps.map(x => x.id)}); };
const setApp = (a, status, note) => { if (a.status !== status) a.history = [...(a.history || []), {at: Date.now(), what: status}].slice(-30); a.status = status; a.note = note || ''; if (status === 'sent' && !a.sentAt) a.sentAt = Date.now(); return E.saveApp(a); };
E.addApp = job => {
  const old = E.apps.find(a => gbxSameJob(a, job)), rest = {title: job.title || '', company: job.company || '', place: job.place || '', deadline: job.deadline || '', deadlineText: job.deadlineText || ''};
  if (old) { for (const k in rest) if (!old[k] && rest[k]) old[k] = rest[k]; if (job.text) old.ad = trim(job); return old; }
  const a = {id: newId('j'), url: job.url, ...rest, foundOn: job.foundOn || hostOf(job.url), at: Date.now(), status: 'found', note: '', fit: 0, why: [], form: [], asks: [], given: [], files: {}, letter: '', mail: null, history: [{at: Date.now(), what: 'found'}], ad: trim(job)};
  E.apps.unshift(a); return a;
};
const trim = j => ({text: String(j.text || '').slice(0, 9000), type: j.type || '', contact: j.contact || '', salary: j.salary || '', remote: !!j.remote, posted: j.posted || '', role: j.role || '', county: j.county || ''});
const jobOf = a => ({...a.ad, url: a.url, title: a.title, company: a.company, place: a.place, deadline: a.deadline, foundOn: a.foundOn});
E.delApp = async a => { E.apps = E.apps.filter(x => x !== a); E.touch('apps'); await chrome.storage.local.remove(['app:' + a.id, ...Object.values(a.files || {}).filter(f => f && f.id).map(f => 'file:' + f.id)]); return E.write({appIds: E.apps.map(x => x.id)}); };
E.hook('load', async () => { const {appIds, likes} = await chrome.storage.local.get(['appIds', 'likes']), keys = (appIds || []).map(i => 'app:' + i), got = keys.length ? await chrome.storage.local.get(keys) : {}; E.apps = keys.map(k => got[k]).filter(Boolean); E.likes = Array.isArray(likes) ? likes : []; E.touch('apps'); E.touch('likes'); });
E.hook('backup', () => ({apps: E.apps.map(({files, ...a}) => ({...a, files: {}})), likes: E.likes}));
E.hook('restore', async b => { for (const a of (b.apps || []).slice().reverse()) if (a && a.url && !E.apps.some(x => gbxSameJob(x, a))) { const x = {...a, id: newId('j'), files: {}}; E.apps.unshift(x); await E.saveApp(x); } for (const l of b.likes || []) if (l && Array.isArray(l.f) && !E.likes.some(x => x.url === l.url)) E.likes.push({...l, id: newId('l')}); taste = null; E.touch('likes'); await E.write({likes: E.likes}); });
E.hook('forget', async () => { const gone = E.apps.map(a => 'app:' + a.id); E.apps = []; E.likes = []; taste = null; E.touch('apps'); E.touch('likes'); await chrome.storage.local.remove([...gone, 'appIds', 'likes']); });
E.hook('tidy', async now => {
  for (const a of E.apps.filter(a => ['found', 'skipped', 'closed', 'failed'].includes(a.status) && now - (a.changed || a.at) > 60 * DAY)) await E.delApp(a);  // jobs nobody wanted
  for (const a of E.apps) if (now - (a.changed || a.at) > 400 * DAY && Object.keys(a.files || {}).length) { a.files = {}; await E.write({['app:' + a.id]: a}); }  // of old applications the text is kept, the PDFs are not
  return E.apps.flatMap(a => Object.values(a.files || {}).map(f => f && f.id)).filter(Boolean); });
E.hook('tick', async now => {
  const busy = new Set(liveTasks().flatMap(t => t.steps).flatMap(s => s.type === 'apply' && s.st ? s.st.todo : []));
  for (const a of E.apps.filter(a => (a.status === 'sending' || a.status === 'preparing') && !busy.has(a.id) && now - (a.changed || 0) > 2 * MIN)) if (a.status === 'sending') { await setApp(a, 'unsure', 'It was cut off while it was being sent. Look for a receipt in your e-mail before you try again.'); tellApps(); } else await setApp(a, 'found', 'It was cut off, and can be started again.');
  for (const a of E.apps.filter(a => ['ready', 'question', 'manual'].includes(a.status) && a.deadline && !a.warned)) { const left = (new Date(a.deadline + 'T23:59') - now) / DAY; if (left > 0 && left < 2) { a.warned = true; await E.saveApp(a); E.tell({key: 'late:' + a.id, kind: 'apps', title: 'Closes ' + (left < 1 ? 'today' : 'tomorrow') + ': ' + who(a), text: 'The application is not sent yet.', appId: a.id}); } else if (left < -1) await setApp(a, 'closed', 'The deadline passed before it was sent.'); }
});

// ---------------------------------------------------------------- how well it fits, and what the person's own yes and no teach
let taste = null;
const tasteNow = () => { if (!taste) { const l = E.likes, y = l.filter(x => x.y).length; taste = {n: l.length}; if (y >= 4 && l.length - y >= 4) { taste.trust = gbxTrust(l); if (taste.trust >= 0.65) taste.machine = gbxTeach(l); } } return taste; };
E.judge = (job, want = {}) => {
  const p = E.profile(), fit = gbxJobFit(job, p, want), T = tasteNow(), why = [...fit.why]; let points = fit.points;
  if (T.machine) { const f = gbxJobFacts(job, p, want), s = gbxScores(T.machine, f), d = Math.max(-30, Math.min(30, Math.round((s[1] - s[0]) * 6 * T.trust))); if (d) { points += d; why.push({n: d, text: (d > 0 ? 'like jobs you said yes to: ' : 'like jobs you said no to: ') + gbxExplain(T.machine, f, d > 0 ? 1 : 0).replace(/^\+\d+: /, '').replace(/ AND NOT /g, ', not ').replace(/ AND /g, ', '), learned: true}); } }
  return {points: Math.max(0, Math.min(100, points)), why: why.sort((a, b) => Math.abs(b.n) - Math.abs(a.n)), stop: fit.stop};
};
E.like = (a, y) => { E.likes = E.likes.filter(l => l.url !== a.url); if (y !== null) E.likes.push({id: newId('l'), url: a.url, title: a.title, company: a.company, f: gbxJobFacts(jobOf(a), E.profile()), y: y ? 1 : 0, at: Date.now()}); a.liked = y === null ? undefined : y ? 1 : 0; taste = null; E.touch('likes'); E.saveApp(a); return E.write({likes: E.likes}); };
E.unlike = id => { const l = E.likes.find(x => x.id === id); E.likes = E.likes.filter(x => x !== l); const a = l && E.apps.find(x => x.url === l.url); if (a) { a.liked = undefined; E.saveApp(a); } taste = null; E.touch('likes'); return E.write({likes: E.likes}); };

// ---------------------------------------------------------------- finding
const SOURCES = [{host: 'arbeidsplassen.nav.no', name: 'NAV', at: 'https://arbeidsplassen.nav.no/stillinger?q={q}'}, {host: 'finn.no', name: 'FINN', at: 'https://www.finn.no/job/search?q={q}'}, {host: 'jobbnorge.no', name: 'Jobbnorge', at: 'https://www.jobbnorge.no/search?term={q}&OrderBy=Published&Period=All'}];
// Where to look: the sites named in the sentence, else those under Controls. In Norway the three above; anywhere else the pages a web search names for the work and
// the place. An address may hold {q} where the search words go.
async function jobSites(t, named, want) {
  const own = named && named.length ? named : [...String(E.set.jobSites || '').split(/[\s,]+/), String(E.mySites && E.mySites().jobs || '')].filter(x => /\./.test(x) || /^https?:/.test(x));
  if (!own.length) { if (want.place ? gbxIsPlace(want.place) : E.land && E.land() === 'no') return SOURCES; const l = await E.webPages(t, [want.q, 'jobs', want.place].filter(Boolean).join(' ')); return Object.assign(l.map(x => ({host: x.host.replace(/^www\./, ''), name: x.host.replace(/^www\./, ''), at: x.href})), {why: l.why}); }
  return own.map(x => { const plain = x.replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, ''), known = SOURCES.find(s => plain.toLowerCase() === s.host || plain.toLowerCase() === s.host.replace(/^arbeidsplassen\./, '')); if (known) return known; const url = /^https?:/.test(x) ? x : 'https://' + x; return {host: hostOf(url).replace(/^www\./, ''), name: hostOf(url).replace(/^www\./, ''), search: !/\{q\}/.test(x) && !/\/./.test(plain), at: url}; });
}
E.readAd = async (t, {looks = 6} = {}) => { let best = null;
  for (let k = 0; k < looks; k++) { await calm(t); await eyes(t); const rs = (await inject({target: {tabId: t.tabId, allFrames: true}, func: () => typeof gbxJobAd === 'function' ? gbxJobAd() : null}, 15000).catch(() => [])).filter(r => r.result && r.result.ok), rate = r => r.result.sure + (r.result.words > 120 ? 3 : 0) + (r.frameId === 0 ? 1 : 0);
    const top = rs.sort((a, b) => rate(b) - rate(a))[0]; if (top) best = {...top.result, foundOn: hostOf(top.result.url), frameId: top.frameId}; if ((best && (best.words > 60 || best.closed)) || k + 1 === looks) break; await sleep(350 + 250 * k); }
  return best || {ok: false, why: 'This page could not be read'}; };
async function cardsOf(t) { let r = null;
  for (let k = 0; k < 6; k++) { await calm(t); const w = await probe(t, {type: 'walls'}); if (w.human) return {ok: false, human: true, why: 'it wants to know that you are human'}; await eyes(t);
    r = await inFrame(t, 0, () => gbxJobCards()).catch(e => ({ok: false, retry: true, why: String(e.message || e)})) || {ok: false, retry: true, why: 'The page did not answer'}; if (r.ok || (r.none && k > 1)) return r; if (k === 3 && w.cookie && !await cookieWall(t)) return {ok: false, why: 'the cookie question was not answered'}; await sleep(400 + 300 * k); }
  return r; }
async function moreCards(t, r) { if (r.next) { await goTo(t, r.next); return true; } if (!r.more) return false; const was = r.n + '|' + r.first; await politely(t, (await chrome.tabs.get(t.tabId)).url); if (!await inFrame(t, 0, () => gbxPressMore())) return false; for (let i = 0; i < 20; i++) { await sleep(300); await calm(t); await eyes(t); const x = await inFrame(t, 0, () => gbxJobCards()).catch(() => null); if (x && x.ok && x.n + '|' + x.first !== was) return true; } return false; }

E.steps.findjobs = async (t, s) => {
  if (await permit(t, 'navigate', s.text) !== true) return {ok: false, stop: true};
  const p = E.profile(), b = p.basics, want = {q: s.q || b.wanted_job || b.current_title || (p.work[0] || {}).title || '', place: s.place || b.wanted_place || '', remote: !!s.remote};
  if (!want.q) return {ok: false, why: 'Say what kind of work to look for, for example \u201cFind jobs as a cook in Bergen\u201d. Or add \u201cwanted job\u201d under Memory'};
  const list = s.list = s.list || await jobSites(t, s.sites, want); if (!list.length) return {ok: false, why: list.why ? 'I could not search the web: ' + list.why : 'I found no website with such jobs. Name one, or put it under Controls, My websites'};
  const st = s.st = s.st || {src: 0, cards: [], i: 0, fresh: [], known: 0, notes: []}, most = Math.min(40, Math.max(12, (s.n || 8) * 2)), q = encodeURIComponent([want.q, want.place].filter(Boolean).join(' ')), show = () => { s.progress = {n: st.i, left: Math.max(0, Math.min(most, st.cards.length) - st.i), skipped: 0, page: 1, max: 0, actions: t.count}; E.changed(); };
  // ---- the lists
  for (; st.src < list.length; st.src++) {
    const src = list[st.src], rest = lim(t).guard.gentle && E.resting(src.host), lost = why => { st.notes.push(src.name + ': ' + why); E.log(t, {t: 'note', text: src.name + ': ' + why + '.'}); }; if (rest) { lost('left alone until ' + clockOf(rest.until) + ', because ' + rest.why); continue; }
    if (t.stopAsked) throw STOP; if (t.paused) await gate(t); let n = 0;
    try {
      if (src.search) { const r = await pursue(t, {type: 'goal', text: 'Search ' + src.host, subs: []}, {goal: 'find', q: want.q, host: src.host, only: true}); if (r.stop) return r; if (!r.ok) { lost(r.why); continue; } } else await goTo(t, src.at.replace('{q}', q));
      for (let page = 1; page <= 3; page++) { const r = await cardsOf(t); if (r.human) { E.refused(src.host, r.why); lost(r.why + ', so I leave it alone for a while'); break; } if (!r.ok) { if (page === 1 && !r.none) lost(r.why); break; }
        for (const c of r.cards) { if (st.cards.some(x => gbxSameJob(x, {...c, url: c.href}))) continue; const old = E.apps.find(a => gbxSameJob(a, {...c, url: c.href})); if (old) { st.known++; continue; } n++;
          st.cards.push({url: c.href, title: c.title, company: c.company, place: c.place, src: st.src, guess: gbxJobFit({title: c.title, company: c.company, place: c.place, text: c.text}, p, want).points}); }
        act(t, {what: 'gather', kind: 'jobs', label: r.cards.length + ' on page ' + page + ' at ' + src.name, rule: ''}); if (n >= most || page === 3 || !await moreCards(t, r)) break; }
    } catch (e) { if (e === STOP) throw e; lost(String(e.message || e)); }
    await E.saveRun(t, true); }
  // ---- the advertisements, the most promising first
  if (!st.sorted) { st.cards.sort((x, y) => y.guess - x.guess); st.sorted = true; }
  for (; st.i < st.cards.length && st.i < most; st.i++) { const c = st.cards[st.i]; if (c.guess < 25) break; if (t.stopAsked) throw STOP; if (t.paused) await gate(t); show();
    try { await goTo(t, c.url); const ad = await E.readAd(t); if (!ad.ok || ad.closed || (ad.deadline && ad.deadline < isoToday())) { E.log(t, {t: 'note', text: 'Left out: ' + c.title + ' (' + (ad.closed ? 'no longer open' : ad.ok ? 'the deadline has passed' : ad.why) + ')'}); continue; }
      const seen = ad.title && gbxNamed(c.title.split(/\s[-\u2013|]\s/)[0], ad.title) ? ad.title : c.title, a = E.addApp({...ad, url: c.url, title: seen, company: ad.company || c.company, place: ad.place || c.place, foundOn: list[c.src].host}), j = E.judge(jobOf(a), want);
      a.fit = j.points; a.why = j.why.slice(0, 6); if (j.stop) await setApp(a, 'skipped', a.why[0] && a.why[0].text); else { await E.saveApp(a); if (!st.fresh.includes(a.id)) st.fresh.push(a.id); } act(t, {what: 'judge', kind: 'job', label: who(a), text: a.fit + ' of 100', rule: a.why.slice(0, 2).map(w => w.text).join('; ')});
    } catch (e) { if (e === STOP) throw e; E.log(t, {t: 'note', text: 'Could not read ' + c.title + ': ' + String(e.message || e)}); }
    await E.saveRun(t); if (PACE[t.mode].gap) await sleep(PACE[t.mode].gap); }
  const all = st.fresh.map(E.app).filter(Boolean).sort((a, b) => b.fit - a.fit), fits = all.filter(a => a.fit >= 40), got = fits.length ? fits : all, best = got.slice(0, s.n || 10), looked = 'I looked at ' + list.map(x => x.name).join(', ') + ' for \u201c' + want.q + '\u201d' + (want.place ? ' in ' + want.place : '') + '.', lines = a => a.fit + '  ' + who(a) + (a.place ? ', ' + a.place : '') + (a.deadline ? '. Closes ' + sayDay(a.deadline) : '') + '\n' + a.why.slice(0, 3).map(w => (w.n > 0 ? '+ ' : '\u2212 ') + w.text).join('\n') + '\n' + a.url;
  if (!st.cards.length && !st.known && st.notes.length === list.length) return {ok: false, why: st.notes.join('. ')};
  t.rows = got.map(a => ({fit: a.fit, title: a.title, company: a.company, place: a.place, closes: a.deadline, address: a.url}));
  if (best.length) t.outputs.push({title: got.length + (got.length === 1 ? ' new job' : ' new jobs') + (got.length > best.length ? ', the best ' + best.length + ' first' : ''), text: best.map(lines).join('\n\n') + '\n\n' + looked + (st.notes.length ? '\n' + st.notes.join('\n') : '') + '\nAll of them are under Jobs.'});
  else { if (!t.steps.some(x => x.type === 'apply')) t.quiet = !!t.plan; t.outputs.push({title: 'No new jobs', text: looked + (st.known ? ' ' + st.known + ' were found before and are under Jobs.' : '') + (st.notes.length ? '\n' + st.notes.join('\n') : '')}); }
  return {ok: true};
};

// One application: is it still open, was it sent before, and then the form (forms.js) until the receipt.
async function applyOne(t, a, o = {}) {
  const say = text => E.log(t, {t: 'note', text: who(a) + ': ' + text}), twin = E.apps.find(x => x !== a && ['sent', 'unsure'].includes(x.status) && gbxSameJob(x, a));
  if (a.status === 'sent') { say('you have applied for this one.'); return a; } if (o.here && a.status === 'closed') { say(a.note); return a; } if (twin) { await setApp(a, 'skipped', 'You applied for the same job ' + sayDay(new Date(twin.sentAt || twin.changed).toISOString().slice(0, 10)) + '.'); say(a.note); return a; }
  if (a.status === 'sending') { const w = await lookForm(t, a, answersFrom(a, null, t), {...freshMem(), started: true, pressed: true}).catch(() => null); await (w && w.see.said ? setApp(a, 'sent', '') : setApp(a, 'unsure', 'It was cut off while it was being sent. Look for a receipt in your e-mail before you try again.')); say(a.status === 'sent' ? 'the page says it was received.' : a.note); return a; }
  await setApp(a, 'preparing', '');
  if (!o.here) { await goTo(t, a.url); const ad = await E.readAd(t);
    if (ad.ok && ad.closed && ad.words > 12) { await setApp(a, 'closed', 'The advertisement is no longer open.'); say(a.note); return a; }
    if (ad.ok && ad.words > 60) { if (ad.text.length > ((a.ad || {}).text || '').length || !a.ad.text) a.ad = trim(ad); for (const k of ['title', 'company', 'place', 'deadline', 'deadlineText']) if (!a[k] && ad[k]) a[k] = ad[k]; await E.saveApp(a); } }
  if (a.deadline && a.deadline < isoToday()) { await setApp(a, 'closed', 'The deadline was ' + sayDay(a.deadline) + '.'); say(a.note); return a; }
  return workForm(t, a, o);
}
E.steps.apply = async (t, s) => {
  if (await permit(t, 'navigate', s.text) !== true) return {ok: false, stop: true}; const st = s.st = s.st || {todo: null, i: 0};
  if (!st.todo) { if (s.for === 'app') st.todo = s.ids.filter(E.app);
    else if (s.for === 'found') { const mine = t.steps.filter(x => x.type === 'findjobs' && x.st).flatMap(x => x.st.fresh), open = E.apps.filter(a => a.status === 'found' && a.liked !== 0 && (!mine.length || mine.includes(a.id)) && !(a.deadline && a.deadline < isoToday())), l = open.filter(a => a.fit >= FITS || a.liked === 1).sort((x, y) => (y.liked === 1) - (x.liked === 1) || y.fit - x.fit).slice(0, s.n || 5); st.todo = l.map(a => a.id);
      if (!l.length) { if (t.plan) t.quiet = true; t.outputs.push({title: 'Nothing to apply for', text: open.length ? 'Of ' + open.length + ' jobs none fits well enough (at least ' + FITS + ' of 100). They are under Jobs, where you can say yes to one yourself.' : 'No new jobs were found.'}); return {ok: true}; } }
    else { if (s.for !== 'page') await goTo(t, s.for); const tab = await chrome.tabs.get(t.tabId); if (!readable(tab.url)) return {ok: false, why: 'Open the page with the job first'}; const ad = await E.readAd(t); if (!ad.ok) return {ok: false, why: ad.why}; const a = E.addApp({...ad, url: ad.url || tab.url, foundOn: s.for === 'page' ? '' : ad.foundOn}); if (!a.fit) { const j = E.judge(jobOf(a)); a.fit = j.points; a.why = j.why.slice(0, 6); } if (['skipped', 'closed', 'failed', 'manual', 'question', 'ready'].includes(a.status)) a.status = 'found'; await E.saveApp(a); st.todo = [a.id]; st.here = true; if (ad.closed && ad.words > 12) await setApp(a, 'closed', 'The advertisement is no longer open.'); } }
  const p = E.profile(); if (!p.basics.full_name || !p.basics.email) return {ok: false, why: 'To apply I need at least your name and your e-mail. Add them under Memory, or give me your CV there'};
  for (; st.i < st.todo.length; st.i++) { const a = E.app(st.todo[st.i]); if (!a) continue; s.progress = {n: st.i, left: st.todo.length - st.i, skipped: 0, page: 1, max: st.todo.length, actions: t.count}; E.changed(); await E.saveRun(t, true);
    try { const r = await applyOne(t, a, {here: st.here && !st.back}); if (r && r.stop) return r; } catch (e) { if (e === STOP) throw e; E.trouble('apply ' + hostOf(a.url), e); await setApp(a, a.status === 'sending' ? 'unsure' : 'failed', String(e.message || e)); } st.back = false; await E.saveRun(t, true); }
  const done = st.todo.map(E.app).filter(Boolean), by = x => done.filter(a => a.status === x), part = (x, title) => by(x).length ? title + '\n' + by(x).map(a => '\u2022 ' + who(a) + (a.note ? '. ' + a.note : x === 'question' ? ': ' + a.asks.slice(0, 3).map(q => q.q).join('; ') : '')).join('\n') : '';
  const text = [part('sent', 'Sent:'), part('ready', 'Ready, waiting for your yes:'), part('question', 'I need an answer from you:'), part('manual', 'For you to finish, with the papers ready:'), part('unsure', 'Not sure it went through:'), part('closed', 'No longer open:'), part('skipped', 'Left out:'), part('failed', 'Did not work:')].filter(Boolean).join('\n\n');
  t.outputs.push({title: by('sent').length ? by('sent').length + (by('sent').length === 1 ? ' application sent' : ' applications sent') : by('ready').length ? by('ready').length + (by('ready').length === 1 ? ' application ready' : ' applications ready') : 'Applications', text: text + (by('ready').length + by('question').length + by('manual').length ? '\n\nThey are under Jobs.' : '')}); if (!here(t)) { tellApps(); }
  return done.length && done.every(a => a.status === 'failed') ? {ok: false, why: done[0].note} : {ok: true};
};
// one message for all that wait, not one for each
function tellApps() {
  const n = x => E.apps.filter(a => a.status === x), r = n('ready'), q = n('question'), u = n('unsure'), m = n('manual').filter(a => Date.now() - a.changed < 3 * DAY), bits = [r.length && r.length + (r.length === 1 ? ' application is ready' : ' applications are ready'), q.length && q.length + (q.length === 1 ? ' needs an answer' : ' need an answer'), u.length && u.length + ' may not have gone through', m.length && m.length + ' for you to finish'].filter(Boolean); if (!bits.length) return;
  E.tell({key: 'apps', kind: 'apps', title: bits.join(', '), text: [...r, ...q, ...u, ...m].slice(0, 12).map(a => '\u2022 ' + who(a) + (a.deadline ? ', closes ' + sayDay(a.deadline) : '')).join('\n')});
}

// ---------------------------------------------------------------- for the panel
E.part('apps', () => E.apps.slice(0, 500).map(a => ({id: a.id, url: a.url, title: a.title, company: a.company, place: a.place, deadline: a.deadline, deadlineText: a.deadlineText, foundOn: a.foundOn, at: a.at, changed: a.changed, status: a.status, note: a.note, fit: a.fit, why: a.why, sentAt: a.sentAt, asks: a.asks, form: a.form, files: a.files, hasLetter: !!a.letter, mail: a.mail, at2: a.at2, liked: a.liked, paperNote: a.paperNote})), true);
E.part('likes', () => ({list: E.likes.map(({f, ...l}) => l), machine: tasteNow().machine ? {trust: taste.trust, rules: taste.machine.clauses.slice(0, 6).map(k => ({yes: k.k === 1, v: k.v, text: [...k.p.map(j => taste.machine.features[j]), ...k.n.map(j => 'not ' + taste.machine.features[j])].join(', ')}))} : null}), true);
const applyTask = (ids, text, o = {}) => { const t = E.create('Apply for the job at ' + E.app(ids[0]).url, {where: 'new', auto: true, name: text, ...o}); t.steps = [{id: newId('s'), type: 'apply', for: 'app', ids, text, src: text, state: 'todo'}]; t.text = text; E.start(t).catch(e => E.trouble('apply', e)); return t.id; };
const onApp = f => async (id, ...x) => { const a = E.app(id); return a ? f(a, ...x) : null; };
Object.assign(API, {
  appYes: onApp(a => { E.like(a, 1); return applyTask([a.id], 'Apply: ' + who(a).slice(0, 60)); }), appNo: onApp(async a => { E.like(a, 0); a.yes = null; await setApp(a, 'skipped', 'You said no.'); return true; }), appLike: onApp((a, y) => E.like(a, y).then(() => true)),
  appSend: onApp(async a => { if (a.status !== 'ready') return null; a.yes = {at: Date.now(), form: a.form}; await E.saveApp(a); return applyTask([a.id], 'Send: ' + who(a).slice(0, 60)); }), async appSendAll() { const l = E.apps.filter(a => a.status === 'ready'); for (const a of l) { a.yes = {at: Date.now(), form: a.form}; await E.saveApp(a); } return l.length ? applyTask(l.map(a => a.id), 'Send ' + l.length + ' applications') : null; },
  appAnswer: onApp(async (a, list) => { await E.takeAnswers(a, list); if (a.asks.length) return null; await setApp(a, 'found', ''); return applyTask([a.id], 'Go on: ' + who(a).slice(0, 60)); }), appHelp: onApp(a => { a.status = 'found'; return applyTask([a.id], 'Together: ' + who(a).slice(0, 60), {auto: false, interactive: true, mode: E.set.mode}); }),
  appDone: onApp(async a => { await setApp(a, 'sent', 'You sent it yourself.'); return true; }), appState: onApp(async (a, status) => { if (!['sent', 'interview', 'offer', 'rejected', 'found', 'skipped'].includes(status)) return false; await setApp(a, status, ''); return true; }), appDelete: onApp(async a => { await E.delApp(a); return true; }),
  appLetter: onApp(async (a, text) => { a.letter = String(text).slice(0, 12000); delete a.files.letter; const f = await E.makeLetter(jobOf(a), {text: a.letter}); a.files.letter = await E.keepFile(f); const i = a.form.findIndex(r => r.v === a.shownLetter); if (i >= 0) a.form[i].v = a.letter; await E.saveApp(a); return true; }),
  appPapers: onApp(async a => { const t = {beat: 0, log: [], count: 0}, c = answersFrom(a); for (const k of ['cv', 'letter']) if (c.has[k]) { delete a.files[k]; const f = k === 'cv' ? await E.cvFor(c.job) : await E.makeLetter(c.job); a.files[k] = await E.keepFile(f); if (k === 'letter') a.letter = f.text; } await E.saveApp(a); return true; }),
  appDetail: onApp(a => ({text: (a.ad || {}).text || '', letter: a.letter || (E.profile().basics.full_name ? answersFrom(a).letter : ''), history: a.history, receipt: a.receipt || '', salary: (a.ad || {}).salary || '', contact: (a.ad || {}).contact || ''})),
  appsCsv() { return E.csv({rows: E.apps.map(a => ({title: a.title, company: a.company, place: a.place, status: a.status, sent: a.sentAt ? new Date(a.sentAt).toISOString().slice(0, 10) : '', closes: a.deadline, fit: a.fit, address: a.url}))}); }, unlike(id) { return E.unlike(id); },
});
