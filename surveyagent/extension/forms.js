// Any form, from its first field to the receipt: writing to somebody, signing up, ordering, booking, applying. It looks at the page as one
// stage of the work, lets the planner (core/apply.js) choose the next step, does it, and looks again, page after page, until the page says
// that it was received or until something only the person can do. What a field asks for is read by core/fields.js, what is true for this
// person comes from core/answers.js, and what may be done without asking is said by the limits (limits.js).
//   E.steps.fillform   the form in front             workForm(t, a, o)   the same with a record: an application (jobs.js) or a plain form
const EYES = ['core/bring.js', 'core/form.js', 'core/places.js', 'core/jobad.js'], WAIT_FOR_PERSON = 15 * MIN;  // among many forms, a question waits this long before the next one is taken up
async function eyes(t) {
  const has = () => typeof globalThis.gbxForm === 'function' && typeof globalThis.gbxJobAd === 'function'; let res;
  try { res = await inject({target: {tabId: t.tabId, allFrames: true}, func: has}, 8000); } catch (e) { res = await inject({target: {tabId: t.tabId}, func: has}); }
  for (const r of res) if (r.result === false) await inject({target: {tabId: t.tabId, frameIds: [r.frameId]}, files: EYES}).catch(() => {});
}
const inFrame = async (t, frameId, func, args = []) => { t.beat = Date.now(); const [r] = await inject({target: {tabId: t.tabId, frameIds: [frameId || 0]}, func, args}, 30000); return r && r.result; };
// the advertisement on the page in front; it may stand in a frame of its own
const IDLE = new Set(['search', 'honeypot', 'consent_marketing', 'captcha', 'other']), PAPERS = new Set(['cv_file', 'letter_file', 'letter_text', 'cv_text']), NAMES = new Set(['first_name', 'last_name', 'full_name']);
const BASIC = new Set(['first_name', 'last_name', 'middle_name', 'full_name', 'email', 'phone', 'address', 'postcode', 'city', 'region', 'country', 'birthdate', 'gender', 'nationality', 'linkedin', 'github', 'website', 'salary_expectation', 'start_date', 'notice_period', 'relocation', 'remote_preference', 'employment_type', 'drivers_license']);
const freshMem = () => ({did: {}, fail: {}, waits: 0, pressed: false, presses: 0, put: new Map(), up: new Set(), first: new Map(), lists: new Map(), before: new Set(), place: '', sig: '', pending: null, fixed: 0, rec: new Map()});
// Everything the answers are made from: the background, what the person has answered for this job, and the papers.

// ---------------------------------------------------------------- what is true for this person, and what goes into a field
// numbers and passwords the person typed for one form alone: they live as long as the worker does and are written nowhere
const PRIV = new WeakMap();
// Everything the answers are made from: the background, what the person has answered for this form, the papers, and what the limits allow.
function answersFrom(a, ad, t) {
  const p = E.profile(), job = a && !a.temp ? jobOf(a) : ad && ad.ok ? ad : null, parts = {}, secret = {}; for (const g of (a && a.given) || []) if (BASIC.has(g.key)) p.basics[g.key] = g.a; p.answers = [...((a && a.given) || []), ...p.answers];
  for (const f of E.facts) { const k = f.kind ? '' : gbxPrivate(f.key); if (k && k !== 'password' && f.value) secret[k] = f.value; }
  const {lang} = gbxWriteIn(p, job, E.set.letterLang), own = E.set.cvUse === 'own' && E.docs.some(d => d.kind === 'cv'), able = !!p.basics.full_name && !!(p.work.length || p.education.length || p.skills.length);
  const letter = a && a.letter ? a.letter : job && able ? gbxLetter(p, job, {lang, parts}) : ''; if (a && a.letter && able) gbxLetter(p, job, {lang, parts});
  return {p, job, wants: a && a.wants, told: null, letter, fit: parts.fit || '', cvText: gbxCvMissing(p).length ? '' : gbxCvText(job ? gbxTailor(p, job) : p, lang), has: {cv: own || !gbxCvMissing(p).length, letter: !!letter, diploma: E.docs.some(d => d.kind === 'diploma')}, today: new Date(), rules: t && typeof standing === 'function' ? standing(t).filter(r => ['answer', 'skip', 'prefer'].includes(r.type)) : [],
    numbers: (t ? lim(t) : E.set).guard.numbers, private: {...secret, ...((a && PRIV.get(a)) || {})}};
}
// A form in another language is read in English as far as the dictionary reaches; what goes into it is put back into its own words.
const inEnglish = (form, langs) => { if (!langs.some(l => l !== 'en' && l !== 'no')) return form; const en = s => gbxEnglish(s, langs);
  return {...form, heads: form.heads.map(en), fields: form.fields.map(f => ({...f, own: f.label, their: f.options, label: en(f.label), help: en(f.help), place: en(f.place), section: en(f.section), options: f.options && f.options.map(en)})), buttons: form.buttons.map(b => ({...b, own: b.text, text: en(b.text)}))}; };
// "Fill in the form. The start date is 3 May 2027.": what the order says is laid onto all fields at once (core/deed.js), in English,
// whatever the languages of the order and of the page are. Three boxes for one date are one field here.
// What was read in English goes back into the words the order was written in: "Nachricht: Ich komme am Freitag" is written as it stands there.
const PAIR_ = /(?:^|[\n.;,!?\u3002\uff0c\uff1b\u3001\uff01\uff1f]\s*)([^\n.;,:!?\u3002\uff0c\uff1b\u3001\uff1a\uff01\uff1f]{1,40}?)\s*[:\uff1a](?!\d\d|\/\/)\s*([^\n:\uff1a]+?)(?=\s*(?:$|\n|[;\uff1b]|[.!?](?:\s|$)|[\u3002\uff01\uff1f]|[,\uff0c\u3001]\s*[^\n.;,:\uff1a\u3002\uff0c]{1,40}[:\uff1a]))/gu, pairsIn = s => [...String(s || '').matchAll(PAIR_)].map(m => m[2].trim());
function ownWords(t, v, back = t.back) { if (!back || typeof v !== 'string' || !/\p{L}/u.test(v)) return v;
  // "Label: words" on both sides: the words behind the same label, as they stand there
  const there = pairsIn(back.en), mine = pairsIn(back.own), k = there.length === mine.length ? there.findIndex(x => x.toLowerCase() === v.trim().toLowerCase()) : -1; if (k >= 0) return mine[k];
  let o = String(back.f(v) || '').trim(); const i = back.own.indexOf(o), m = i > 0 ? /[:\uff1a]\s*([^\s:\uff1a.!?][^:\uff1a.!?\n]{0,39})$/u.exec(back.own.slice(0, i)) : null; if (m) o = m[1] + o; return o || v; }
async function toldOf(said, fields, langs, now = new Date(), t = {}) {
  const out = new Map(); if (!said || !globalThis.gbxFill || !/\S\s+\S/.test(said)) return out; const lang = langs.find(l => l !== 'en') || 'en', view = [], of = []; let text = said, back = t.back;
  try { const b = await E.bridge(said, lang); if (b && b.back && !back) back = {f: b.back, own: said, en: b.text}; if (b) text = b.text.replace(/(?<!\p{L})(start|end|birth|due|arrival|departure|first|last|delivery|entry|exit) day(?!\p{L})/giu, '$1 date'); if (lang !== 'en') await E.book(lang); } catch (e) { E.trouble('told', e); }
  const en = s => { s = String(s || ''); if (!s || lang === 'en') return s; const w = gbxEnglish(s, langs); return w !== s || !globalThis.gbxToEnglish ? w : gbxToEnglish(s, lang) || s; };
  for (const f of fields) { const name = f.own || f.label || '', whole = f.part ? name.replace(/\s*:\s*[^:]*$/, '') : '', last = view[view.length - 1]; if (f.part && last && last.whole === whole && !last.parts.includes(f.part)) { last.parts.push(f.part); of[of.length - 1].push(f); continue; }
    const opts = f.part ? null : (f.their || f.options || []).map(en); view.push({...f, label: en(f.part ? whole : name), help: en(f.help), place: f.part ? '' : en(f.place), options: opts && opts.length ? opts : undefined, kind: f.part ? 'text' : f.kind, type: f.part ? 'text' : f.type, value: '', whole, parts: f.part ? [f.part] : []}); of.push([f]); }
  try { for (const x of gbxFill(text, view, {langs: ['en'], now})) { const i = view.indexOf(x.f); if (i < 0 || !(x.s >= (x.kind === 'option' ? 0.5 : 0.66)) || x.v === undefined) continue; const iso = x.kind === 'date' ? x.iso || (gbxDays(String(x.v), ['en'], now)[0] || {}).iso || '' : '', k = view[i].options ? view[i].options.indexOf(x.v) : -1; if (view[i].parts.length && !iso) continue;
    for (const f of of[i]) if (!out.has(f.key)) out.set(f.key, {v: k >= 0 ? (f.options || [])[k] : iso || x.kind === 'option' ? x.v : ownWords(t, x.v, back), s: x.s, kind: x.kind, iso}); }
    // "keep it private", "a season ticket": choices that are said in passing
    if (globalThis.gbxPicksIn) for (const p of gbxPicksIn(text, view.filter((f, i) => !of[i].some(x => out.has(x.key))), {langs: ['en'], page: []})) { const i = view.indexOf(p.f), k = i >= 0 && view[i].options && p.v !== undefined ? view[i].options.indexOf(p.v) : -1; if (k >= 0) for (const f of of[i]) if (!out.has(f.key)) out.set(f.key, {v: (f.options || [])[k], s: 0.8, kind: 'option', iso: ''}); } } catch (e) { E.trouble('told', e); }
  return out; }
