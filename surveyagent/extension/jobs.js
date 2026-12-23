// Finding work and applying for it. The jobs, what is known about each and how far each application has come are in E.apps; what the
// person said yes and no to is in E.likes, and a small Tsetlin Machine learns their taste from it, on this computer (core/learn.js).
//   findjobs   looks through the job sites, reads the advertisements, judges each one and keeps those that are new
//   apply      carries an application from the advertisement to the receipt, or to a card that waits for the person's yes
//   fillform   fills in the form in front with what is true for this person; sending it is left to them
// Nothing is sent twice: an application is written down as "sending" before the button is pressed, and one that was cut off there is
// never sent again by itself. Nothing is sent without a yes, unless the person has switched that question off in the permissions.
const DAY = 24 * HOUR, FITS = 55, EYES = ['core/form.js', 'core/places.js', 'core/jobad.js'], WAIT_FOR_PERSON = 15 * MIN;
Object.assign(E, {apps: [], likes: []});
Object.assign(E.set, {capDay: 10, jobSites: '', ...E.set});
Object.assign(CAT_OF, {findjobs: 'navigate', apply: 'navigate', fillform: 'interact'});
const isoToday = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const who = a => [a.title, a.company].filter(Boolean).join(', ') || a.url, sayDay = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', {day: 'numeric', month: 'long', ...(y === new Date().getFullYear() ? {} : {year: 'numeric'})}); };

// ---------------------------------------------------------------- the list of applications: one record each, so that years of them cost nothing to save
E.app = id => E.apps.find(a => a.id === id) || null;
E.saveApp = a => { a.changed = Date.now(); E.touch('apps'); return E.write({['app:' + a.id]: a, appIds: E.apps.map(x => x.id)}); };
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
const SOURCES = [{host: 'arbeidsplassen.nav.no', name: 'NAV', url: q => 'https://arbeidsplassen.nav.no/stillinger?q=' + q}, {host: 'finn.no', name: 'FINN', url: q => 'https://www.finn.no/job/search?q=' + q}, {host: 'jobbnorge.no', name: 'Jobbnorge', url: q => 'https://www.jobbnorge.no/search?term=' + q + '&OrderBy=Published&Period=All'}];
// Where to look: the sites named in the sentence, else those in Settings, else the three above. An address may hold {q} where the search words go.
function jobSites(named) {
  const own = named && named.length ? named : String(E.set.jobSites || '').split(/[\s,]+/).filter(x => /\./.test(x) || /^https?:/.test(x)); if (!own.length) return SOURCES;
  return own.map(x => { const plain = x.replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, ''), known = SOURCES.find(s => plain.toLowerCase() === s.host || plain.toLowerCase() === s.host.replace(/^arbeidsplassen\./, '')); if (known) return known; const url = /^https?:/.test(x) ? x : 'https://' + x; return {host: hostOf(url).replace(/^www\./, ''), name: hostOf(url).replace(/^www\./, ''), search: !/\{q\}/.test(x) && !/\/./.test(plain), url: q => url.replace('{q}', q)}; });
}
async function eyes(t) {
  const has = () => typeof globalThis.gbxForm === 'function' && typeof globalThis.gbxJobAd === 'function'; let res;
  try { res = await inject({target: {tabId: t.tabId, allFrames: true}, func: has}, 8000); } catch (e) { res = await inject({target: {tabId: t.tabId}, func: has}); }
  for (const r of res) if (r.result === false) await inject({target: {tabId: t.tabId, frameIds: [r.frameId]}, files: EYES}).catch(() => {});
}
const inFrame = async (t, frameId, func, args = []) => { t.beat = Date.now(); const [r] = await inject({target: {tabId: t.tabId, frameIds: [frameId || 0]}, func, args}, 30000); return r && r.result; };
// the advertisement on the page in front; it may stand in a frame of its own
E.readAd = async t => { let best = null;
  for (let k = 0; k < 6; k++) { await calm(t); await eyes(t); const rs = (await inject({target: {tabId: t.tabId, allFrames: true}, func: () => typeof gbxJobAd === 'function' ? gbxJobAd() : null}, 15000).catch(() => [])).filter(r => r.result && r.result.ok), rate = r => r.result.sure + (r.result.words > 120 ? 3 : 0) + (r.frameId === 0 ? 1 : 0);
    const top = rs.sort((a, b) => rate(b) - rate(a))[0]; if (top) best = {...top.result, foundOn: hostOf(top.result.url), frameId: top.frameId}; if (best && (best.words > 60 || best.closed)) break; await sleep(350 + 250 * k); }
  return best || {ok: false, why: 'This page could not be read'}; };
async function cardsOf(t) { let r = null;
  for (let k = 0; k < 6; k++) { await calm(t); const w = await probe(t, {type: 'walls'}); if (w.human) return {ok: false, human: true, why: 'it wants to know that you are human'}; await eyes(t);
    r = await inFrame(t, 0, () => gbxJobCards()).catch(e => ({ok: false, retry: true, why: String(e.message || e)})) || {ok: false, retry: true, why: 'The page did not answer'}; if (r.ok || (r.none && k > 1)) return r; if (k === 3 && w.cookie && !await cookieWall(t)) return {ok: false, why: 'the cookie question was not answered'}; await sleep(400 + 300 * k); }
  return r; }
async function moreCards(t, r) { if (r.next) { await goTo(t, r.next); return true; } if (!r.more) return false; const was = r.n + '|' + r.first; await politely((await chrome.tabs.get(t.tabId)).url); if (!await inFrame(t, 0, () => gbxPressMore())) return false; for (let i = 0; i < 20; i++) { await sleep(300); await calm(t); await eyes(t); const x = await inFrame(t, 0, () => gbxJobCards()).catch(() => null); if (x && x.ok && x.n + '|' + x.first !== was) return true; } return false; }

