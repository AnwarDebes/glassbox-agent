// The person's background, and the papers written from it. Everything is a line in Memory: a job, a school, a skill. A line that is
// deleted is gone from the next CV and the next letter, because there is no other copy. Files the person gives (an own CV, a diploma)
// are lines there too, with their contents under a key of their own in storage.
//   E.addEntry(kind, data)          one line of the background         E.profile()   all of it, as core/cv.js wants it
//   E.makeCv(job) / E.makeLetter(job)   -> {name, type, b64, text, lang, note}
const BIO = {work: 'job', education: 'education', skill: 'skill', language: 'language', certificate: 'course or certificate', project: 'project', volunteer: 'volunteer work', reference: 'reference', interest: 'interest', summary: 'about me', answer: 'answer'};
Object.assign(E, {docs: []});
Object.assign(E.set, {letterLang: 'auto', cvUse: 'made', ...E.set});
const low1 = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const sameLine = (a, b) => a.kind === b.kind && (a.kind === 'summary' || (a.kind === 'work' || a.kind === 'volunteer' ? low1(a.data.title) === low1(b.data.title) && low1(a.data.company || a.data.org) === low1(b.data.company || b.data.org) && String(a.data.from || '').slice(0, 4) === String(b.data.from || '').slice(0, 4)
  : a.kind === 'education' ? low1(a.data.degree) === low1(b.data.degree) && low1(a.data.school) === low1(b.data.school) : a.kind === 'answer' ? low1(a.data.q) === low1(b.data.q) : low1(a.data.name) === low1(b.data.name)));
E.addEntry = (kind, data, value) => {
  if (!BIO[kind]) return null; const f = {id: newId('f'), key: BIO[kind], kind, data: data || {}, value: '', site: '', secret: false, keep: 'always'};
  f.value = kind === 'summary' ? String(value || (data || {}).text || '').trim() : gbxFactLine(f); if (!f.value) return null;
  const at = E.facts.findIndex(x => x.kind && x.data && sameLine(x, f) || (kind === 'summary' && x.kind === 'summary')); if (at >= 0) { f.id = E.facts[at].id; E.facts[at] = f; } else E.facts.push(f);
  E.save(); E.changed(); return f;
};
E.hook('load', async () => { const {docs} = await chrome.storage.local.get('docs'); if (Array.isArray(docs)) E.docs = docs; E.touch('docs'); });
// what was read from a CV: list of {key, value} and {kind, data}; fresh: the background there was before is replaced by it
E.addAll = (list, fresh) => { if (fresh) E.facts = E.facts.filter(f => !f.kind || f.kind === 'answer'); let n = 0;
  for (const x of list) { if (x.kind) { if (E.addEntry(x.kind, x.data, x.value)) n++; } else if (x.key && String(x.value || '').trim() && E.addFact({key: x.key, value: x.value})) n++; } return n; };
E.profile = () => gbxProfile(E.facts);
// the answer a person gave to a question of an application, kept only when they said so
E.addAnswer = (q, a) => E.addEntry('answer', {q: String(q).slice(0, 300), a: String(a)});

// ---------------------------------------------------------------- files
const toB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const fileName = s => String(s).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
E.saveDocs = () => { E.touch('docs'); return E.write({docs: E.docs}); };
E.addDoc = async d => { const x = {id: newId('d'), name: fileName(d.name || 'file'), kind: ['cv', 'letter', 'diploma', 'other'].includes(d.kind) ? d.kind : 'other', type: d.type || 'application/pdf', size: Math.round(String(d.b64 || '').length * 0.75), at: Date.now()};
  if (x.size > 15e6) throw new Error('This file is too large, over 15 MB'); if (x.kind === 'cv') for (const o of E.docs.filter(o => o.kind === 'cv')) await E.delDoc(o.id);  // one CV of one's own at a time
  await E.write({['doc:' + x.id]: d.b64}); E.docs.push(x); if (x.kind === 'cv') { E.set.cvUse = 'own'; E.save(); } await E.saveDocs(); return x; };