const theirs = (f, v) => Array.isArray(v) ? v.map(x => theirs(f, x)) : f.their && f.options && f.options.includes(v) ? f.their[f.options.indexOf(v)] : v;
// An account of one's own on a site: the login that is saved for it, or a new one with a password nobody has to think of.
function accountFor(host, c, form) {
  const have = E.factFor('password', host), user = E.factFor(['username', 'email'], host), mail = c.p.basics.email || ''; if (have) return {password: have.value, username: user ? user.value : mail};
  const asks = form.fields.filter(f => f.type === 'password'), pick = s => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length], sets = [, , '23456789'], limits_ = asks.map(f => f.max).filter(n => n > 5);
  return {password: gbxPassword({host, max: Math.min(20, ...limits_), min: Math.max(0, ...asks.map(f => f.min || 0)), rules: (asks.find(f => f.rules) || {}).rules || ''}), username: mail || (c.p.basics.full_name || 'user').toLowerCase().replace(/[^a-z0-9]+/g, '.') + pick(sets[2]) + pick(sets[2]), fresh: true};
}
const fitsAccept = (accept, f) => { const l = String(accept || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean), ext = '.' + f.name.split('.').pop().toLowerCase(); return !l.length || l.some(x => x === ext || x === f.type || x === '*/*' || (x.endsWith('/*') && f.type.startsWith(x.slice(0, -1)))); };
// The papers of one application are made once and kept with it: what the person looked at is what is sent.
async function paperOf(t, a, c, kind) {
  if (kind === 'diploma') { const out = []; for (const d of E.docs.filter(d => d.kind === 'diploma')) out.push({name: d.name, type: d.type, b64: await E.docData(d.id)}); return out; }
  const have = a && a.files[kind]; if (have) { const f = await E.fileData(have.id); if (f) return [f]; }
  const f = kind === 'cv' ? await E.cvFor(c.job) : await E.makeLetter(c.job || {title: '', company: '', text: ''}, {text: c.letter || undefined}); if (a) { a.files[kind] = await E.keepFile(f); if (kind === 'letter') a.letter = f.text; if (f.note) a.paperNote = f.note; await E.saveApp(a); } act(t, {what: 'write', kind: kind === 'cv' ? 'CV' : 'letter', label: f.name, rule: ''}); return [f];
}
// a list the page draws itself has to be opened before its choices can be read
const atKey = f => f.at || f.key, atFrame = (f, frameId) => f.frame === undefined ? frameId : f.frame;
async function readLists(t, frameId, fields, mem, langs) {
  for (const f of fields) { if (f.kind !== 'combo') continue; const know = l => { f.their = l; f.options = l.map(x => gbxEnglish(x, langs)); }; if (mem.lists.has(f.key)) { if (mem.lists.get(f.key)) know(mem.lists.get(f.key)); continue; } if ((f.options && f.options.length) || f.value) continue; mem.lists.set(f.key, null);
    const fr = atFrame(f, frameId), r = await inFrame(t, fr, k => gbxDrop(k), [atKey(f)]).catch(() => null); if (!r || !r.ok) continue; let o = []; for (let i = 0; i < 5 && !o.length; i++) { await sleep(100 + 90 * i); o = await inFrame(t, fr, k => gbxChoices(k), [atKey(f)]).catch(() => []) || []; }
    await inFrame(t, fr, k => gbxCloseDrop(k), [atKey(f)]).catch(() => {}); if (o.length) { know(o); mem.lists.set(f.key, o); } }
}
async function pickFrom(t, frameId, f, a, langs = []) {
  const want = [].concat(a.value).filter(Boolean), key = atKey(f); let seen = [], said = [];
  for (const v of want) { let hit = ''; const look = async typed => { const r = await inFrame(t, frameId, (k, x) => gbxDrop(k, x), [key, typed]); if (!r || !r.ok) return; for (let i = 0; i < 8 && !hit; i++) { await sleep(110 + 60 * i); seen = await inFrame(t, frameId, k => gbxChoices(k), [key]) || []; const en = seen.map(x => gbxEnglish(x, langs)), h = seen.length ? gbxPick(en, [v, ...(a.search || [])]) || gbxPick(seen, [theirs(f, v), v]) || gbxChoose(en, {role: '', type: 'quote', value: String(v)}, langs, f.label || '') : ''; hit = h ? (en.includes(h) ? seen[en.indexOf(h)] : h) : ''; if (seen.length && !hit && i > 2) break; } };
    await look(null); if (!hit) for (const x of [...new Set([theirs(f, v), v, ...(a.search || [])])].slice(0, 3)) { await look(String(x)); if (hit) break; }
    if (!hit) { await inFrame(t, frameId, k => gbxCloseDrop(k), [key]).catch(() => {}); if (!seen.length && f.type === 'text') { const r = await inFrame(t, frameId, (k, x) => gbxPut(k, x), [key, String(v)]); return r && r.ok ? r : {ok: false, why: 'the list did not open'}; } return {ok: false, why: 'no choice fits \u201c' + v + '\u201d', options: seen.slice(0, 60)}; }
    const r = await inFrame(t, frameId, (k, x) => gbxChooseNow(k, x), [key, hit]); if (!r || !r.ok) return r || {ok: false}; said.push(hit); await sleep(90); }
  return {ok: true, value: said.join(', ')};
}
const HIDE = '\u2022\u2022\u2022\u2022\u2022\u2022', shownAs = v => typeof v === 'boolean' ? (v ? 'ticked' : 'not ticked') : [].concat(v).join(', ');
async function putOne(t, w, x, a, c, mem) {
  const {f} = x, ans = x.a, q = f.own || ans.q || f.name || f.kind, frameId = atFrame(f, w.frameId), key = atKey(f), text = ans.private ? HIDE : shownAs(theirs(f, ans.value)); t.beat = Date.now(); let r;
  if (PACE[t.mode].glide) { const at = await inFrame(t, frameId, k => gbxSpotOf(k), [key]).catch(() => null); if (at && at.ok) await cursor(t, {at, frameId, entry: {what: ans.do === 'put' ? 'type' : 'set'}}, PACE[t.mode].glide); }
  if (ans.do === 'file') { let l = []; for (const k of [].concat(ans.value)) { try { l.push(...await paperOf(t, a, c, k)); } catch (e) { mem.fail.attach = (mem.fail.attach || 0) + 1; return {ok: false, why: String(e.message || e)}; } } const no = l.filter(y => !fitsAccept(f.accept, y)); l = l.filter(y => !no.includes(y)); if (!f.multiple) l = l.slice(0, 1); if (!l.length) r = {ok: false, why: 'the page takes only ' + f.accept + ' here'}; else r = await inFrame(t, frameId, (k, y) => gbxPutFile(k, y), [key, l]); if (r && r.ok) { [].concat(ans.value).forEach(k => mem.up.add(k)); r.files = l.map(y => y.name); r.value = r.files.join(', '); } }
  else r = f.kind === 'combo' ? await pickFrom(t, frameId, f, ans, w.langs) : await inFrame(t, frameId, (k, v) => gbxPut(k, v), [key, theirs(f, ans.value)]);
  // "Type a tag and press Enter": each word is ended with the key the field asks for
  if (r && r.ok && f.kind === 'text' && /(?<!\p{L})(?:press|hit|push|then|and|trykk|dr\u00fccken?|appuyez|pulsa|premi|druk)\s+(?:sur\s+|p\u00e5\s+|op\s+)?(?:the\s+)?(?:enter|return|eingabe(?:taste)?|entr\u00e9e|intro|invio)(?!\p{L})/iu.test([f.place, f.help].filter(Boolean).join(' '))) { const l = String(theirs(f, ans.value)).split(/\s*,\s*/).filter(Boolean), real = await realOn(t).catch(() => false); for (let i = 0; i < l.length; i++) { if (l.length > 1) await inFrame(t, frameId, (k, v) => gbxPut(k, v), [key, l[i]]); await inFrame(t, frameId, (k, sham) => { const e = globalThis.gbxFieldEl && gbxFieldEl(k); if (!e) return false; if (document.activeElement !== e) e.focus({preventScroll: true}); if (sham) for (const type of ['keydown', 'keypress', 'keyup']) e.dispatchEvent(new KeyboardEvent(type, {key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true})); return true; }, [key, !real]).catch(() => null); if (real) await realKey(t.tabId, 'Enter').catch(() => {}); await sleep(40); } r = {ok: true, value: l.join(', ')}; (mem.ended = mem.ended || new Set()).add(f.place || f.help || ''); }
  r = r || {ok: false, why: 'the page did not answer'}; const s = JSON.stringify(x.base === undefined ? ans.value : x.base), was = mem.put.get(f.key) || mem.put.get('was|' + f.key);
  mem.put.set(f.key, {s, n: x.again ? (was ? was.n : 0) + 1 : 0, times: (was ? was.times || 0 : 0) + 1, born: w.form.born, files: r.files, press: mem.presses, bad: r.ok ? 0 : ((was && was.bad) || 0) + 1, why: r.why || r.invalid || '', options: r.options});
  const got = ans.do === 'file' || (f.kind === 'combo' && !ans.private) ? r.value : text;
  if (r.ok) { act(t, {what: ans.do === 'file' ? 'attach' : ans.do === 'tick' ? 'tick' : ans.do === 'choose' ? 'choose' : 'type', kind: 'field', label: q.slice(0, 90), text: String(got).slice(0, 160), rule: ans.rule || '', note: ans.from ? (ans.guess ? 'This is ' : 'From ') + ans.from : ''}); mem.rec.set(q + '|' + f.kind, {q, v: String(got).slice(0, 5000), from: ans.from || '', kind: ans.do, ...(ans.consent ? {consent: true} : {}), ...(ans.guess ? {guess: true} : {})}); }
  else E.log(t, {t: 'note', text: '\u201c' + q.slice(0, 80) + '\u201d did not take the answer: ' + (r.why || 'it changed it to \u201c' + (ans.private ? HIDE : r.value || '') + '\u201d')});
  if (PACE[t.mode].gap) await sleep(PACE[t.mode].gap); else if (ans.do !== 'put') await sleep(60); return r;
}