E.steps.findjobs = async (t, s) => {
  if (await permit(t, 'navigate', s.text) !== true) return {ok: false, stop: true};
  const p = E.profile(), b = p.basics, want = {q: s.q || b.wanted_job || b.current_title || (p.work[0] || {}).title || '', place: s.place || b.wanted_place || '', remote: !!s.remote}, list = jobSites(s.sites);
  if (!want.q) return {ok: false, why: 'Say what kind of work to look for, for example \u201cFind jobs as a cook in Bergen\u201d. Or add \u201cwanted job\u201d under Memory'};
  const st = s.st = s.st || {src: 0, cards: [], i: 0, fresh: [], known: 0, notes: []}, most = Math.min(40, Math.max(12, (s.n || 8) * 2)), q = encodeURIComponent([want.q, want.place].filter(Boolean).join(' ')), show = () => { s.progress = {n: st.i, left: Math.max(0, Math.min(most, st.cards.length) - st.i), skipped: 0, page: 1, max: 0, actions: t.count}; E.changed(); };
  // ---- the lists
  for (; st.src < list.length; st.src++) {
    const src = list[st.src], rest = E.resting(src.host), lost = why => { st.notes.push(src.name + ': ' + why); E.log(t, {t: 'note', text: src.name + ': ' + why + '.'}); }; if (rest) { lost('left alone until ' + clockOf(rest.until) + ', because ' + rest.why); continue; }
    if (t.stopAsked) throw STOP; if (t.paused) await gate(t); let n = 0;
    try {
      if (src.search) { const r = await pursue(t, {type: 'goal', text: 'Search ' + src.host, subs: []}, {goal: 'find', q: want.q, host: src.host, only: true}); if (r.stop) return r; if (!r.ok) { lost(r.why); continue; } } else await goTo(t, src.url(q));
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
  const got = st.fresh.map(E.app).filter(Boolean).sort((a, b) => b.fit - a.fit), best = got.slice(0, s.n || 10), looked = 'I looked at ' + list.map(x => x.name).join(', ') + ' for \u201c' + want.q + '\u201d' + (want.place ? ' in ' + want.place : '') + '.', lines = a => a.fit + '  ' + who(a) + (a.place ? ', ' + a.place : '') + (a.deadline ? '. Closes ' + sayDay(a.deadline) : '') + '\n' + a.why.slice(0, 3).map(w => (w.n > 0 ? '+ ' : '\u2212 ') + w.text).join('\n') + '\n' + a.url;
  if (!st.cards.length && !st.known && st.notes.length === list.length) return {ok: false, why: st.notes.join('. ')};
  t.rows = got.map(a => ({fit: a.fit, title: a.title, company: a.company, place: a.place, closes: a.deadline, address: a.url}));
  if (best.length) t.outputs.push({title: got.length + (got.length === 1 ? ' new job' : ' new jobs') + (got.length > best.length ? ', the best ' + best.length + ' first' : ''), text: best.map(lines).join('\n\n') + '\n\n' + looked + (st.notes.length ? '\n' + st.notes.join('\n') : '') + '\nAll of them are under Jobs.'});
  else { if (!t.steps.some(x => x.type === 'apply')) t.quiet = !!t.plan; t.outputs.push({title: 'No new jobs', text: looked + (st.known ? ' ' + st.known + ' were found before and are under Jobs.' : '') + (st.notes.length ? '\n' + st.notes.join('\n') : '')}); }
  return {ok: true};
};

// ---------------------------------------------------------------- a form: what it asks for, and what is true for this person
const IDLE = new Set(['search', 'honeypot', 'consent_marketing', 'captcha', 'other']), PAPERS = new Set(['cv_file', 'letter_file', 'letter_text', 'cv_text']), NAMES = new Set(['first_name', 'last_name', 'full_name']);
const BASIC = new Set(['first_name', 'last_name', 'middle_name', 'full_name', 'email', 'phone', 'address', 'postcode', 'city', 'region', 'country', 'birthdate', 'gender', 'nationality', 'linkedin', 'github', 'website', 'salary_expectation', 'start_date', 'notice_period', 'relocation', 'remote_preference', 'employment_type', 'drivers_license']);
const freshMem = () => ({did: {}, fail: {}, waits: 0, pressed: false, presses: 0, put: new Map(), up: new Set(), first: new Map(), lists: new Map(), before: new Set(), place: '', sig: '', pending: null, fixed: 0, rec: new Map()});
// Everything the answers are made from: the background, what the person has answered for this job, and the papers.
function answersFrom(a, ad) {
  const p = E.profile(), job = a ? jobOf(a) : ad && ad.ok ? ad : null, parts = {}; for (const g of (a && a.given) || []) if (BASIC.has(g.key)) p.basics[g.key] = g.a; p.answers = [...((a && a.given) || []), ...p.answers];
  const {lang} = gbxWriteIn(p, job, E.set.letterLang), own = E.set.cvUse === 'own' && E.docs.some(d => d.kind === 'cv'), able = !!p.basics.full_name && !!(p.work.length || p.education.length || p.skills.length);
  const letter = a && a.letter ? a.letter : job && able ? gbxLetter(p, job, {lang, parts}) : ''; if (a && a.letter && able) gbxLetter(p, job, {lang, parts});
  return {p, job, letter, fit: parts.fit || '', cvText: gbxCvMissing(p).length ? '' : gbxCvText(job ? gbxTailor(p, job) : p, lang), has: {cv: own || !gbxCvMissing(p).length, letter: !!letter, diploma: E.docs.some(d => d.kind === 'diploma')}, today: new Date()};
}
const fitsAccept = (accept, f) => { const l = String(accept || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean), ext = '.' + f.name.split('.').pop().toLowerCase(); return !l.length || l.some(x => x === ext || x === f.type || x === '*/*' || (x.endsWith('/*') && f.type.startsWith(x.slice(0, -1)))); };
// The papers of one application are made once and kept with it: what the person looked at is what is sent.
async function paperOf(t, a, c, kind) {
  if (kind === 'diploma') { const out = []; for (const d of E.docs.filter(d => d.kind === 'diploma')) out.push({name: d.name, type: d.type, b64: await E.docData(d.id)}); return out; }
  const have = a && a.files[kind]; if (have) { const f = await E.fileData(have.id); if (f) return [f]; }
  const f = kind === 'cv' ? await E.cvFor(c.job) : await E.makeLetter(c.job || {title: '', company: '', text: ''}, {text: c.letter || undefined}); if (a) { a.files[kind] = await E.keepFile(f); if (kind === 'letter') a.letter = f.text; if (f.note) a.paperNote = f.note; await E.saveApp(a); } act(t, {what: 'write', kind: kind === 'cv' ? 'CV' : 'letter', label: f.name, rule: ''}); return [f];
}
// a list the page draws itself has to be opened before its choices can be read
async function readLists(t, frameId, fields, mem) {
  for (const f of fields) { if (f.kind !== 'combo') continue; if (mem.lists.has(f.key)) { if (mem.lists.get(f.key)) f.options = mem.lists.get(f.key); continue; } if ((f.options && f.options.length) || f.value) continue; mem.lists.set(f.key, null);
    const r = await inFrame(t, frameId, k => gbxDrop(k), [f.key]).catch(() => null); if (!r || !r.ok) continue; let o = []; for (let i = 0; i < 5 && !o.length; i++) { await sleep(100 + 90 * i); o = await inFrame(t, frameId, k => gbxChoices(k), [f.key]).catch(() => []) || []; }
    await inFrame(t, frameId, k => gbxCloseDrop(k), [f.key]).catch(() => {}); if (o.length) { f.options = o; mem.lists.set(f.key, o); } }
}
async function pickFrom(t, frameId, f, a) {
  const want = [].concat(a.value).filter(Boolean); let seen = [], said = [];
  for (const v of want) { let hit = ''; const look = async typed => { const r = await inFrame(t, frameId, (k, x) => gbxDrop(k, x), [f.key, typed]); if (!r || !r.ok) return; for (let i = 0; i < 8 && !hit; i++) { await sleep(110 + 60 * i); seen = await inFrame(t, frameId, k => gbxChoices(k), [f.key]) || []; hit = seen.length ? gbxPick(seen, [v, ...(a.search || [])]) : ''; if (seen.length && !hit && i > 2) break; } };
    await look(null); if (!hit) for (const x of [...new Set([v, ...(a.search || [])])].slice(0, 3)) { await look(String(x)); if (hit) break; }
    if (!hit) { await inFrame(t, frameId, k => gbxCloseDrop(k), [f.key]).catch(() => {}); if (!seen.length && f.type === 'text') { const r = await inFrame(t, frameId, (k, x) => gbxPut(k, x), [f.key, String(v)]); return r && r.ok ? r : {ok: false, why: 'the list did not open'}; } return {ok: false, why: 'no choice fits \u201c' + v + '\u201d', options: seen.slice(0, 60)}; }
    const r = await inFrame(t, frameId, (k, x) => gbxChooseNow(k, x), [f.key, hit]); if (!r || !r.ok) return r || {ok: false}; said.push(hit); await sleep(90); }
  return {ok: true, value: said.join(', ')};
}
const shownAs = v => typeof v === 'boolean' ? (v ? 'ticked' : 'not ticked') : [].concat(v).join(', ');
async function putOne(t, w, x, a, c, mem) {
  const {f} = x, ans = x.a, q = ans.q || f.name || f.kind, text = shownAs(ans.value); t.beat = Date.now(); let r;
  if (PACE[t.mode].glide) { const at = await inFrame(t, w.frameId, k => gbxSpotOf(k), [f.key]).catch(() => null); if (at && at.ok) await cursor(t, {at, frameId: w.frameId, entry: {what: ans.do === 'put' ? 'type' : 'set'}}, PACE[t.mode].glide); }
  if (ans.do === 'file') { let l = []; for (const k of [].concat(ans.value)) { try { l.push(...await paperOf(t, a, c, k)); } catch (e) { mem.fail.attach = (mem.fail.attach || 0) + 1; return {ok: false, why: String(e.message || e)}; } } const no = l.filter(y => !fitsAccept(f.accept, y)); l = l.filter(y => !no.includes(y)); if (!f.multiple) l = l.slice(0, 1); if (!l.length) r = {ok: false, why: 'the page takes only ' + f.accept + ' here'}; else r = await inFrame(t, w.frameId, (k, y) => gbxPutFile(k, y), [f.key, l]); if (r && r.ok) { [].concat(ans.value).forEach(k => mem.up.add(k)); r.files = l.map(y => y.name); r.value = r.files.join(', '); } }
  else r = f.kind === 'combo' ? await pickFrom(t, w.frameId, f, ans) : await inFrame(t, w.frameId, (k, v) => gbxPut(k, v), [f.key, ans.value]);
  r = r || {ok: false, why: 'the page did not answer'}; const s = JSON.stringify(x.base === undefined ? ans.value : x.base), was = mem.put.get(f.key) || mem.put.get('was|' + f.key);
  mem.put.set(f.key, {s, n: x.again ? (was ? was.n : 0) + 1 : 0, times: (was ? was.times || 0 : 0) + 1, born: w.form.born, files: r.files, press: mem.presses, bad: r.ok ? 0 : ((was && was.bad) || 0) + 1, why: r.why || r.invalid || '', options: r.options});
  if (r.ok) { act(t, {what: ans.do === 'file' ? 'attach' : ans.do === 'tick' ? 'tick' : ans.do === 'choose' ? 'choose' : 'type', kind: 'field', label: q.slice(0, 90), text: (ans.do === 'file' ? r.value : f.kind === 'combo' ? r.value : text).slice(0, 160), rule: ans.rule || '', note: ans.from ? 'From ' + ans.from : ''}); mem.rec.set(q + '|' + f.kind, {q, v: String(ans.do === 'file' || f.kind === 'combo' ? r.value : text).slice(0, 5000), from: ans.from || '', kind: ans.do, ...(ans.consent ? {consent: true} : {})}); }
  else E.log(t, {t: 'note', text: '\u201c' + q.slice(0, 80) + '\u201d did not take the answer: ' + (r.why || 'it changed it to \u201c' + (r.value || '') + '\u201d')});
  if (PACE[t.mode].gap) await sleep(PACE[t.mode].gap); else if (ans.do !== 'put') await sleep(60); return r;
}

// Look at the page as one stage of an application: the facts for the planner, and what each of its steps would work on.
async function lookForm(t, a, c, mem) {
  const tab = await settle(t.tabId); if (!readable(tab.url)) return {see: {loading: true}, url: tab.url}; await eyes(t);
  const rs = (await inject({target: {tabId: t.tabId, allFrames: true}, func: () => typeof gbxForm === 'function' ? {form: gbxForm(), way: gbxWayToApply()} : null}, 15000).catch(() => [])).filter(r => r.result && r.result.form && r.result.form.ok).map(r => ({...r.result, frameId: r.frameId}));
  const obs = await callPage(t, {type: 'observe'}, {}).catch(() => []), top = obs.find(r => r.frameId === 0) || {};
  for (const r of rs) { r.keys = r.form.fields.map((f, i) => gbxFieldKey(f, r.form.fields, i).key); r.rate = r.keys.filter(k => !IDLE.has(k)).length + (r.keys.some(k => PAPERS.has(k)) ? 10 : 0) + (r.frameId === 0 ? 0.5 : 0) + (r.form.dialog ? 3 : 0) + (r.form.done ? 6 : 0); }
  const main = rs.sort((x, y) => y.rate - x.rate)[0]; if (!main) return {see: {loading: true}, url: tab.url}; const form = main.form, keys = main.keys, wayR = [main, ...rs].find(r => r.way), way = wayR ? {...wayR.way, frameId: wayR.frameId} : null, b = gbxApplyButtons(form);
  // is this a stage of the application, or a page that only talks about it? A box for a newsletter beside an "Apply" button is no form.
  const real = form.fields.filter((f, i) => !IDLE.has(keys[i])), papers = keys.some(k => PAPERS.has(k)), person_ = keys.includes('email') && keys.some(k => NAMES.has(k)), fresh = mem.started ? real.filter(f => !mem.adKeys || !mem.adKeys.has(f.key)) : [];
  let isForm = papers || (person_ && (real.length > 2 || !way)) || !!mem.any && form.fields.length > 0, adLike = false; if (!isForm && mem.started && !form.done) { if (way) { const ad = await inFrame(t, way.frameId, () => gbxJobAd()).catch(() => null); adLike = !!ad && ad.sure >= 4 && ad.words > 120; } isForm = fresh.length > 0 ? !(way && adLike) : (!!b.next || !!b.send) && !(way && (adLike || !/submit|send|lever/i.test(way.text || ''))); }
  const place = [tab.url.split('#')[0].split('?')[0], form.dialog ? 'd' : '', form.step ? form.step.n : '', isForm ? (form.heads[0] || '') : ''].join('|'), sig = place + '|' + form.fields.slice(0, 8).map(f => f.key).join('~') + '|' + form.heads.slice(0, 2).join('~');
  const errs = form.errors.filter(e => !mem.before.has(e)), gone = !real.length && !form.fields.length && !b.next && !b.send, said = (form.done && (mem.pressed || (!!mem.started && !real.length))) || (form.soft && gone && !!mem.started && (mem.pressed || mem.presses > 0) && !errs.length);
  if (mem.pressed && sig !== mem.sig && isForm && real.length && !form.done && !form.fields.some(f => f.error)) { mem.pressed = false; E.log(t, {t: 'note', text: 'There is more to fill in after that button.'}); }  // it was not the last button after all
  if (place !== mem.place) { Object.assign(mem, {did: {}, fail: {}, waits: 0, put: new Map(), up: new Set(), first: new Map(), lists: new Map(), place}); } let moving = false;
  if (mem.pending) { if (sig !== mem.pending.sig || t.tabId !== mem.pending.tab || form.fields.some(f => f.error) || errs.length) { if (sig !== mem.pending.sig) { mem.did = {}; mem.fail = {}; mem.waits = 0; mem.up = new Set(); } mem.pending = null; } else if (Date.now() < mem.pending.until || tab.status !== 'complete') moving = true; else { mem.fail[mem.pending.what] = (mem.fail[mem.pending.what] || 0) + 1; mem.pending = null; } } mem.sig = sig;
  for (const f of form.fields) if (!mem.first.has(f.key)) mem.first.set(f.key, f.value || '');
  const w = {form, keys, frameId: main.frameId, b, way, sig, isForm, known: [], files: [], unknown: [], person: [], url: tab.url, errs};
  if (isForm && !moving && !mem.pressed) {
    const use = form.fields.filter((f, i) => !mem.adKeys || !mem.adKeys.has(f.key) || papers || person_ || mem.any); await readLists(t, main.frameId, use, mem);
    // what the site itself read out of the CV is looked at like an empty field: what Memory says is surer
    const parsed = new Set(use.filter(f => f.value && f.value !== true && mem.up.size && !mem.first.get(f.key) && !mem.put.has(f.key) && !['check', 'file'].includes(f.kind)).map(f => f.key)), asked = use.map(f => parsed.has(f.key) ? {...f, value: ''} : f);
    const lang = gbxLang(asked.map(f => f.label).join(' ') + ' ' + form.said.slice(0, 400)), out = gbxAnswers(asked, {...c, lang});
    // a page that was loaded anew may have lost what was in it: that is put in again
    for (const f of use) { const put = mem.put.get(f.key); if (put && put.born !== form.born && !f.value && put.times < 5 && !(put.files && put.files.some(n => form.said.includes(n)))) { mem.put.delete(f.key); if (put.files) mem.up = new Set(); mem.put.set('was|' + f.key, put); } }
    out.forEach((x, i) => { const f = use[i], put = mem.put.get(f.key), base = JSON.stringify(x.value), late = put && put.press < mem.presses, card = more => ({f, q: x.q || f.label || f.name || 'A field without a name', key: x.key, kind: f.kind, type: f.type || '', options: (x.kind === 'file' ? [] : f.options || (put && put.options) || []).slice(0, 60), why: x.why || '', hint: x.hint || '', error: f.error || '', max: f.max || 0, ...more});
      if (x.do === 'person') { if (!(x.key === 'captcha' && f.value)) w.person.push(card()); return; }
      if (x.do === 'ask') { if (parsed.has(f.key)) { mem.rec.set(x.q + '|' + f.kind, {q: x.q, v: String(f.value), from: 'what the site read in your CV', kind: 'put'}); return; } if (f.value && f.kind !== 'check' && !f.error) return; w.unknown.push(card()); return; }
      if (x.do === 'leave') { if (f.error && f.need) w.unknown.push(card({why: 'The page did not accept it'})); return; }
      if (x.do === 'file') { if ([].concat(x.value).every(k => mem.up.has(k)) || (put && !put.bad)) { if (f.error && late && put.times < 3) w.files.push({f, a: x}); else if (f.error && late && f.need) w.person.push(card({why: 'The page did not take the file: ' + f.error})); return; } if (put && put.bad > 1) { (f.need ? w.person : []).push(card({why: put.why})); return; } w.files.push({f, a: x}); return; }
      if (put && put.s === base && !put.bad) { if (!f.error || !late) return; const other = gbxOtherForms(x.key, x.value, f)[put.n]; if (other !== undefined && put.n < 5) w.known.push({f, a: {...x, value: other}, base: x.value, again: true}); else if (f.need || f.error) w.unknown.push(card({why: 'The page did not accept \u201c' + shownAs(x.value) + '\u201d'})); return; }
      if (put && put.bad > 1) { if (f.need) w.unknown.push(card({why: put.why, options: put.options || f.options || []})); return; }
      const held = f.kind === 'check' ? f.value === x.value : f.kind === 'checks' ? [].concat(x.value).every(v => String(f.value).includes(v)) : !!f.value && String(f.value).trim() === String(x.value).trim() && !f.preset; if (held && !f.error) { mem.put.set(f.key, {s: base, n: 0, press: mem.presses, bad: 0}); if (x.do !== 'leave') mem.rec.set(x.q + '|' + f.kind, {q: x.q, v: shownAs(x.value), from: x.from, kind: x.do}); return; }
      w.known.push({f, a: x}); }); }
  const host = hostOf(tab.url), login = form.password && !papers && !(form.fields.length > 7), one = way && !way.href && !isForm && !mem.did.open_apply && (/1.?click|one.?click|with (?:my|your|saved) (?:profile|cv|resume)|ett klikk/i.test(way.text || '') || (rs.some(r => r.form.inside) && /\bsend (?:inn )?(?:din )?s\u00f8knad\b|submit (?:my |your )?application|easy apply|enkel s\u00f8knad/i.test(way.text || ''))), guest = b.guest && !real.some(f => !['password', 'email', 'username'].includes(keys[form.fields.indexOf(f)])) ? b.guest : null; if (guest) w.guest = guest; if (one) w.one = true;
  const since = mem.presses > mem.fixed, human = rs.some(r => r.form.human) || obs.some(r => r.verify);
  w.see = {form: (isForm || !!one) && !guest, way: guest ? 'button' : isForm || one ? '' : way ? (way.mail ? 'mail' : 'button') : '', closed: false, already: form.before && !mem.pressed, said, cookies: !!top.cookie_wall && !t.wallsDone, popup: !!top.popup && !form.dialog && !isForm, human: human && !isForm && !said, login: login && !guest, has_login: login && !!E.factFor('password', host) && (t.grid.credentials === 'allow' || (t.interactive && seenPanels())),
    known: w.known.length > 0, files: w.files.length > 0, unknown: w.unknown.length > 0, person: w.person.length > 0 || (human && isForm), errors: since && (errs.length > 0 || form.fields.some(f => f.error)), next: isForm && !!b.next, send: (isForm && !!b.send) || !!one, confirm: mem.pressed && !!b.confirm, loading: moving || tab.status !== 'complete' || (form.busy && !said) || (form.text < 40 && !form.fields.length)};
  if (human && isForm && !w.person.length) w.person.push({q: 'A check that you are human', key: 'captcha', why: 'only you can answer it'}); if (mem.pressed && w.see.errors) { mem.pressed = false; mem.refused = true; }
  return w;
}
async function pressOn(t, frameId, b, o = {}) {
  const was = (await chrome.tabs.get(t.tabId)).url, tabWas = t.tabId; let r = null, at = await inFrame(t, frameId, k => gbxSpotOf(k), [b.key]).catch(() => null);
  if (at && at.ok && PACE[t.mode].glide) await cursor(t, {at, frameId, entry: {what: 'click'}}, PACE[t.mode].glide);
  await inject({target: {tabId: t.tabId, frameIds: [frameId || 0]}, world: 'MAIN', func: () => { window.confirm = () => true; window.alert = () => {}; }}).catch(() => {});  // a message box of the page would stop everything; the person has already said yes
  if (!frameId && at && at.ok && !at.newTab && await realOn(t)) { at = await inFrame(t, 0, k => gbxSpotOf(k), [b.key]); if (at && at.ok) { await realMouse(t.tabId, at.x, at.y); r = {ok: true, by: 'mouse'}; } }
  const byScript = !r; if (byScript) await keepOpens(t, frameId);
  if (!r) r = await inFrame(t, frameId, k => gbxPressIn(k), [b.key]).catch(e => /frame|tab|navigat|removed/i.test(String(e.message)) ? {ok: true} : {ok: false, why: String(e.message || e)}); if (!r || !r.ok) return r || {ok: false, why: 'The button did not answer'};
  if (r.openTab) await ownTab(t, r.openTab, !t.auto && t.mode !== 'fast'); else if (byScript && t.tabId === tabWas) await openKept(t, frameId); act(t, {what: 'click', kind: 'button', label: b.text, rule: o.rule || '', by: r.by}); await calm(t, t.tabId === tabWas ? was : undefined).catch(() => {}); return r;
}
// a page with a half filled form asks "Leave this page?"; the agent leaves without being asked
const leaveFreely = t => inject({target: {tabId: t.tabId, allFrames: true}, world: 'MAIN', func: () => { window.onbeforeunload = null; addEventListener('beforeunload', e => { e.stopImmediatePropagation(); delete e.returnValue; }, true); }}, 4000).catch(() => {});
// A question with a card of its own in the panel. Nobody there in time: undefined, and the work goes on without an answer.
async function askCard(t, card, ms = WAIT_FOR_PERSON) {
  t.status = 'needs-you'; overlay(t, 'waiting', 'Tsetlin agent has a question'); const said = await new Promise(res => { const timer = setTimeout(() => t.choice && t.choice.done(undefined), ms); t.choice = {...card, done: v => { clearTimeout(timer); t.choice = null; res(v); }}; E.changed(); });
  t.status = 'running'; E.changed(); if (t.stopAsked) throw STOP; return said;
}
const cards = l => l.map(({f, ...x}) => x), recOf = mem => [...mem.rec.values()], here = t => t.interactive && seenPanels();
E.takeAnswers = (a, list) => { for (const x of list || []) { const v = Array.isArray(x.a) ? x.a.join('; ') : String(x.a == null ? '' : x.a).trim(); if (!v) continue; a.given = [...(a.given || []).filter(g => g.q !== x.q), {q: x.q, a: v, key: x.key || ''}]; if (x.keep) { if (BASIC.has(x.key)) E.addFact({key: x.key.replace(/_/g, ' '), value: v}); else E.addAnswer(x.q, v); } } a.asks = (a.asks || []).filter(q => !a.given.some(g => g.q === q.q)); return E.saveApp(a); };

// ---------------------------------------------------------------- one application, from the advertisement to the receipt
const sentToday = () => E.apps.filter(a => a.sentAt && a.byAgent && new Date(a.sentAt).toDateString() === new Date().toDateString()).length;
async function applyOne(t, a, o = {}) {
  const say = text => E.log(t, {t: 'note', text: who(a) + ': ' + text}), twin = E.apps.find(x => x !== a && ['sent', 'unsure'].includes(x.status) && gbxSameJob(x, a));
  if (a.status === 'sent') { say('you have applied for this one.'); return a; } if (o.here && a.status === 'closed') { say(a.note); return a; } if (twin) { await setApp(a, 'skipped', 'You applied for the same job ' + sayDay(new Date(twin.sentAt || twin.changed).toISOString().slice(0, 10)) + '.'); say(a.note); return a; }
  if (a.status === 'sending') { const c = answersFrom(a), w = await lookForm(t, a, c, {...freshMem(), started: true, pressed: true}).catch(() => null); await (w && w.see.said ? setApp(a, 'sent', '') : setApp(a, 'unsure', 'It was cut off while it was being sent. Look for a receipt in your e-mail before you try again.')); say(a.status === 'sent' ? 'the page says it was received.' : a.note); return a; }
  const mem = freshMem(), yes = a.yes; await setApp(a, 'preparing', '');
  if (!o.here) { await goTo(t, a.url); const ad = await E.readAd(t);
    if (ad.ok && ad.closed && ad.words > 12) { await setApp(a, 'closed', 'The advertisement is no longer open.'); say(a.note); return a; }
    if (ad.ok && ad.words > 60) { if (ad.text.length > ((a.ad || {}).text || '').length || !a.ad.text) a.ad = trim(ad); for (const k of ['title', 'company', 'place', 'deadline', 'deadlineText']) if (!a[k] && ad[k]) a[k] = ad[k]; await E.saveApp(a); } }
  if (a.deadline && a.deadline < isoToday()) { await setApp(a, 'closed', 'The deadline was ' + sayDay(a.deadline) + '.'); say(a.note); return a; }
  let c = answersFrom(a), till = Date.now() + 15 * MIN, was = ''; const finish = async (status, note, more = {}) => { Object.assign(a, {form: recOf(mem).length ? recOf(mem) : a.form, ...more}); a.yes = null; await setApp(a, status, note); say(({sent: 'sent.', unsure: note, ready: 'ready, and waiting for your yes.', question: a.asks.length + (a.asks.length === 1 ? ' question' : ' questions') + ' for you.', manual: note, closed: note, skipped: note, failed: note})[status] || note); await leaveFreely(t); return a; };
  const papers = async () => { for (const k of ['cv', 'letter']) if (c.has[k]) await paperOf(t, a, c, k).catch(e => say(String(e.message || e))); };
  const forYou = async why => { await papers(); return finish('manual', why, {at2: (await chrome.tabs.get(t.tabId)).url}); };
  for (let n = 0; n < 170; n++) {
    if (t.stopAsked) { a.yes = yes; await setApp(a, 'found', 'Stopped before it was sent.'); throw STOP; } if (t.paused) await gate(t); if (Date.now() > till) return forYou('This application takes longer than it should, so it is left for you.');
    const w = await lookForm(t, a, c, mem), rec = recOf(mem), changed = yes ? rec.filter(r => r.kind !== 'file' && !(yes.form || []).some(x => x.q === r.q && x.v === r.v)) : [];
    w.see.may = yes ? !changed.length : t.grid.submit === 'allow' || t.allowed.has('submit') ? sentToday() < E.set.capDay : t.grid.submit === 'ask' && here(t) && !mem.later;
    const facts = gbxApplyFacts(w.see, mem), next = gbxApplyNext(facts, w.see, mem), k = next.action, ok = x => { mem.did[k] = (mem.did[k] || 0) + 1; mem.waits = 0; return x; }, bad = why => { mem.fail[k] = (mem.fail[k] || 0) + 1; if (why) say(why); };
    if (k !== 'wait' && k + w.sig !== was) { was = k + w.sig; E.log(t, {t: 'step', text: who(a).slice(0, 60) + ': ' + gbxApplySay(k), rule: next.rule, facts: facts.join(', ')}); }
    if (k === 'wait') { if (!mem.pending && w.see.loading !== true) mem.waits++; else if (!mem.pending) { mem.slow = (mem.slow || 0) + 1; if (mem.slow > 25) mem.waits++; } await sleep([300, 500, 800, 1300, 2000, 3000, 3500][Math.min(6, mem.waits)]); continue; } mem.slow = 0;
    if (k === 'cookies') { const r = await cookieWall({...t, auto: true, get choice() { return t.choice; }, set choice(v) { t.choice = v; }}).catch(e => { if (e === STOP) throw e; return false; }); t.wallsDone = true; if (r) ok(); else bad(); continue; }
    if (k === 'close_popup') { const r = await pageStep(t, {type: 'closepopup', text: 'Close what is in the way'}, {timeout: 0.6}); if (r.stop) return r; if (r.ok) ok(); else bad(); continue; }
    if (k === 'log_in') { const r = await login(t); if (r.stop) return forYou('It wants you to log in at ' + hostOf(w.url) + ' first.'); if (r.ok) { ok(); await calm(t); mem.pending = {what: 'log_in', sig: w.sig, tab: t.tabId, until: Date.now() + 6000}; } else bad(r.why); continue; }
    if (k === 'open_apply') { mem.adKeys = new Set(w.form.fields.map(f => f.key)); mem.started = true; const tabWas = t.tabId; mem.pending = {what: k, sig: w.sig, tab: tabWas, until: Date.now() + 6000}; ok();
      if (w.guest) { const r = await pressOn(t, w.frameId, w.guest, {rule: next.rule}); if (!r.ok) bad(r.why); }
      else if (w.way.href) { await politely(w.way.href); await visit(t, w.way.href); act(t, {what: 'click', kind: 'link', label: w.way.text, rule: next.rule}); await calm(t); }
      else { act(t, {what: 'click', kind: 'button', label: w.way.text, rule: next.rule}); await keepOpens(t, w.way.frameId); if (!await inFrame(t, w.way.frameId, () => gbxPressApply()).catch(() => true)) bad('The button to apply was gone'); else if (t.tabId === tabWas) await openKept(t, w.way.frameId); await calm(t); for (let i = 0; i < 8 && t.tabId === tabWas && (await chrome.tabs.get(t.tabId)).url === w.url; i++) await sleep(60); } continue; }
    if (k === 'attach' || k === 'fill') { mem.started = true; for (const x of k === 'attach' ? w.files : w.known) { if (t.stopAsked) break; await putOne(t, w, x, a, c, mem); if (k === 'attach') { await sleep(250); for (let i = 0; i < 40; i++) { const b = await inFrame(t, w.frameId, () => !!document.querySelector('[role=progressbar],progress,[class*=uploading i],[class*=spinner i]') && [...document.querySelectorAll('[role=progressbar],progress,[class*=uploading i],[class*=spinner i]')].some(e => e.getBoundingClientRect().width > 3 && e.getBoundingClientRect().height > 3)).catch(() => false); if (!b) break; await sleep(300); } } } mem.did[k] = (mem.did[k] || 0) + 1; mem.waits = 0; if (mem.did[k] > 14) mem.fail[k] = 2; await calm(t); await E.saveApp(a); continue; }
    if (k === 'fix') { for (const f of w.form.fields.filter(f => f.error && f.value && f.value !== true && !['select', 'radio', 'checks', 'combo', 'file'].includes(f.kind)).slice(0, 12)) await inFrame(t, w.frameId, (y, v) => gbxPut(y, v), [f.key, f.value]).catch(() => {}); mem.did.fix = (mem.did.fix || 0) + 1; mem.fixed = mem.did.fix < 3 ? mem.presses : 0; say('The page said: ' + (w.errs[0] || (w.form.fields.find(f => f.error) || {}).error || 'something is not right')); continue; }
    if (k === 'ask_answers') { const asks = cards(w.unknown); if (!asks.length) asks.push({q: 'The page says: ' + (w.errs[0] || 'something is not right'), key: '', kind: 'text', type: '', options: [], why: 'I could not put it right myself'});
      if (here(t)) { const r = await askCard(t, {title: asks.length === 1 ? 'One question I cannot answer for you' : asks.length + ' questions I cannot answer for you', about: who(a), fields: asks, options: ['Go on', 'Keep it for later', 'Not this job']}); till = Date.now() + 15 * MIN;
        if (r === 'Not this job') { E.like(a, 0); return finish('skipped', 'You said no.'); } if (r && r.answers && r.answers.some(x => String(x.a || '').trim())) { await E.takeAnswers(a, r.answers); c = answersFrom(a); mem.put = new Map(); mem.fixed = mem.presses; ok(); continue; } }
      return finish('question', '', {asks}); }
    if (k === 'ask_person') { const x = w.person[0], why = w.see.human || (x && x.key === 'captcha') ? 'the site wants to know that you are human' : w.see.login ? 'the site wants you to log in or make an account of your own' : x ? (x.why || 'only you can fill this in') + ': \u201c' + x.q.slice(0, 80) + '\u201d' : w.errs[0] ? 'the page says \u201c' + w.errs[0].slice(0, 140) + '\u201d' : 'the page is one I do not understand';
      if (here(t)) { if (w.see.form && !w.see.login) await leaveNothingBehind(t, a, mem); await chrome.tabs.update(t.tabId, {active: true}).catch(() => {}); const r = await askCard(t, {title: 'I need you for this: ' + why, about: who(a), detail: 'Do it on the page, then press Continue. ' + (w.see.form ? 'Everything I know is filled in. If you send it yourself, press \u201cI sent it\u201d.' : ''), options: ['Continue', 'I sent it', 'Leave it']}); till = Date.now() + 15 * MIN;
        if (r === 'I sent it') return finish('sent', 'You sent it yourself.'); if (r === 'Continue') { mem.fail = {}; mem.waits = 0; mem.asked = (mem.asked || 0) + 1; mem.fixed = mem.presses; mem.started = true; if (mem.asked < 6) continue; } }
      return forYou(why[0].toUpperCase() + why.slice(1) + '.'); }
    if (k === 'next') { mem.before = new Set(w.form.errors); mem.presses++; mem.pending = {what: k, sig: w.sig, tab: t.tabId, until: Date.now() + 5000}; const r = await pressOn(t, w.frameId, w.b.next, {rule: next.rule}); if (r.ok) ok(); else { mem.pending = null; bad(r.why); } await E.saveApp(a); continue; }
    if (k === 'put_aside') return finish('ready', yes && changed.length ? 'The form has changed since you looked: ' + changed.slice(0, 3).map(r => r.q).join(', ') + '. Look at it once more.' : t.grid.submit === 'allow' ? 'The limit of ' + E.set.capDay + ' applications a day is reached.' : '');
    if (k === 'send') {
      if (!yes && !mem.agreed && t.grid.submit !== 'allow' && !t.allowed.has('submit')) { await leaveNothingBehind(t, a, mem); const r = await askCard(t, {title: 'Send this application?', about: who(a), sheet: rec, files: a.files, options: ['Send it', 'Keep it for later', 'Not this job']}); till = Date.now() + 15 * MIN;
        if (r === 'Not this job') { E.like(a, 0); return finish('skipped', 'You said no.'); } if (r === 'Send it') { mem.agreed = JSON.stringify(rec.map(x => [x.q, x.v])); continue; } mem.later = true; continue; }
      if (mem.agreed && mem.agreed !== JSON.stringify(rec.map(x => [x.q, x.v]))) { mem.agreed = ''; continue; }  // something changed while the person was reading: they are asked again
      a.form = rec; a.byAgent = true; await setApp(a, 'sending', ''); await E.saveRun(t, true); mem.before = new Set(w.form.errors); mem.presses++;
      if (w.one) { act(t, {what: 'click', kind: 'button', label: w.way.text, rule: next.rule}); await inFrame(t, w.way.frameId, () => gbxPressApply()).catch(() => {}); await calm(t); } else { const r = await pressOn(t, w.frameId, w.b.send, {rule: next.rule}); if (!r.ok) { await setApp(a, 'preparing', ''); bad(r.why); continue; } }
      mem.pressed = true; mem.waits = 0; mem.did.send = 1; continue; }
    if (k === 'confirm') { const r = await pressOn(t, w.frameId, w.b.confirm, {rule: next.rule}); if (r.ok) ok(); else bad(r.why); mem.waits = 0; continue; }
    if (k === 'hand_over') { const m = w.way && w.way.mail ? {to: w.way.mail, subject: w.way.subject || (gbxLang((a.ad || {}).text || '') === 'no' ? 'S\u00f8knad: ' : 'Application: ') + a.title} : null; await papers(); return finish('manual', m ? 'They want it by e-mail, to ' + m.to + '. The letter and the CV are ready.' : 'I found no form to apply with on this page. The letter and the CV are ready.', {mail: m, at2: w.url}); }
    if (k === 'done') { if (yes || mem.agreed) E.like(a, 1); a.receipt = (w.form ? w.form.said : '').slice(0, 400); return finish(w.see.said || w.see.already ? 'sent' : 'unsure', w.see.already ? 'The site says you had applied before.' : w.see.said ? '' : 'The button was pressed, but the page gave no receipt. Look in your e-mail before you try again.'); }
    if (k === 'give_up') return finish('closed', 'The advertisement is no longer open.');
  }
  return forYou('I went in circles on this page, so it is left for you.');
}
// before the person looks at a page that is filled in: the files are there and the record is saved
const leaveNothingBehind = async (t, a, mem) => { a.form = recOf(mem); await E.saveApp(a); };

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

// ---------------------------------------------------------------- the form in front, whatever it is for
E.steps.fillform = async (t, s) => {
  if (await permit(t, 'interact', s.text) !== true) return {ok: false, stop: true}; const tab = await chrome.tabs.get(t.tabId); if (!readable(tab.url)) return {ok: false, why: 'Open the page with the form first'};
  if (!E.facts.some(f => !f.secret)) return {ok: false, why: 'I know nothing about you yet. Add your name, e-mail and so on under Memory, or give me your CV there'};
  const ad = await E.readAd(t).catch(() => null), job = ad && ad.ok && ad.sure >= 4 ? ad : null, a = null, c = answersFrom(null, job), mem = {...freshMem(), any: true, started: true}; let w = null, n = 0;
  for (let k = 0; k < 12; k++) { if (t.stopAsked) throw STOP; if (t.paused) await gate(t); w = await lookForm(t, a, c, mem); if ((w.see.loading || !w.form.fields.length) && k < 6) { await sleep(400); continue; } if (!w.form || !w.form.fields.length) return {ok: false, why: 'There is no form on this page'}; const l = [...w.files, ...w.known]; if (!l.length) break; for (const x of l) { if (t.stopAsked) throw STOP; const r = await putOne(t, w, x, a, c, mem); if (r.ok) n++; } await calm(t); }
  const rec = recOf(mem), left = [...w.unknown, ...w.person]; t.outputs.push({title: n ? 'Filled in ' + rec.length + (rec.length === 1 ? ' field' : ' fields') : 'Nothing I could fill in', text: (rec.length ? rec.map(r => '\u2022 ' + r.q + ': ' + r.v.slice(0, 160)).join('\n') : 'Memory holds nothing that this form asks for.') + (left.length ? '\n\nLeft for you:\n' + left.map(x => '\u2022 ' + x.q + (x.why ? ' (' + x.why + ')' : '')).join('\n') : '') + '\n\nI have not sent it. Look it over, then send it yourself, or tell me to.'});
  return {ok: true};
};

// ---------------------------------------------------------------- for the panel
E.part('apps', () => E.apps.slice(0, 500).map(a => ({id: a.id, url: a.url, title: a.title, company: a.company, place: a.place, deadline: a.deadline, deadlineText: a.deadlineText, foundOn: a.foundOn, at: a.at, changed: a.changed, status: a.status, note: a.note, fit: a.fit, why: a.why, sentAt: a.sentAt, asks: a.asks, form: a.form, files: a.files, hasLetter: !!a.letter, mail: a.mail, at2: a.at2, liked: a.liked, paperNote: a.paperNote})), true);
E.part('likes', () => ({list: E.likes.map(({f, ...l}) => l), machine: tasteNow().machine ? {trust: taste.trust, rules: taste.machine.clauses.slice(0, 6).map(k => ({yes: k.k === 1, v: k.v, text: [...k.p.map(j => taste.machine.features[j]), ...k.n.map(j => 'not ' + taste.machine.features[j])].join(', ')}))} : null}), true);
const applyTask = (ids, text, o = {}) => { const t = E.create('Apply for the job at ' + E.app(ids[0]).url, {where: 'new', auto: true, name: text, cookies: E.set.cookies === 'ask' ? 'reject' : E.set.cookies, ...o}); t.steps = [{id: newId('s'), type: 'apply', for: 'app', ids, text, src: text, state: 'todo'}]; t.text = text; E.start(t).catch(e => E.trouble('apply', e)); return t.id; };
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