E.delDoc = async id => { E.docs = E.docs.filter(d => d.id !== id); if (!E.docs.some(d => d.kind === 'cv') && E.set.cvUse === 'own') { E.set.cvUse = 'made'; E.save(); } await chrome.storage.local.remove('doc:' + id); return E.saveDocs(); };
E.docData = async id => { const k = 'doc:' + id; return (await chrome.storage.local.get(k))[k] || ''; };
// The file an order means: one that was given along with it, one it names, else the newest in Memory of the kind it speaks of.
const PICTURE = /(?<!\p{L})(?:photo\p{L}*|pictures?|images?|pics?|avatars?|logos?|portraits?|selfies?|screenshots?|banners?|thumbnails?|bilder?|fotos?)(?!\p{L})/iu, PAPER_KIND = [['cv', /(?<!\p{L})(?:cvs?|r[e\u00e9]sum[e\u00e9]s?|curriculum(?: vitae)?|lebenslauf)(?!\p{L})/iu], ['letter', /(?<!\p{L})(?:cover|motivation(?:al)?|application) letters?(?!\p{L})/iu], ['diploma', /(?<!\p{L})(?:diplomas?|certificates?|transcripts?)(?!\p{L})/iu]];
E.fileFor = async (t, text, f = {}) => {
  const src = String(text || ''), low = ' ' + gbxPlain(src) + ' ', fits = l => l.filter(d => fitsAccept(f.accept, d)), newest = l => [...l].sort((a, b) => b.at - a.at), many = f.multiple && /(?<!\p{L})(?:all|both|files|photos|pictures|images|documents)(?!\p{L})/iu.test(src);
  const data = l => Promise.all((many ? l : l.slice(0, 1)).map(async d => ({name: d.name, type: d.type, b64: await E.docData(d.id)}))), none = what => { throw new Error(what + '. Add it with \u201cAdd a file\u201d under the box, or in Memory'); };
  const given = fits(E.docs.filter(d => (t.files || []).includes(d.id))); if (given.length) return Promise.all((f.multiple ? given : given.slice(0, 1)).map(async d => ({name: d.name, type: d.type, b64: await E.docData(d.id)})));
  const called = /[\p{L}\p{N}][\p{L}\p{N}_.()-]*\.(?:png|jpe?g|gif|webp|heic|svg|pdf|docx?|odt|rtf|txt|csv|xlsx?|pptx?|zip|mp[34]|mov|json|xml|md)(?![\p{L}\p{N}])/iu.exec(src); if (called) { const l = fits(E.docs.filter(d => d.name.toLowerCase() === called[0].toLowerCase() || d.name.toLowerCase().endsWith(called[0].toLowerCase()))); return l.length ? data(newest(l)) : none('Memory holds no file called \u201c' + called[0] + '\u201d'); }
  const named = fits(E.docs).filter(d => { const n = gbxPlain(d.name.replace(/\.[a-z0-9]{1,5}$/i, '')).trim(); return n.length > 2 && low.includes(' ' + n + ' '); }); if (named.length) return data(newest(named));
  for (const [kind, rx] of PAPER_KIND) if (rx.test(src)) { const l = fits(E.docs.filter(d => d.kind === kind)); if (l.length) return data(newest(l)); if (kind === 'cv' && E.profile().basics.full_name) { const p = await E.cvFor(null); if (p && fitsAccept(f.accept, p)) return [p]; } return none('Memory holds no ' + {cv: 'CV', letter: 'cover letter', diploma: 'diploma'}[kind]); }
  if (PICTURE.test(src)) { const l = newest(fits(E.docs.filter(d => /^image\//.test(d.type)))); return l.length ? data(l) : none('Memory holds no picture'); }
  const left = newest(fits(E.docs.filter(d => d.kind === 'other'))); if (!left.length) return none('Memory holds no file for this');
  // "the receipt for the fir branches": another file is not handed over instead of it
  const KIND_ = /(?<!\p{L})(?:receipts?|contracts?|certificates?|passports?|licen[cs]es?|tickets?|id\s?cards?|prescriptions?|agreements?|kvittering\p{L}*|quittung\p{L}*|re\u00e7us?|recibos?|scontrin\p{L}*)(?!\p{L})/iu.exec(src), words = low.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && !/^(?:attach|upload|file|files|this|that|with|from|into|please|send|them|here)$/.test(w)), hit = left.filter(d => gbxPlain(d.name.replace(/\.[a-z0-9]{1,5}$/i, '')).split(/[^\p{L}\p{N}]+/u).some(x => x.length > 3 && words.some(w => w === x || (globalThis.gbxSimWord && gbxSimWord(w, x) >= 0.86)))); if (hit.length) return data(hit); if (KIND_ && E.docs.length > 1) return none('None of the files in Memory is the ' + KIND_[0]); return data(left);
};
// papers the agent wrote are kept as long as the task or the application they belong to
E.keepFile = async f => { const id = newId('w'); await E.write({['file:' + id]: {name: f.name, type: f.type, b64: f.b64, at: Date.now()}}); return {id, name: f.name, type: f.type}; };
E.fileData = async id => { const k = 'file:' + id; return (await chrome.storage.local.get(k))[k] || null; };

// Names with letters the standard PDF fonts do not have (\u0141, \u0119, Greek, Cyrillic ...) are printed by Chrome itself, which puts the letters into the file.
const paperCss = `@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;padding:52px 56px;font:13.2px/1.42 Arial,"Segoe UI",sans-serif;color:#1a2234;-webkit-print-color-adjust:exact}h1{font-size:30px;margin:0;line-height:1.15}.t{color:#24489f;font-size:16px;margin:2px 0 6px}.c{color:#404a60;font-size:12.4px}.c a{color:inherit;text-decoration:none}.c span+span:before{content:"  |  ";color:#9aa6c0}
h2{font-size:15px;color:#24489f;border-bottom:1px solid #c9d2e6;padding-bottom:3px;margin:15px 0 6px;break-after:avoid}.e{margin-bottom:8px;break-inside:avoid}.e b{font-size:13.8px}.d{float:right;color:#59627a;font-size:12.4px}.s{color:#404a60}ul{margin:1px 0 0;padding-left:15px}li::marker{color:#7d8db3}p{margin:0 0 11px}.l .d{float:right}`;
const hx = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const cvHtml = (p, L, title) => { let list = false; const out = gbxCvParts(p, L).map(x => x.t === 'name' ? `<h1>${hx(x.text)}</h1>` : x.t === 'title' ? `<div class="t">${hx(x.text)}</div>` : x.t === 'contact' ? `<div class="c">${x.list.map(c => `<span>${c.link ? `<a href="${hx(c.link)}">${hx(c.text)}</a>` : hx(c.text)}</span>`).join('')}</div>` : x.t === 'head' ? `<h2>${hx(x.text)}</h2>` : x.t === 'para' ? `<div>${hx(x.text)}</div>`
  : x.t === 'entry' ? `<div class="e"><span class="d">${hx(x.date)}</span><b>${hx(x.title)}</b>${x.sub ? `<div class="s">${hx(x.sub)}</div>` : ''}${x.points.length ? '<ul>' + x.points.map(q => `<li>${hx(q)}</li>`).join('') + '</ul>' : ''}</div>` : `<div class="l">${x.date ? `<span class="d">${hx(x.date)}</span>` : ''}${x.label ? `<b>${hx(x.label)}:</b> ` : ''}${hx(x.text)}</div>`);
  return `<!doctype html><html lang="${gbxPaperIn(L).tag}"><head><meta charset="utf-8"><title>${hx(title)}</title><style>${paperCss}</style></head><body>${out.join('')}</body></html>`; };
const letterHtml = (text, p, job, L, title, dateLine) => { const b = p.basics; return `<!doctype html><html lang="${gbxPaperIn(L).tag}"><head><meta charset="utf-8"><title>${hx(title)}</title><style>${paperCss}body{padding:64px 72px;font-size:14.4px;line-height:1.5}</style></head><body><b style="font-size:20px">${hx(b.full_name)}</b><div class="c" style="border-bottom:1px solid #c9d2e6;padding-bottom:12px;margin-bottom:22px">${[b.email, b.phone, [b.address, [b.postcode, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).map(x => `<span>${hx(x)}</span>`).join('')}</div>
  <div class="s">${hx(job.company)}</div><div class="s" style="margin-bottom:22px">${hx(dateLine)}</div>${job.title ? `<p><b style="font-size:16.5px">${hx(gbxPaperIn(L).title(job.role || job.title))}</b></p>` : ''}${String(text).split(/\n{2,}/).map(q => { const l = q.split('\n'), b1 = l.filter(x => /^\u2022/.test(x)); return b1.length ? `<p style="margin-bottom:0">${l.filter(x => !/^\u2022/.test(x)).map(hx).join('<br>')}</p><ul style="margin-bottom:11px">${b1.map(x => `<li>${hx(x.slice(1).trim())}</li>`).join('')}</ul>` : `<p>${l.map(hx).join('<br>')}</p>`; }).join('')}</body></html>`; };
async function chromePdf(html) {
  const win = await chrome.windows.create({url: 'about:blank', focused: false, state: 'minimized'}), id = win.tabs[0].id;
  try { for (let i = 0; i < 40 && (await chrome.tabs.get(id)).status !== 'complete'; i++) await sleep(50);
    await chrome.debugger.attach({tabId: id}, '1.3'); const {frameTree} = await cdp(id, 'Page.getFrameTree'); await cdp(id, 'Page.setDocumentContent', {frameId: frameTree.frame.id, html}); await sleep(150);
    const r = await late(chrome.debugger.sendCommand({tabId: id}, 'Page.printToPDF', {printBackground: true, preferCSSPageSize: true, generateTaggedPDF: true}), 20000, 'Chrome did not finish the PDF'); return r.data;
  } finally { await chrome.debugger.detach({tabId: id}).catch(() => {}); await chrome.windows.remove(win.id).catch(() => {}); }
}

// ---------------------------------------------------------------- the CV and the letter
const papersFor = async (words, paper, html) => { if (gbxPlainLetters(words)) { const d = paper(); if (!d.lost) return toB64(await d.bytes()); } return chromePdf(html()); };
E.makeCv = async (job, o = {}) => {
  const p = E.profile(), miss = gbxCvMissing(p); if (miss.length) throw new Error('A CV needs ' + miss.join(' and ') + '. Add it under Memory, or give me a CV you have there');
  const {lang, note} = gbxWriteIn(p, job, o.lang || E.set.letterLang), T = job ? gbxTailor(p, job) : p, text = gbxCvText(T, lang), title = gbxPaperIn(lang).cv + ' ' + p.basics.full_name;
  const b64 = await papersFor(text, () => gbxCvPaper(p, {lang, job}), () => cvHtml(T, lang, title));
  return {name: fileName(title + (job && job.company ? ' - ' + job.company : '')) + '.pdf', type: 'application/pdf', b64, text, lang, note: note || ''};
};
// The CV that is sent: the person's own file if they gave one and want that, otherwise one written for this job.
E.cvFor = async job => { const own = E.set.cvUse === 'own' && E.docs.find(d => d.kind === 'cv'); if (own) return {name: own.name, type: own.type, b64: await E.docData(own.id), own: true, lang: '', note: ''}; return E.makeCv(job); };
E.makeLetter = async (job, o = {}) => {
  const p = E.profile(); if (!p.basics.full_name) throw new Error('A letter needs your name. Add it under Memory');
  if (!p.work.length && !p.education.length && !p.skills.length) throw new Error('A letter needs something about you: a job, an education or a skill. Add it under Memory, or give me a CV you have there');
  const {lang, note} = gbxWriteIn(p, job, o.lang || E.set.letterLang), date = o.date || new Date(), text = o.text || gbxLetter(p, job, {lang, date}), title = gbxPaperIn(lang).file + ' ' + p.basics.full_name;
  const b64 = await papersFor(text + job.title + job.company, () => gbxLetterPaper(text, p, job, {lang, date}), () => letterHtml(text, p, job, lang, title, (p.basics.city ? p.basics.city + ', ' : '') + gbxPaperIn(lang).day(date)));
  return {name: fileName(title + (job.company ? ' - ' + job.company : '')) + '.pdf', type: 'application/pdf', b64, text, lang, note: note || ''};
};
E.handOver = async (t, title, f, o = {}) => { const file = await E.keepFile(f); t.outputs.push({title, text: f.text || '', file, note: [f.note, o.note].filter(Boolean).join(' ')}); E.log(t, {t: 'out', title, text: f.name}); return file; };

// ---------------------------------------------------------------- for the panel
E.part('docs', () => E.docs, true);
Object.assign(API, {
  addEntry(kind, data, value) { return !!E.addEntry(kind, data, value); }, addAll(list, fresh) { return E.addAll(list, fresh); }, editFact(id, data, value) { const f = E.facts.find(x => x.id === id); if (!f) return false; if (f.kind) { f.data = data || f.data; f.value = f.kind === 'summary' ? String(value || '') : gbxFactLine(f); } else f.value = String(value == null ? '' : value); E.changed(); return E.save().then(() => true); },
  async addDoc(d) { return (await E.addDoc(d)).id; }, delDoc(id) { return E.delDoc(id); }, docData(id) { return E.docData(id); }, fileData(id) { return E.fileData(id); },
  cvMissing() { return gbxCvMissing(E.profile()); },
});
E.hook('forget', async () => { E.docs = []; await E.saveDocs(); if (E.set.cvUse === 'own') { E.set.cvUse = 'made'; await E.save(); }
  const gone = Object.keys(await chrome.storage.local.get(null)).filter(k => /^(doc|file):/.test(k)); if (gone.length) await chrome.storage.local.remove(gone);
  E.tasks.forEach(t => t.outputs.forEach(o => { if (o.file) { o.file = null; o.text = '(forgotten)'; } })); await E.saveTasks(); E.changed(); });
// a backup holds the files too: whoever moves to another computer should not have to look for the diploma again
E.backupFiles = async () => { const out = []; for (const d of E.docs) out.push({...d, b64: await E.docData(d.id)}); return out; };
E.hook('restore', async b => { for (const d of b.docs || []) if (d && d.b64 && !E.docs.some(x => x.name === d.name && x.size === d.size)) await E.addDoc(d); });

// ---------------------------------------------------------------- steps: make a CV, write a letter, remind, keep an eye on a page
Object.assign(CAT_OF, {watch: 'navigate'});
// the job a paper is for: none, the one on the page in front, or the one at an address
async function jobFor(t, at) {
  if (!at) return null; if (at !== 'page') await goTo(t, at); await calm(t); const tab = await chrome.tabs.get(t.tabId); if (!readable(tab.url)) throw new Error('Open the page with the job first');
  const ad = await E.readAd(t); if (!ad.ok) throw new Error(ad.why || 'This page does not look like a job'); if (ad.sure < 2) E.log(t, {t: 'note', text: 'This page does not look much like a job advertisement; its text is used anyway.'}); return ad;
}
E.steps.makecv = async (t, s) => { const job = await jobFor(t, s.for), f = await E.makeCv(job || (s.as ? {title: s.as, company: '', text: s.as} : null)); await E.handOver(t, job ? 'CV for ' + [job.title, job.company].filter(Boolean).join(', ') : s.as ? 'CV for work as ' + s.as : 'Your CV', f); act(t, {what: 'write', kind: 'CV', label: f.name, rule: ''}); return {ok: true}; };
E.steps.makeletter = async (t, s) => { const job = await jobFor(t, s.for || 'page'), f = await E.makeLetter(job); await E.handOver(t, 'Letter for ' + [job.title, job.company].filter(Boolean).join(', '), f); act(t, {what: 'write', kind: 'letter', label: f.name, rule: ''}); return {ok: true}; };
E.steps.remind = async (t, s) => { if (!t.plan) return {ok: false, why: 'Say when: for example \u201cRemind me tomorrow at 9 to ' + s.say + '\u201d'}; t.quiet = true; E.tell({kind: 'reminder', title: 'Reminder', text: s.say[0].toUpperCase() + s.say.slice(1), planId: t.plan}); act(t, {what: 'remind', kind: 'you', label: s.say, rule: s.rule || ''}); return {ok: true}; };
// "tell me when ..." without a time is looked at once an hour, until it has happened
E.watchFrom = (text, url) => E.addPlan(text, {kind: 'every', ms: HOUR, from: Date.now()}, {url, name: text.split('\n')[0].slice(0, 60)});
E.steps.watch = async (t, s) => {
  if (!t.plan && E.tellHere) { const r = await E.tellHere(t, s.src || t.text || ''); if (r) return r; }
  const plan = t.plan && E.plans.find(p => p.id === t.plan), url = s.url || t.at || '', mem = plan ? plan.mem : {}; if (!(await permit(t, 'navigate', s.text) === true)) return {ok: false, stop: true};
  if (url && plainUrl((await chrome.tabs.get(t.tabId)).url) !== plainUrl(url)) await goTo(t, url); await calm(t); let r = await again(3, () => probe(t, {type: 'lookat', what: s.what, value: s.value})); if (!r.ok) return {ok: false, why: r.why || 'The page could not be read'};
  const where = r.title + '\n' + (await chrome.tabs.get(t.tabId)).url, say = (title, text) => { t.quiet = true; act(t, {what: 'look', kind: 'page', label: title, rule: s.rule || ''}); t.outputs.push({title, text}); if (plan) E.tell({key: 'plan:' + plan.id, kind: 'watch', title, text, planId: plan.id, taskId: t.id}); return {ok: true}; };
  if (s.what === 'change') { const now = r.lines, was = mem.lines; mem.lines = now; if (plan) E.keep('plans'); const set = new Set(was || []), fresh = was ? now.filter(l => !set.has(l)) : [];
    if (fresh.length || (was && was.length !== now.length)) return say('Changed: ' + r.title, (fresh.length ? 'New on the page:\n' + fresh.slice(0, 12).map(l => '\u2022 ' + l).join('\n') : 'Something was taken away.') + '\n\n' + where); }
  else if (r.hit) { if (plan) { plan.on = false; plan.when = {...plan.when}; plan.next = 0; E.keep('plans'); alarms(); } return say(({below: 'The price is ' + (r.price || '').toLocaleString('nb-NO'), text: 'The page now says \u201c' + s.value + '\u201d', gone: 'The page no longer says \u201c' + s.value + '\u201d', stock: 'It is in stock'})[s.what], where); }
  t.quiet = true; act(t, {what: 'look', kind: 'page', label: s.what === 'below' ? 'the price is ' + (r.price ? r.price.toLocaleString('nb-NO') : 'not shown') : 'nothing new', rule: s.rule || ''}); if (s.what === 'below' && !r.price) return {ok: false, why: 'No price was found on this page'}; return {ok: true};
};