const AGAIN = /(?<!\p{L})(?:re-?send|send (?:it |me )?(?:a |the |another )?(?:new |another )?(?:code|again|e-?mail|one)|new code|another code|send (?:p\u00e5 nytt|kode)|ny kode|neuen? code|erneut|renvoyer|nouveau code|reenviar|nuevo c\u00f3digo|invia di nuovo|opnieuw|skicka igen)(?!\p{L})/iu;  // "send me the code again"
const lines = s => String(s || '').split(/\s+[|\u00b7\u2022]\s+|(?<=[.!?\u3002])\s+(?![|\u00b7\u2022]\s)/).map(x => x.trim()).filter(Boolean);
// where a code went: to the phone, where nobody here can read it, or to the mailbox
const PHONED = /(?<!\p{L})(?:sms|text message|texted|by text|your (?:mobile |cell )?(?:phone|mobile|handset)|phone number|tekstmelding|textmeddelande|handynummer|mobilnummer|(?:din|ditt|deinem?|votre|tu) (?:telefo\p{L}*|t\u00e9l\u00e9phone|tel\u00e9fono|mobil\p{L}*|handy))(?!\p{L})/iu, MAILED = /(?<!\p{L})(?:e-?mail|e-?post|inbox|courriel|correo|innboks|mailbox)/iu;
const THANKS = /(?:thank|received|registered|confirmed|successful|on its way|get back to you|be in touch|order (?:number|no)|reference|receipt|all done|(?:has been|have been|was|is now|were) (?:successfully )?(?:sent|placed|made|booked|submitted|created|shared|posted|published|scheduled|cancell?ed|ordered|paid)|welcome|takk(?!\p{L})|mottatt|motteke|registrert|bekreftet|er sendt|kvittering|velkommen|referanse|ordrenummer)/iu;
// Look at the page as one stage of the work: the facts for the planner, and what each of its steps would work on.
// Several forms stand on one page: the one that is meant is the one the instruction speaks of, else the one that asks for most.
function onlyOneForm(form, keys, langs, about) {
  const of = new Map(); form.fields.forEach((f, i) => { if (!IDLE.has(keys[i])) of.set(f.g || 0, [...(of.get(f.g || 0) || []), f]); }); if (of.size < 2) return;
  const say = about ? gbxMeaning(about, langs) : {}, plain = gbxPlain(about || '').split(' ').filter(w => w.length > 3), rate = ([g, l]) => { const words = [...new Set(l.map(f => f.section)), ...form.buttons.filter(b => (b.g || 0) === g && b.submit).map(b => b.text)].join(' . '), m = gbxMeaning(words, langs), low = gbxPlain(words);
    return l.filter(f => !f.value).length + l.length / 4 + (g ? 0.5 : 0) + 20 * Object.keys(say).filter(c => m[c]).length + 20 * plain.filter(w => low.includes(w)).length; };
  const [g] = [...of].sort((x, y) => rate(y) - rate(x))[0], keep = i => (form.fields[i].g || 0) === g || form.fields[i].frame !== undefined; for (let i = form.fields.length - 1; i >= 0; i--) if (!keep(i)) { form.fields.splice(i, 1); keys.splice(i, 1); }
  form.buttons = form.buttons.filter(b => !b.submit || !b.g || b.g === g || !g);
}
const stuckIn = async (t, w) => t.tabId === w.tab ? await inFrame(t, w.frameId, () => { const f = gbxForm(); return f.ok ? f.fields.filter(x => x.held).map(x => ({key: x.key, q: x.label || x.name, why: x.held, value: !!x.value})) : []; }).catch(() => []) || [] : [];
// what the page still wants and nobody has told me
const lacks = w => { const l = [...w.unknown, ...w.left].filter(x => x.f.need || x.f.error).slice(0, 5).map(x => '\u201c' + x.q.replace(/[\s*:?]+$/, '').slice(0, 60) + '\u201d'); return l.length ? 'the page does not go on without ' + l.join(', ') + '. Memory does not hold ' + (l.length === 1 ? 'that' : 'these') + ': add ' + (l.length === 1 ? 'it' : 'them') + ' there, or say ' + (l.length === 1 ? 'it' : 'them') + ' in the order' : ''; };
const insists = l => 'Not sent: the page insists on ' + l.slice(0, 4).map(x => '\u201c' + x.q.slice(0, 60) + '\u201d (' + x.why.replace(/[.\s]+$/, '') + ')').join(', ') + '.';
async function lookForm(t, a, c, mem) {
  const tab = await settle(t.tabId); if (!readable(tab.url)) return {see: {loading: true}, url: tab.url}; await eyes(t); const job = !!a && !a.temp, guard = lim(t).guard;
  const rs = (await inject({target: {tabId: t.tabId, allFrames: true}, func: () => typeof gbxForm === 'function' ? {form: gbxForm(), way: gbxWayToApply(), lang: document.documentElement.lang || ''} : null}, 15000).catch(() => [])).filter(r => r.result && r.result.form && r.result.form.ok).map(r => ({...r.result, frameId: r.frameId}));
  const obs = await callPage(t, {type: 'observe'}, {}).catch(() => []), top = obs.find(r => r.frameId === 0) || {};
  for (const r of rs) { r.langs = langsOf({lang: r.lang, names: [...r.form.buttons.map(b => b.text), ...r.form.fields.map(f => f.label)].filter(x => x && x.length < 40).slice(0, 90)}); r.form = inEnglish(r.form, r.langs);
    r.keys = gbxFieldKeys(r.form.fields).map(k => k.key); r.rate = r.keys.filter(k => !IDLE.has(k)).length + (r.keys.some(k => PAPERS.has(k)) ? 10 : 0) + (r.frameId === 0 ? 0.5 : 0) + (r.form.dialog ? 3 : 0) + (r.form.done ? 6 : 0); }
  const main = rs.sort((x, y) => y.rate - x.rate)[0]; if (!main) return {see: {loading: true}, url: tab.url}; const {form, keys, langs} = main, wayR = job && [main, ...rs].find(r => r.way), way = wayR ? {...wayR.way, frameId: wayR.frameId} : null, b = gbxApplyButtons(form);
  // the fields for a card often stand in frames of their own, one for each
  for (const r of rs) if (r !== main) r.form.fields.forEach((f, i) => { if (r.keys[i] === 'card' && !form.fields.some(y => y.at === f.key && y.frame === r.frameId)) { form.fields.push({...f, at: f.key, key: f.key + '@' + r.frameId, frame: r.frameId, need: true}); keys.push('card'); } });
  // is this a stage of the application, or a page that only talks about it? A box for a newsletter beside an "Apply" button is no form.
  if (mem.held) { for (const f of form.fields) if (f.held && mem.held.includes(f.key) && !f.error) f.error = f.held; }
  if (!job) onlyOneForm(form, keys, langs, a && a.about); if (b.send === null && !b.next || !job) Object.assign(b, gbxFormButtons(form, langs));
  const real = form.fields.filter((f, i) => !IDLE.has(keys[i])), papers = keys.some(k => PAPERS.has(k)), person_ = keys.includes('email') && keys.some(k => NAMES.has(k)), fresh = mem.started ? real.filter(f => !mem.adKeys || !mem.adKeys.has(f.key)) : [];
  let isForm = papers || (person_ && (real.length > 2 || !way)) || !!mem.any && form.fields.length > 0, adLike = false; if (!isForm && mem.started && !form.done && job) { if (way) { const ad = await inFrame(t, way.frameId, () => gbxJobAd()).catch(() => null); adLike = !!ad && ad.sure >= 4 && ad.words > 120; } isForm = fresh.length > 0 ? !(way && adLike) : (!!b.next || !!b.send) && !(way && (adLike || !/submit|send|lever/i.test(way.text || ''))); }
  if (!job && mem.started && !real.length && (b.send || b.next || b.confirm) && !form.done && !mem.pressed) isForm = true;  // "Look it over, then place the order": a page of the form without fields
  const place = [tab.url.split('#')[0].split('?')[0], form.dialog ? 'd' : '', form.step ? form.step.n : '', isForm ? (form.heads[0] || '') : ''].join('|'), sig = place + '|' + form.fields.slice(0, 8).map(f => f.key).join('~') + '|' + form.heads.slice(0, 2).join('~');
  const stands = mem.pressed && mem.sigWas && mem.sigWas === sig && Date.now() - (mem.pressedAt || 0) > 600;
  const errs = form.errors.filter(e => stands || !mem.before.has(e)), gone = !real.length && (!job || !form.fields.length) && !b.next && !b.send; mem.now = form.said;
  // a page that waits for the code it has sent: without it there is no way on, whether it says so or not
  const code = form.fields.length < 9 ? form.fields.find(f => ['text', 'area'].includes(f.kind) && (!f.value || f.error) && f.type !== 'password' && (f.auto === 'one-time-code' || gbxSays(f.own || f.label || f.place, 'code', langs) > 1 && !/discount|coupon|promo|voucher|gift|rabatt|gavekort|post|zip|country|land/i.test(f.label + f.name))) : null;
  const news = mem.saidWas ? lines(form.said).filter(s => !mem.saidWas.has(s)) : [], over = !job && !mem.pressed && mem.presses > 0 && gone && !errs.length, at_ = (mem.pressed || over) && !errs.length ? news.findIndex(s => THANKS.test(s) || gbxSays(s, 'thanks', langs)) : -1, thanks = at_ < 0 ? '' : news[at_].length > 60 ? news[at_] : news.slice(at_, at_ + 3).filter((s, i) => !i || s.length < 160).join(/[.!?\u3002]$/.test(news[at_]) ? ' ' : '. ').replace(/([.!?])\.\s/g, '$1 '); if (thanks) mem.thanks = thanks;
  // what was written in the form stands on the page now, and no field holds it any more: it has been taken, whether the page says thank you or not
  const mine_ = !job && mem.pressed && mem.rec ? [...mem.rec.values()].map(x => String(x.v || '').trim()).filter(v => v.length > 7) : [], echo = mine_.length > 0 && !errs.length && !b.next && news.some(s => mine_.some(v => s.includes(v.slice(0, 80)))) && !form.fields.some(f => f.error || mine_.includes(String(f.value || '').trim()));
  // "Book now?  Not yet | Yes, book": the page asks once more, so it is not done yet
  const asksOnce = !!form.dialog && !!b.confirm && mem.pressed && !form.done && !mem.did.confirm;
  const said = !code && !asksOnce && (echo || (over && (form.done || !!thanks)) || (form.done && (mem.pressed || (!!mem.started && !real.length && job))) || (form.soft && gone && !!mem.started && (mem.pressed || (job && mem.presses > 0)) && !errs.length) || (!job && mem.pressed && !!thanks && !form.fields.some(f => f.error)) || (!job && mem.pressed && !real.length && !errs.length && sig !== mem.sig && !b.next && !b.send));
  if (mem.pressed && sig !== mem.sig && isForm && (real.length || code) && !form.done && !said && !form.fields.some(f => f.error) && (job || code || form.step || b.next || keys.some(k => ['card', 'address', 'postcode'].includes(k)))) { mem.pressed = false; E.log(t, {t: 'note', text: 'There is more to fill in after that button.'}); }  // it was not the last button after all
  if (mem.wantAll || mem.stuck === place) for (const f of form.fields) if (!f.need && (!f.value || f.error) && f.kind !== 'file' && !((f.kind === 'check' || (['area', 'rich'].includes(f.kind) && guard.unknown !== 'ask')) && !mem.stuck) && gbxSays([f.label, f.help, f.place].filter(Boolean).join(' '), 'optional', langs) < 1) f.need = true;
  if (place !== mem.place) { Object.assign(mem, {did: {}, fail: {}, waits: 0, put: new Map(), up: new Set(), first: new Map(), lists: new Map(), place}); } let moving = false;
  if (mem.pending) { if (sig !== mem.pending.sig || t.tabId !== mem.pending.tab || form.fields.some(f => f.error) || errs.length) { if (sig !== mem.pending.sig) { mem.did = {}; mem.fail = {}; mem.waits = 0; mem.up = new Set(); } mem.pending = null; } else if (tab.status !== 'complete' || (Date.now() < mem.pending.until && !(Date.now() > mem.pending.until - 4500 && !form.busy && news.some(s => s.length > 7 && !gbxSays(s, 'loading', langs))))) moving = true; else { if (mem.pending.what === 'next' && mem.stuck !== place) { mem.stuck = place; mem.fail = {}; mem.moved = Date.now(); for (const f of form.fields) if (!f.value && !f.need) f.need = true; } else mem.fail[mem.pending.what] = (mem.fail[mem.pending.what] || 0) + 1; mem.pending = null; } } mem.sig = sig;
  for (const f of form.fields) if (!mem.first.has(f.key)) mem.first.set(f.key, f.value || '');
  const w = {tab: t.tabId, form, keys, langs, frameId: main.frameId, b, way, sig, isForm, known: [], files: [], unknown: [], person: [], left: [], url: tab.url, errs}, host = hostOf(tab.url);
  // a form that makes an account, or one that opens it? On the way to an application, making one is a page like any other
  const says = what => Math.max(0, ...[...form.heads.slice(0, 3), ...form.buttons.filter(x => x.submit && x.inForm).map(x => x.text)].map(s => gbxSays(s, what, langs))), passes = form.fields.filter(f => f.type === 'password').length;
  const joins = passes > 0 && (passes > 1 || form.fields.some(f => f.auto === 'new-password') || (says('signup') > 1 && says('signup') >= says('login')) || (real.length > 4 && !says('login'))); w.joins = joins && gbxMay(lim(t), 'account').go !== 'deny'; if (w.joins && job && b.send) { b.next = b.send; b.send = null; } if (w.joins && !c.account) c.account = accountFor(host, c, form); if (!w.joins) c.account = null;
  w.barred = joins && !w.joins && isForm;
  if (code) { code.need = true; w.code = code; }
  if (isForm && !moving && !mem.pressed) {
    const use = form.fields.filter((f, i) => !mem.adKeys || !mem.adKeys.has(f.key) || papers || person_ || mem.any); await readLists(t, main.frameId, use, mem, langs);
    // what the site itself read out of the CV is looked at like an empty field: what Memory says is surer
    const parsed = new Set(use.filter(f => f.value && f.value !== true && mem.up.size && !mem.first.get(f.key) && !mem.put.has(f.key) && !['check', 'file'].includes(f.kind)).map(f => f.key)), asked = use.map(f => parsed.has(f.key) ? {...f, value: ''} : f);
    const lang = gbxLang(asked.map(f => f.label).join(' ') + ' ' + form.said.slice(0, 400)), told = a && a.told ? await toldOf(a.told, asked, langs, c.today, t) : null, out = gbxAnswers(asked, {...c, lang, langs, told});
    // a page that was loaded anew may have lost what was in it: that is put in again
    for (const f of use) { const put = mem.put.get(f.key); if (put && put.born !== form.born && !f.value && put.times < 5 && !(put.files && put.files.some(n => form.said.includes(n)))) { mem.put.delete(f.key); if (put.files) mem.up = new Set(); mem.put.set('was|' + f.key, put); } }
    out.forEach((x, i) => { if (mem.ended && use[i].kind === 'text' && !use[i].value && mem.ended.has(use[i].place || use[i].help || '')) return; /* taken with Enter: the box is empty again */ const f = use[i], put = mem.put.get(f.key), late = put && put.press < mem.presses, card = more => ({f, q: f.own || x.q || f.label || f.name || 'A field without a name', key: x.key, kind: f.kind, type: f.type || '', options: (x.kind === 'file' ? [] : f.their || f.options || (put && put.options) || []).slice(0, 60), why: x.why || '', hint: x.hint || '', error: f.error || '', max: f.max || 0, ...(x.secret ? {secret: true, part: x.part} : {}), ...more});
      const open = !!mem.open && mem.open.has(f.key), doubt = open ? w.left : w.unknown; if (x.do === 'person') { if (!(x.key === 'captcha' && f.value)) (mem.alone ? w.left : w.person).push(card()); return; }
      if (x.do === 'ask' && !x.secret && !parsed.has(f.key) && guard.unknown === 'decide' && !(put && put.bad > 1)) { const no = avoidOf(t).map(gbxPlain).filter(Boolean), g = gbxGuess(no.length && f.options ? {...f, options: f.options.filter(o => !no.some(w => (' ' + gbxPlain(o) + ' ').includes(' ' + w + ' ')))} : f, x.key, lang, c.today, E.land ? E.land() : ''); if (g) x = {...x, ...g}; }  // nobody is asked: a neutral answer, told in the report
      if (x.do === 'ask') { if (parsed.has(f.key)) { mem.rec.set(card().q + '|' + f.kind, {q: card().q, v: String(f.value), from: 'what the site read in your CV', kind: 'put'}); return; } if (f.value && f.kind !== 'check' && !f.error) return; if (guard.unknown === 'skip' && !f.error) { w.left.push(card()); return; } doubt.push(card()); return; }
      if (x.do === 'leave') { if (f.error && f.need) doubt.push(card({why: 'The page did not accept it'})); return; } const base = JSON.stringify(x.value);
      if (x.do === 'file') { if ([].concat(x.value).every(k => mem.up.has(k)) || (put && !put.bad)) { if (f.error && late && put.times < 3) w.files.push({f, a: x}); else if (f.error && late && f.need) w.person.push(card({why: 'The page did not take the file: ' + f.error})); return; } if (put && put.bad > 1) { (f.need ? w.person : []).push(card({why: put.why})); return; } w.files.push({f, a: x}); return; }
      if (put && put.s === base && !put.bad) { if (!f.error || !late) return; const other = x.private ? undefined : gbxOtherForms(x.key, x.value, f)[put.n]; if (other !== undefined && put.n < 5) w.known.push({f, a: {...x, value: other}, base: x.value, again: true}); else if (f.need || f.error) doubt.push(card({why: 'The page did not accept ' + (x.private ? x.name : '\u201c' + shownAs(theirs(f, x.value)) + '\u201d')})); return; }
      if (put && put.bad > 1) { if (f.need) doubt.push(card({why: put.why, options: put.options || f.their || f.options || []})); return; }
      const held = f.kind === 'check' ? f.value === x.value : f.kind === 'checks' ? [].concat(theirs(f, x.value)).every(v => String(f.value).includes(v)) : !!f.value && String(f.value).trim() === String(theirs(f, x.value)).trim() && !f.preset; if (held && !f.error) { mem.put.set(f.key, {s: base, n: 0, press: mem.presses, bad: 0}); if (x.do !== 'leave') mem.rec.set(card().q + '|' + f.kind, {q: card().q, v: x.private ? HIDE : shownAs(theirs(f, x.value)), from: x.from, kind: x.do}); return; }
      w.known.push({f, a: x}); }); }
  mem.left = w.left; const login = form.password && !joins && !papers && !(form.fields.length > 7) && !(mem.own && form.fields.length > 2), one = way && !way.href && !isForm && !mem.did.open_apply && (/1.?click|one.?click|with (?:my|your|saved) (?:profile|cv|resume)|ett klikk/i.test(way.text || '') || (rs.some(r => r.form.inside) && /\bsend (?:inn )?(?:din )?s\u00f8knad\b|submit (?:my |your )?application|easy apply|enkel s\u00f8knad/i.test(way.text || ''))), guest = b.guest && !real.some(f => !['password', 'email', 'username'].includes(keys[form.fields.indexOf(f)])) ? b.guest : null; if (guest) w.guest = guest;
  // it wants a login that nobody has: with leave to make accounts, the way on is its sign-up page
  const may = login && !guest && !E.factFor('password', host, guard.passwords === 'any') ? mayI(t, 'account').go : 'deny', join = may === 'allow' || (may === 'ask' && (!job || here(t))) ? form.buttons.find(x => gbxSays(x.own || x.text, 'signup', langs) > 1 && !/google|facebook|apple|linkedin|microsoft/i.test(x.text)) : null; if (join) w.guest = join; if (one) w.one = true;
  const since = mem.presses > mem.fixed, human = rs.some(r => r.form.human) || obs.some(r => r.verify), creds = gbxMay(lim(t), 'credentials').go;
  w.see = {form: (isForm || !!one) && !w.guest, way: w.guest ? 'button' : isForm || one ? '' : way ? (way.mail ? 'mail' : 'button') : '', closed: false, already: form.before && !mem.pressed && job, said, cookies: !!top.cookie_wall && !noWall(t, host), popup: !!top.popup && !form.dialog && !isForm, human: human && !isForm && !said && !mem.alone, login: login && !w.guest, has_login: login && !!E.factFor('password', host, guard.passwords === 'any') && (creds === 'allow' || (creds === 'ask' && here(t))),
    known: w.known.length > 0, files: w.files.length > 0, unknown: w.unknown.length > 0, person: !mem.alone && (w.person.length > 0 || (human && isForm)), errors: since && (errs.length > 0 || form.fields.some(f => f.error)), next: isForm && !!b.next, send: (isForm && !!b.send) || !!one, confirm: mem.pressed && !!b.confirm, loading: moving || tab.status !== 'complete' || (form.busy && !said) || (form.text < 40 && !form.fields.length && !said)};
  if (human && isForm && !w.person.length) w.person.push({q: 'A check that you are human', key: 'captcha', why: 'only you can answer it'}); if (mem.pressed && w.see.errors) { mem.pressed = false; mem.refused = true; return lookForm(t, a, c, mem); }  // not taken: what is still open is counted again
  return w;
}
async function pressOn(t, frameId, b, o = {}) {
  const was = (await chrome.tabs.get(t.tabId)).url, tabWas = t.tabId; let r = null, at = await inFrame(t, frameId, k => gbxSpotOf(k), [b.key]).catch(() => null);
  if (at && at.ok && PACE[t.mode].glide) await cursor(t, {at, frameId, entry: {what: 'click'}}, PACE[t.mode].glide);
  await keepOpens(t, frameId, !!o.sure);  // sure: the person has already said yes to what this button does
  if (!frameId && at && at.ok && !at.newTab && await realOn(t)) { at = await inFrame(t, 0, k => gbxSpotOf(k), [b.key]); if (at && at.ok) { await realMouse(t.tabId, at.x, at.y); r = {ok: true, by: 'mouse'}; } }
  const byScript = !r;
  if (!r) r = await inFrame(t, frameId, k => gbxPressIn(k), [b.key]).catch(e => /frame|tab|navigat|removed/i.test(String(e.message)) ? {ok: true} : {ok: false, why: String(e.message || e)}); if (!r || !r.ok) return r || {ok: false, why: 'The button did not answer'};
  if (r.openTab) await ownTab(t, r.openTab, !t.auto && t.mode !== 'fast'); else if (byScript && t.tabId === tabWas) await openKept(t, frameId); act(t, {what: 'click', kind: 'button', label: b.text, rule: o.rule || '', by: r.by}); await calm(t, t.tabId === tabWas ? was : undefined).catch(() => {}); return r;
}
// A question with a card of its own in the panel. Nobody there in time: undefined, and the work goes on without an answer.
async function askCard(t, card, ms = WAIT_FOR_PERSON) {
  t.status = 'needs-you'; overlay(t, 'waiting', 'Glassbox Agent has a question'); const said = await new Promise(res => { const timer = setTimeout(() => t.choice && t.choice.done(undefined), ms); t.choice = {...card, done: v => { clearTimeout(timer); t.choice = null; res(v); }}; E.changed(); });
  t.status = 'running'; E.changed(); if (t.stopAsked) throw STOP; return said;
}
const cards = l => l.map(({f, ...x}) => x), recOf = mem => [...mem.rec.values()], here = t => t.interactive && seenPanels();
E.takeAnswers = (a, list) => { for (const x of list || []) { const v = Array.isArray(x.a) ? x.a.join('; ') : String(x.a == null ? '' : x.a).trim(); if (!v) continue;
    if (x.part) { PRIV.set(a, {...(PRIV.get(a) || {}), [x.part]: v}); if (x.keep) E.addFact({key: x.part.replace(/_/g, ' '), value: v, secret: true}); a.given = [...(a.given || []).filter(g => g.q !== x.q), {q: x.q, a: '', key: ''}]; continue; }  // a card or an ID number: never into the record
    a.given = [...(a.given || []).filter(g => g.q !== x.q), {q: x.q, a: v, key: x.key || ''}]; if (x.keep) { if (BASIC.has(x.key)) E.addFact({key: x.key.replace(/_/g, ' '), value: v}); else E.addAnswer(x.q, v); } }
  a.asks = (a.asks || []).filter(q => !a.given.some(g => g.q === q.q)); a.given = a.given.filter(g => g.a); return E.saveApp(a); };

// ---------------------------------------------------------------- working through a form until it is received
// 'allow', 'ask' or 'deny', as the limits say now; a yes for the whole task counts, but not against a cap that is reached
const mayI = (t, cat, o = {}) => { const {go, why} = gbxMay(lim(t), cat, {...o, sent: E.sentToday()}); return {go: go === 'ask' && t.allowed.has(cat) && !why ? 'allow' : go, why}; };
// What the last button of this form does to the world: 'submit', 'buy' or 'account', and what is said about it.
const lastStep = w => gbxRisk(w.b.send ? w.b.send.own || w.b.send.text : '', {langs: w.langs, submit: true, form: {password: w.form.fields.filter(f => f.type === 'password').length, card: w.keys.includes('card')}}) || 'submit';
const LAST = {submit: ['Send this form?', 'Send it', 'send the form'], buy: ['Place this order?', 'Buy it', 'place the order'], account: ['Make this account?', 'Make it', 'make the account']};
// before the person looks at a page that is filled in: the files are there and the record is saved
const leaveNothingBehind = async (t, a, mem) => { a.form = recOf(mem); await E.saveApp(a); };
const busyThere = (t, frameId) => inFrame(t, frameId, () => [...document.querySelectorAll('[role=progressbar],progress,[class*=uploading i],[class*=spinner i]')].some(e => e.getBoundingClientRect().width > 3 && e.getBoundingClientRect().height > 3)).catch(() => false);

// a is the record of this form: {title, url, form: what was filled in, asks, given, files}. An application for a job is a record that is
// kept (jobs.js); any other form has one only while it is worked on (a.temp). o.send === false: fill it in, but send nothing.
// It ends with a.status: 'sent', 'unsure' (no receipt), 'ready' (filled in, not sent), 'question', 'manual', 'skipped', 'closed' or 'none'.
async function workForm(t, a, o = {}) {
  if (t.hold && t.hold.send !== false && a.about !== 'enter the code') o = {...o, send: false};  // "... but do not send it"
  const own = !!a.told && !t.count && !!E.formMeant && E.formMeant(a.told);  // "Fill in the form", said in front of it: this very form, even when it is the one that makes an account
  const job = !a.temp, mem = {...freshMem(), ...(job ? {} : {any: true, started: true, wantAll: !!o.all, own})}, yes = a.yes, there = () => !job || here(t), patience = job ? WAIT_FOR_PERSON : 7 * 24 * HOUR;
  const say = text => E.log(t, {t: 'note', text: job ? who(a) + ': ' + text : text[0].toUpperCase() + text.slice(1)}), set = (status, note) => job ? setApp(a, status, note) : Object.assign(a, {status, note});
  let c = answersFrom(a, null, t), till = Date.now() + 15 * MIN, was = ''; const later = () => { till = Date.now() + 15 * MIN; };
  const finish = async (status, note, more = {}) => { const rec = recOf(mem); Object.assign(a, {form: rec.length ? rec : a.form, open: (mem.left || []).map(({q, why}) => ({q, why})), ...more}); a.yes = null; await set(status, note);
    if (job) { say(({sent: 'sent.', ready: 'ready, and waiting for your yes.', question: a.asks.length + (a.asks.length === 1 ? ' question' : ' questions') + ' for you.'})[status] || note); await leaveFreely(t); } return a; };
  const papers = async () => { if (job) for (const k of ['cv', 'letter']) if (c.has[k]) await paperOf(t, a, c, k).catch(e => say(String(e.message || e))); };
  const forYou = async why => { await papers(); return finish('manual', why, {at2: (await chrome.tabs.get(t.tabId)).url}); };
  const host = () => chrome.tabs.get(t.tabId).then(x => hostOf(x.url) || 'this page');
  for (let n = 0; n < 170; n++) {
    if (t.stopAsked) { a.yes = yes; await set('found', 'Stopped before it was sent.'); throw STOP; } if (t.paused) await gate(t); if (Date.now() > till) return forYou((job ? 'This application' : 'This form') + ' takes longer than it should, so it is left for you.');
    const w = await lookForm(t, a, c, mem), rec = recOf(mem), changed = yes ? rec.filter(r => r.kind !== 'file' && !(yes.form || []).some(x => x.q === r.q && x.v === r.v)) : [];
    await within(t);
    if (w.barred && !(w.see && w.see.said)) return forYou('Under Limits, \u201c' + nameOf('account') + '\u201d is set to never.');
    // may the last button be pressed? What it costs is read only when it comes to that
    const last = !w.see.send ? '' : job ? 'submit' : lastStep(w), amount = last === 'buy' && !w.see.known ? await costOf(t, w.b.send.own || w.b.send.text) : null, may = mayI(t, last || 'submit', {amount});
    w.see.may = o.send === false ? false : yes ? !changed.length : may.go === 'allow' || (may.go === 'ask' && there() && !mem.later);
    const facts = gbxApplyFacts(w.see, mem), next = gbxApplyNext(facts, w.see, mem), k = next.action, ok = x => { mem.did[k] = (mem.did[k] || 0) + 1; mem.waits = 0; return x; }, bad = why => { mem.fail[k] = (mem.fail[k] || 0) + 1; if (why) say(why); };
    if (k !== 'wait' && k + w.sig !== was) { was = k + w.sig; const doing = k === 'send' && !job ? LAST[last][2] : k === 'ask_answers' && !mayAsk(t) ? 'leave open what I do not know' : k === 'ask_person' && !mayWait(t) ? 'go on without what only you can do' : gbxApplySay(k); E.log(t, {t: 'step', text: job ? who(a).slice(0, 60) + ': ' + doing : doing[0].toUpperCase() + doing.slice(1), rule: next.rule, facts: facts.join(', ')}); }

    // the code the site has sent by mail: read in the person's own mailbox, when the limits let me
    if (w.code && k !== 'wait' && !mem.pending && !mem.noCode && lim(t).guard.codes === 'mail') { const L = mem.codes = mem.codes || [], again = w.form.buttons.find(b => AGAIN.test(b.text)); let r = L.length > 2 ? {why: 'The page took none of the codes'} : PHONED.test(w.form.said || '') && !MAILED.test(w.form.said || '') ? {why: 'The code was sent to your phone, where I cannot read it'} : await E.codeFor(t, {host: hostOf(w.url), brand: (w.form.title || '') + ' ' + (w.form.heads || []).join(' '), not: L, ms: again && !mem.resent ? 60000 : 100000});
      if (!r.code && again && !mem.resent && /^No mail/.test(r.why)) { mem.resent = true; say('No code has come, so I let it send a new one.'); await pressOn(t, w.frameId, again, {rule: 'A new code'}); r = await E.codeFor(t, {host: hostOf(w.url), brand: w.form.title || '', not: L}); }
      if (!r.code) { mem.noCode = r.why; return forYou(r.why + '.'); } L.push(r.code); mem.fixed = mem.presses; const one = w.form.fields.filter(f => f.max === 1 && ['text', 'area'].includes(f.kind)), put = (f, v) => putOne(t, w, {f, a: {do: 'put', value: v, q: f.label || 'Code', from: 'your mailbox', rule: 'The code the site has sent'}}, a, c, mem); if (one.length >= r.code.length) for (let i = 0; i < r.code.length; i++) await put(one[i], r.code[i]); else await put(w.code, r.code); await calm(t); continue; }
    // the same thing on the same page over and over leads nowhere: then something else, and in the end the person
    if (k !== 'wait') { mem.same = mem.same || {}; const at = k + '|' + w.sig, times = mem.same[at] = (mem.same[at] || 0) + 1; if (times > 8) return forYou('I went in circles on this page, so it is left for you.'); if (times > 4) { bad(); continue; } }
    if (k === 'wait') { if (!mem.pending && w.see.loading !== true) mem.waits++; else if (!mem.pending) { mem.slow = (mem.slow || 0) + 1; if (mem.slow > 25) mem.waits++; } await sleep([300, 500, 800, 1300, 2000, 3000, 3500][Math.min(6, mem.waits)]); continue; } mem.slow = 0;
    if (k === 'cookies') { const r = await cookieWall({...t, auto: true, get choice() { return t.choice; }, set choice(v) { t.choice = v; }}).catch(e => { if (e === STOP) throw e; return false; }); leaveWall(t, hostOf(w.url)); if (r) ok(); else bad(); continue; }
    if (k === 'close_popup') { const r = await pageStep(t, {type: 'closepopup', text: 'Close what is in the way'}, {timeout: 0.6}); if (r.stop) return r; if (r.ok) ok(); else bad(); continue; }
    if ((k === 'log_in' || k === 'ask_person') && w.see.login && !mem.gate && E.passGate) { mem.gate = true; if (await E.passGate(t, own ? a.told : '')) { mem.fail = {}; mem.did = {}; await calm(t); continue; } }
    if (k === 'log_in' && own && o.send === false) return finish('ready', 'This form is a login. I did not press its button, as you said.');
    if (k === 'log_in') { const r = await login(t); if (r.stop) return forYou('It wants you to log in at ' + hostOf(w.url) + ' first.'); if (r.ok) { ok(); await calm(t); mem.pending = {what: 'log_in', sig: w.sig, tab: t.tabId, until: Date.now() + 6000}; } else if (r.refused) return forYou(r.why[0].toUpperCase() + r.why.slice(1) + '.'); else bad(r.why); continue; }
    if (k === 'open_apply') { mem.adKeys = new Set(w.form.fields.map(f => f.key)); mem.started = true; const tabWas = t.tabId; mem.pending = {what: k, sig: w.sig, tab: tabWas, until: Date.now() + 6000}; ok();
      if (w.guest) { const r = await pressOn(t, w.frameId, w.guest, {rule: next.rule}); if (!r.ok) bad(r.why); }
      else if (w.way.href) { await politely(t, w.way.href); await visit(t, w.way.href); act(t, {what: 'click', kind: 'link', label: w.way.text, rule: next.rule}); await calm(t); }
      else { act(t, {what: 'click', kind: 'button', label: w.way.text, rule: next.rule}); await keepOpens(t, w.way.frameId); if (!await inFrame(t, w.way.frameId, () => gbxPressApply()).catch(() => true)) bad('The button to apply was gone'); else if (t.tabId === tabWas) await openKept(t, w.way.frameId); await calm(t); for (let i = 0; i < 8 && t.tabId === tabWas && (await chrome.tabs.get(t.tabId)).url === w.url; i++) await sleep(60); } continue; }

    if (k === 'attach' || k === 'fill') { mem.started = true; const list = k === 'attach' ? w.files : w.known;
      // files and numbers of one's own are handed over only as the limits say; a no leaves those fields to the person
      if (k === 'attach' && !yes && !mem.mayAttach) { const kinds = [...new Set(list.flatMap(x => [].concat(x.a.value)))].map(x => ({cv: 'your CV', letter: 'your letter', diploma: 'your diplomas'})[x] || x); if (await permit(t, 'upload', 'Hand over ' + kinds.join(' and ') + ' to ' + await host()) !== true) { if (t.stopAsked) throw STOP; c.has = {}; c.noFiles = true; continue; } mem.mayAttach = true; }
      const own = PRIV.get(a) || {}, nums = list.filter(x => x.a.private && x.a.private !== 'password' && !own[x.a.private]); if (nums.length && !mem.mayNumbers) { if (await permit(t, 'numbers', 'Type ' + [...new Set(nums.map(x => x.a.name))].join(', ') + ' on ' + await host()) !== true) { if (t.stopAsked) throw STOP; c.numbers = 'never'; continue; } mem.mayNumbers = true; }
      if (c.account && c.account.fresh && list.some(x => x.a.private === 'password')) { const site = await host(); E.addFact({key: 'password', value: c.account.password, site, secret: true}); if (c.account.username) E.addFact({key: 'username', value: c.account.username, site}); c.account.fresh = false; say('I made a password for ' + site + '. It is kept under Memory.'); }
      for (const x of list) { if (t.stopAsked) break; await putOne(t, w, x, a, c, mem); if (k === 'attach') { await sleep(250); for (let i = 0; i < 40 && await busyThere(t, w.frameId); i++) await sleep(300); } }
      mem.did[k] = (mem.did[k] || 0) + 1; mem.waits = 0; if (mem.did[k] > 14) mem.fail[k] = 2; await calm(t); await E.saveApp(a); continue; }
    if (k === 'fix') { for (const f of w.form.fields.filter(f => f.error && f.value && f.value !== true && !['select', 'radio', 'checks', 'combo', 'file'].includes(f.kind) && f.type !== 'password').slice(0, 12)) await inFrame(t, atFrame(f, w.frameId), (y, v) => gbxPut(y, v), [atKey(f), f.value]).catch(() => {}); mem.did.fix = (mem.did.fix || 0) + 1; mem.fixed = mem.did.fix < 3 ? mem.presses : 0; say('The page said: ' + (w.errs[0] || (w.form.fields.find(f => f.error) || {}).error || 'something is not right')); continue; }

    if (k === 'ask_answers') { const asks = cards(w.unknown); if (!asks.length) asks.push({q: 'The page says: ' + (w.errs[0] || 'something is not right'), key: '', kind: 'text', type: '', options: [], why: 'I could not put it right myself'});
      if (!mayAsk(t)) {  // nobody is asked: it stays open, the form goes on, and the report says so
        const fresh = w.unknown.some(x => !(mem.open && mem.open.has(x.f.key))); mem.open = new Set([...(mem.open || []), ...w.unknown.map(x => x.f.key)]); mem.fixed = mem.presses; ok(); if (fresh) continue;
        const open_ = lacks(w); if (open_) return forYou(open_[0].toUpperCase() + open_.slice(1) + '.');
        return forYou('The page says \u201c' + (w.errs[0] || (w.form.fields.find(f => f.error) || {}).error || 'something is not right').slice(0, 140) + '\u201d.'); }
      if (there()) { const no = job ? 'Not this job' : 'Leave it open', r = await askCard(t, {title: asks.length === 1 ? 'One question I cannot answer for you' : asks.length + ' questions I cannot answer for you', about: job ? who(a) : await host(), fields: asks, options: ['Go on', ...(job ? ['Keep it for later'] : []), no]}, patience); later();
        if (r === undefined && !mayAsk(t)) continue; if (r === 'Not this job') { E.like(a, 0); return finish('skipped', 'You said no.'); } if (r && r.answers && r.answers.some(x => String(x.a || '').trim())) { await E.takeAnswers(a, r.answers); c = {...answersFrom(a, null, t), account: c.account}; mem.put = new Map(); mem.fixed = mem.presses; ok(); continue; }
        if (!job) { mem.open = new Set([...(mem.open || []), ...w.unknown.map(x => x.f.key)]); mem.fixed = mem.presses; ok(); if (!w.unknown.length) return forYou('The page says \u201c' + (w.errs[0] || 'something is not right').slice(0, 140) + '\u201d.'); continue; } }
      return finish('question', '', {asks}); }
    if (k === 'ask_person') { const x = w.person[0], why = w.see.human || (x && x.key === 'captcha') ? 'the site wants to know that you are human' : w.see.login ? 'the site wants you to log in or make an account of your own' : x ? (x.why || 'only you can fill this in') + ': \u201c' + x.q.slice(0, 80) + '\u201d' : lacks(w) ? lacks(w) : w.errs[0] ? 'the page says \u201c' + w.errs[0].slice(0, 140) + '\u201d' : (x => x ? 'the page says \u201c' + String(x).slice(0, 140) + '\u201d' : 'the page does not go on, and does not say why')((w.form.fields.find(f => f.error) || {}).error || (w.form.fields.find(f => f.held) || {}).held);
      if (!mayWait(t)) {  // a check for humans may open by itself; if not, the form goes on without it, and the site decides
        if (w.see.human && !mem.looked) { mem.looked = true; if (await humanWall(t)) { mem.fail = {}; continue; } }
        if (w.see.form && !w.see.login && !mem.alone) { mem.alone = true; mem.fixed = mem.presses; mem.fail = {}; say(why + '. I leave that as it is and go on.'); continue; }
        return forYou(why[0].toUpperCase() + why.slice(1) + '.'); }
      if (there()) { if (w.see.form && !w.see.login) await leaveNothingBehind(t, a, mem); await chrome.tabs.update(t.tabId, {active: true}).catch(() => {}); const r = await askCard(t, {title: 'I need you for this: ' + why, about: job ? who(a) : await host(), detail: 'Do it on the page, then press Continue. ' + (w.see.form ? 'Everything I know is filled in. If you send it yourself, press \u201cI sent it\u201d.' : ''), options: ['Continue', 'I sent it', 'Leave it']}, patience); later();
        if (r === undefined && !mayWait(t)) continue; if (r === 'I sent it') return finish('sent', 'You sent it yourself.'); if (r === 'Continue') { mem.fail = {}; mem.waits = 0; mem.asked = (mem.asked || 0) + 1; mem.fixed = mem.presses; mem.started = true; if (mem.asked < 6) continue; } }
      return forYou(why[0].toUpperCase() + why.slice(1) + '.'); }

    if (k === 'next') { if (w.joins) { if ((mayI(t, 'account').go === 'ask' && !there()) || await permit(t, 'account', 'Make an account on ' + await host()) !== true) return forYou('It wants you to make an account at ' + hostOf(w.url) + ' first.'); await sentOne(); }  // an account on the way to something else
      mem.before = new Set(w.form.errors); mem.saidWas = new Set(lines(w.form.said)); mem.presses++; mem.pending = {what: k, sig: w.sig, tab: t.tabId, until: Date.now() + 5000}; const r = await pressOn(t, w.frameId, w.b.next, {rule: next.rule}); if (r.ok) ok(); else { mem.pending = null; bad(r.why); }
      // the browser goes nowhere while a field is not as the page wants it: that is known at once, there is nothing to wait for
      const stuck = r.ok ? await stuckIn(t, w) : []; if (stuck.length) { mem.pending = null; mem.held = stuck.map(x => x.key); mem.heldFor = (mem.heldFor || 0) + 1; if (mem.heldFor > 3) { mem.left = [...(mem.left || []).filter(x => !stuck.some(y => y.q === x.q)), ...stuck]; return forYou(insists(stuck)); } }
      await E.saveApp(a); continue; }
    if (k === 'put_aside') return finish('ready', o.send === false ? 'Not sent, as you said.' : yes && changed.length ? 'The form has changed since you looked: ' + changed.slice(0, 3).map(r => r.q).join(', ') + '. Look at it once more.' : mem.later ? 'Not sent. You wanted to keep it.' : may.why ? may.why + '.' : may.go === 'deny' ? 'Not sent: under Limits, \u201c' + nameOf(last || 'submit') + '\u201d is set to never.' : '', {last});
    if (k === 'send') { const [title, press] = job ? ['Send this application?', 'Send it'] : LAST[last], sheet = JSON.stringify(rec.map(x => [x.q, x.v]));
      if (!yes && !mem.agreed && may.go !== 'allow') { await leaveNothingBehind(t, a, mem); const r = await askCard(t, {title, about: job ? who(a) : await host(), detail: may.why ? may.why + '.' : amount ? 'It costs ' + amount.n + (amount.cur ? ' ' + amount.cur : '') + '.' : '', sheet: rec, files: a.files, act: last, options: [press, 'Keep it for later', ...(job ? ['Not this job'] : [])]}, patience); later();
        if (r === undefined && mayI(t, last, {amount}).go === 'allow') continue;  // No limits was switched on while the question stood
        if (r === 'Not this job') { E.like(a, 0); return finish('skipped', 'You said no.'); } if (r === press) { mem.agreed = sheet; continue; } mem.later = true; continue; }
      if (mem.agreed && mem.agreed !== sheet) { mem.agreed = ''; continue; }  // something changed while the person was reading: they are asked again
      a.form = rec; a.byAgent = true; await set('sending', ''); t.sending = {what: job ? 'send the application' : LAST[last][2], url: w.url, at: Date.now()}; await E.saveRun(t, true); mem.before = new Set(w.form.errors); mem.saidWas = new Set(lines(w.form.said)); mem.presses++;
      if (w.one) { act(t, {what: 'click', kind: 'button', label: w.way.text, rule: next.rule}); await inFrame(t, w.way.frameId, () => gbxPressApply()).catch(() => {}); await calm(t); } else { const r = await pressOn(t, w.frameId, w.b.send, {rule: next.rule, sure: true}); if (!r.ok) { t.sending = null; await set('preparing', ''); bad(r.why); continue; }
        // the browser sends nothing while a field is not as the page wants it; the page itself may not say a word about it
        const stuck = await stuckIn(t, w);
        if (stuck.length) { t.sending = null; await set('preparing', ''); mem.held = stuck.map(x => x.key); mem.heldFor = (mem.heldFor || 0) + 1;
          if (mem.heldFor < 3 && stuck.some(x => x.value)) continue;  // what was filled in is not as the page wants it: another form of it is tried
          mem.presses--; mem.left = [...(mem.left || []).filter(x => !stuck.some(y => y.q === x.q)), ...stuck]; return forYou(insists(stuck)); } }
      t.sending = null; a.last = last; await sentOne(); mem.pressed = true; mem.pressedAt = Date.now(); mem.sigWas = w.sig; mem.waits = 0; mem.did.send = 1; continue; }
    if (k === 'confirm') { const r = await pressOn(t, w.frameId, w.b.confirm, {rule: next.rule, sure: true}); if (r.ok) ok(); else bad(r.why); mem.waits = 0; continue; }

    if (k === 'hand_over') { if (!job) return finish('none', 'There is no form on this page.'); const m = w.way && w.way.mail ? {to: w.way.mail, subject: w.way.subject || gbxPaperIn(gbxLang((a.ad || {}).text || '')).file + ': ' + a.title} : null; await papers(); return finish('manual', m ? 'They want it by e-mail, to ' + m.to + '. The letter and the CV are ready.' : 'I found no form to apply with on this page. The letter and the CV are ready.', {mail: m, at2: w.url}); }
    if (k === 'done') { if (job && (yes || mem.agreed)) E.like(a, 1); a.receipt = (mem.thanks || (w.form ? w.form.said.replace(/\s\|\s/g, ' ') : '')).slice(0, 400); return finish(w.see.said || w.see.already ? 'sent' : 'unsure', w.see.already ? 'The site says you had applied before.' : w.see.said ? '' : 'The button was pressed, but the page gave no receipt. Look in your e-mail before you try again.'); }
    if (k === 'give_up') return finish('closed', 'The advertisement is no longer open.');
  }
  return forYou('I went in circles on this page, so it is left for you.');
}

// ---------------------------------------------------------------- the form in front, whatever it is for
// s.given: what the instruction says goes into it, [{q: the field, a: the answer}]; s.send === false: it is filled in and not sent
E.steps.fillform = async (t, s) => { if (t.hold && t.hold.send !== false) s = {...s, send: false}; if (s.send !== false || t.hold) return fillForm(t, s); t.hold = {save: false}; try { return await fillForm(t, s); } finally { t.hold = null; } };
async function fillForm(t, s) {
  if (await permit(t, 'interact', s.text) !== true) return {ok: false, stop: true}; const tab = await chrome.tabs.get(t.tabId); if (!readable(tab.url)) return {ok: false, why: 'Open the page with the form first'};
  const given = s.given || []; if (!given.length && !E.facts.length && lim(t).guard.unknown === 'ask' && !t.interactive) return {ok: false, why: 'I know nothing about you yet. Add your name, e-mail and so on under Memory'};
  const by_ = E.formSaid && s.src ? await E.formSaid(t, String(s.src)).catch(e => { if (e && e.halt && e.halt.stop) throw e; if (!(e && e.halt)) E.trouble('formSaid', e); return []; }) : [];
  const ad = await E.readAd(t, {looks: 1}).catch(() => null), a = {id: '', temp: true, title: tab.title || '', company: '', url: tab.url, status: 'found', note: '', form: [], asks: [], given: given.map(g => ({key: '', ...g})), files: {}, about: s.about || '', told: String(s.src || ''), wants: gbxWants(s.src || '').filter(w => w.field || w.role).map(w => typeof w.value === 'string' && /^(?:text|quote|name)?$/.test(w.type || '') ? {...w, value: ownWords(t, w.value)} : w), ad: ad && ad.ok && ad.sure >= 4 ? ad : {text: ''}};
  await workForm(t, a, {send: s.send, all: /(?<!\p{L})(?:answer|svar(?: p\u00e5)?|besvar|beantwort\p{L}*|r\u00e9pon\p{L}*|respond\p{L}*|contest\p{L}*|rispond\p{L}*|beantwoord)(?!\p{L})|(?<!\p{L})(?:all|every|each)(?: the| of the)? (?:questions?|fields?)(?!\p{L})/iu.test(s.src || '')}); if (a.status === 'none') return {ok: false, why: 'There is no form on this page'};
  for (const f of by_) { const q = f.label || f.name || 'A field'; if (!a.form.some(r => r.q === q)) a.form.unshift({q, v: String(f.value), from: 'your instruction', kind: 'choose'}); }
  const list = l => l.map(r => '\u2022 ' + r.q + ': ' + r.v.slice(0, 160)).join('\n'), known = a.form.filter(r => !r.guess), guesses = a.form.filter(r => r.guess), n = a.form.length;
  const head = {sent: {submit: 'Sent', buy: 'Ordered', account: 'Account made'}[a.last] || 'Sent', unsure: 'Sent, but without a receipt', ready: 'Filled in, not sent'}[a.status] || (n ? 'Filled in ' + n + (n === 1 ? ' field' : ' fields') : 'Nothing filled in');
  t.outputs.push({title: head, text: [a.status === 'sent' && a.receipt ? '\u201c' + a.receipt.slice(0, 300) + '\u201d' : a.note, known.length ? list(known) : '', guesses.length ? 'Chosen without knowing:\n' + list(guesses) : '', (a.open || []).length ? 'Left open:\n' + a.open.map(x => '\u2022 ' + x.q + (x.why ? ' (' + x.why + ')' : '')).join('\n') : ''].filter(Boolean).join('\n\n')});
  if (a.status === 'unsure') t.check = [...(t.check || []), 'The form was sent off, but the page gave no receipt'];
  return a.status === 'manual' ? {ok: false, why: a.note, final: n > 0 || (a.open || []).length > 0} : {ok: true, status: a.status};
}
