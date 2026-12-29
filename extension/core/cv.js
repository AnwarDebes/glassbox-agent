// The person's background, and what is written from it: a CV and a letter. Everything here comes from the facts in Memory.
// Lines may be left out or put in another order for a job; nothing is ever added, rounded up or invented.
//   gbxFactKey(name)             which of the known facts a name means: "mobil" -> phone, "last name" -> last_name
//   gbxProfile(facts)            the facts as one background: basics, work, education, skills, languages, ...
//   gbxCvPaper(profile, o)       the CV as a PDF (bytes), for a job if one is given
//   gbxLetter(profile, job, o)   the letter as text, with what it could not say
//   gbxLang(text)                which of the ten languages of paperwords.js a text is in: 'en', 'no', 'sv', 'da', 'de', 'nl', 'fr', 'es', 'it' or 'pt'
//   gbxPaperIn(lang)             how a paper is dated and headed in one of them
(() => {
  // name of a fact, in English and Norwegian -> the key everything else uses. The order matters: the most special first.
  const KEYS = [['email', /e-?mail|e-?post/], ['phone', /phone|mobil|\btlf|telefon|\btel\b|cell/], ['linkedin', /linked ?in/], ['github', /git ?hub/], ['website', /web ?site|home ?page|nettside|hjemmeside|portfolio|portef\u00f8lje|blog/],
    ['first_name', /(first|given|fore?) ?name|fornavn/], ['middle_name', /middle ?name|mellomnavn/], ['last_name', /(last|family|sur) ?name|etternavn|slektsnavn/], ['preferred_name', /nick ?name|preferred name|kallenavn/],
    ['username', /user ?name|brukernavn|log ?in/], ['password', /pass ?word|passord/],
    ['postcode', /post ?(code|al|nummer|nr)|zip/], ['city', /city|town|by\b|poststed|sted\b/], ['country', /country|\bland\b/], ['region', /county|region|state\b|fylke/], ['address', /address|street|adresse|gate\b/],
    ['birthdate', /birth ?(?:da|year)|(?:date|year) of birth|f\u00f8dsels(?:dato|\u00e5r)|f\u00f8dt|born/], ['age', /\bage\b|\balder\b/], ['gender', /gender|\bsex\b|kj\u00f8nn/], ['nationality', /national|citizen|statsborger/],
    ['notice_period', /notice|oppsigelse/], ['start_date', /start ?da|start\b|available|availability|begynne|tiltred|ledig fra/], ['salary_expectation', /salary|\bpay\b|l\u00f8nn/],
    ['visa_sponsorship', /visa|sponsor/], ['work_permit', /work (permit|permission|authori)|permit|arbeidstillatelse|oppholdstillatelse/], ['relocation', /relocat|flytte/], ['remote_preference', /remote|home office|hjemmekontor|hybrid/],
    ['drivers_license', /driv|licen[sc]e|f\u00f8rerkort|sertifikat klasse/], ['employment_type', /employment type|full.?time|part.?time|stillingsprosent|heltid|deltid/], ['years_experience', /years.*experience|experience.*years|\u00e5rs? erfaring/],
    ['avoid_jobs', /avoid|not interested in|unng\u00e5|ikke interessert|do(?:n.t| not) want|vil ikke ha/], ['wanted_job', /want(?:ed)? (?:job|work|position|title|role)|(?:job|work) (?:i |wanted|wish)|\u00f8nsket (?:jobb|stilling)|looking for|dream job|dr\u00f8mmejobb/], ['wanted_place', /want(?:ed)? place|where i want to work|\u00f8nsket (?:sted|arbeidssted)|work in\b/],
    ['current_title', /^(job )?title$|current (title|job|role|position)|occupation|stilling|yrke/], ['current_company', /current (company|employer)|employer|arbeidsgiver|n\u00e5v\u00e6rende arbeids/],
    ['source', /hear about|heard about|h\u00f8rte om/], ['motivation', /motivation|why i (want|apply)|motivasjon|hvorfor/], ['summary', /summary|about me|om meg|profile|profil/], ['full_name', /^(full |my )?name$|^(fullt )?navn$/]];
  globalThis.gbxFactKey = name => { const s = String(name || '').toLowerCase().replace(/[_-]/g, ' ').trim(); const direct = KEYS.find(([k]) => k === s.replace(/ /g, '_')); if (direct) return direct[0]; const hit = KEYS.find(([, rx]) => rx.test(s)); return hit ? hit[0] : ''; };
  globalThis.GBX_FACT_KEYS = KEYS.map(k => k[0]);

  // which language a text is in: the little words tell it, and the fewer languages share one, the more it says
  const WEIGHT = new Map(), HOLDS = Object.entries(globalThis.GBX_PAPER || {}).map(([l, P]) => { const w = P.little.split(' '); w.forEach(x => WEIGHT.set(x, (WEIGHT.get(x) || 0) + 1)); return [l, new Set(w), P.signs]; });
  globalThis.gbxLang = text => {
    const t = String(text || '').slice(0, 6000).toLowerCase(), n = {}; for (const w of t.match(/\p{L}+/gu) || []) if (WEIGHT.has(w)) for (const [l, set] of HOLDS) if (set.has(w)) n[l] = (n[l] || 0) + 1 / WEIGHT.get(w);
    for (const [l, , signs] of HOLDS) if (signs) n[l] = (n[l] || 0) + Math.min(12, [...t].filter(c => signs.includes(c)).length) * 0.25;
    let best = 'en', most = n.en || 0; for (const l in n) if (n[l] > most + 1e-9) { best = l; most = n[l]; } return best; };

  // ---- the facts as one background
  const first = (...l) => l.find(x => x) || '';
  globalThis.gbxProfile = facts => { facts = (facts || []).map(f => f && !f.kind && /^e-?\s?(?:mail|post)(?:[\s-]?(?:address|adresse?))?$/i.test(String(f.key || '').trim()) && f.key !== 'email' ? {...f, key: 'email'} : f);
    const b = {}, p = {basics: b, summary: '', work: [], education: [], skills: [], languages: [], certificates: [], projects: [], volunteer: [], references: [], interests: [], answers: []};
    for (const f of facts) { if (f.secret || (f.site && !f.kind)) continue;
      const list = {work: 'work', education: 'education', skill: 'skills', language: 'languages', certificate: 'certificates', project: 'projects', volunteer: 'volunteer', reference: 'references', interest: 'interests', answer: 'answers'}[f.kind];
      if (list) { p[list].push({...f.data, id: f.id}); continue; }
      const k = f.kind === 'summary' ? 'summary' : gbxFactKey(f.key); if (k === 'summary') p.summary = f.value; else if (k && !b[k]) b[k] = f.value; else if (!k && !f.kind && f.key && f.value) p.answers.push({q: f.key, a: f.value, id: f.id, name: true}); }  // a fact with a name of its own answers the question that holds its name
    if (!b.full_name && (b.first_name || b.last_name)) b.full_name = [b.first_name, b.middle_name, b.last_name].filter(Boolean).join(' ');
    if (b.full_name) { const w = b.full_name.trim().split(/\s+/); if (!b.first_name) b.first_name = w.length > 2 ? w.slice(0, -1).join(' ') : w[0]; if (!b.last_name && w.length > 1) b.last_name = w[w.length - 1]; }
    const key = x => String(x.to || '9999') + '|' + String(x.from || '');  // what still goes on comes first, then the latest
    p.work.sort((x, y) => key(y).localeCompare(key(x))); p.education.sort((x, y) => key(y).localeCompare(key(x))); p.projects.sort((x, y) => String(y.year || y.to || '').localeCompare(String(x.year || x.to || '')));
    const now = p.work.find(x => !x.to); if (now) { if (!b.current_title) b.current_title = now.title || ''; if (!b.current_company) b.current_company = now.company || ''; }
    return p;
  };
  // years of work, counted from the periods themselves, overlaps once
  globalThis.gbxYears = (work, now = new Date()) => {
    const num = (s, end) => { const m = /(\d{4})(?:-(\d{1,2}))?/.exec(s || ''); return m ? +m[1] * 12 + (m[2] ? +m[2] - (end ? 0 : 1) : end ? 12 : 0) : null; }, t = now.getFullYear() * 12 + now.getMonth() + 1;
    const spans = work.map(w => [num(w.from), w.to ? num(w.to, true) : t]).filter(([a, b]) => a && b && b >= a).sort((x, y) => x[0] - y[0]); let sum = 0, end = 0;
    for (const [a, b] of spans) { sum += Math.max(0, Math.min(b, t) - Math.max(a, end)); end = Math.max(end, b); } return sum / 12;
  };

  // ---- words that mean the same thing for this purpose
  const STOPW = new Set('and the a an of to in for on with as at by or is are be we you our your i my it this that from will can have has not also very well more other new all any who og i p\u00e5 til for med som av en et ei det den de er har kan vil skal vi du deg din v\u00e5r oss om ved fra eller ikke ogs\u00e5 samt andre alle ulike godt god gode meg jeg min mine hos inn ut over under etter innen'.split(' '));
  const stem = w => { w = w.toLowerCase(); if (w.length < 5 || /\d/.test(w)) return w; return w.replace(/(ingene|ingen|inger|elsene|elsen|ningen|heten|heter|erne|ene|ers|ing|ed|es|en|er|et|e|s)$/, m => w.length - m.length >= 4 ? '' : m); };
  const words = s => (String(s || '').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.]*/gu) || []).map(w => w.replace(/\.+$/, '')).filter(w => w && !STOPW.has(w));
  globalThis.gbxStem = stem; globalThis.gbxContentWords = words;
  // is this skill or phrase named in the text? As whole words, whatever their ending.
  globalThis.gbxNamed = (phrase, text) => { const a = words(phrase).map(stem), t = (Array.isArray(text) ? text : words(text)).map(stem); if (!a.length) return false; for (let i = 0; i + a.length <= t.length; i++) if (a.every((w, j) => t[i + j] === w)) return true; return false; };
  // how close a line of the person's own is to what the advertisement talks about: rare words count more
  const closeness = (line, ad) => { const seen = new Set(); let s = 0; for (const w of words(line)) { const k = stem(w); if (seen.has(k)) continue; seen.add(k); const n = ad.get(k); if (n) s += 1 / Math.sqrt(1 + (COMMON.has(k) ? 12 : 0)); } return s / Math.sqrt(4 + seen.size); };
  const COMMON = new Set('arbeid work jobb job oppgav task ansvar responsib team erfar experienc bruk use lag make bedrift company kund customer prosjekt project dag day \u00e5r year sted place person menneske people person samarbeid utvikl develop'.split(' ').map(stem));
  const adWords = job => { const m = new Map(); for (const w of words((job.title || '') + ' ' + (job.title || '') + ' ' + (job.text || ''))) { const k = stem(w); m.set(k, (m.get(k) || 0) + 1); } return m; };
  globalThis.gbxCloseness = (line, job) => closeness(line, adWords(job));

  // The same background seen from one job: what is closest to it comes first; of older jobs only the closest lines are kept.
  globalThis.gbxTailor = (p, job) => {
    if (!job || !(job.text || job.title)) return p;
    const ad = adWords(job), by = f => (a, b) => closeness(f(b), ad) - closeness(f(a), ad), adw = words((job.title || '') + ' ' + (job.text || ''));
    const named = s => gbxNamed(s.name || s, adw);
    return {...p, work: p.work.map((w, i) => { const pts = [...(w.points || [])].sort(by(x => x)); return {...w, points: i < 2 ? pts : pts.slice(0, 2)}; }), skills: [...p.skills].sort((a, b) => named(b) - named(a)), projects: [...p.projects].sort(by(x => (x.name || '') + ' ' + (x.text || '')))};
  };

  // ---- small fixed words said in another language; the person's own sentences are never translated. The names of languages, months and
  // units come from the browser itself, the rest from paperwords.js.
  const PAPER = globalThis.GBX_PAPER || {}, sayIn = L => PAPER[L] || PAPER.en, tags = new Map(), namesIn = tag => { if (!tags.has(tag)) tags.set(tag, new Intl.DisplayNames([tag], {type: 'language'})); return tags.get(tag); };
  const CODES = 'en no sv da de nl fr es it pt fi is pl cs sk hu ro bg el ru uk be sr hr bs sl mk sq lt lv et tr az ka hy he ar fa ur hi bn pa gu ta te ml mr ne si th vi id ms fil zh ja ko so sw am ti ku ps yo ig ha zu af cy ga eu ca gl mt lb se'.split(' ');
  const ALSO = {farsi: 'fa', mandarin: 'zh', tagalog: 'fil', sami: 'se', samisk: 'se', tigrinja: 'ti'};
  let codes = null; const langCode = s => { if (!codes) { codes = new Map(Object.entries(ALSO)); for (const P of Object.values(PAPER)) for (const c of CODES) codes.set(String(namesIn(P.tag).of(c)).toLowerCase(), c); } return codes.get(String(s).toLowerCase().trim()); };
  const UNITS = [['day', /^(?:days?|dag(?:er|ar|e|en)?|tage?n?|jours?|d[i\u00ed]as?|giorn[oi])$/], ['week', /^(?:weeks?|uker?|veck(?:a|or)|uger?|wochen?|weken?|semaines?|semanas?|settiman[ae])$/], ['month', /^(?:months?|m\u00e5neder?|m\u00e5ned|m\u00e5nad(?:er)?|maanden?|maand|monate?n?|mois|mes(?:es)?|mes[ei]|m\u00eas)$/], ['year', /^(?:years?|\u00e5r|jahre?n?|jaar|jaren|ans?|ann\u00e9es?|a\u00f1os?|ann[oi]|anos?)$/]];
  const ONE = /^(?:an?|one|en|et|ett|ein|eine|einen|een|une?|una?|uno|um|uma)$/;
  const say = (s, L, name) => {
    const t = String(s || '').trim(), low = t.toLowerCase(), P = sayIn(L); if (!P || !t) return t;
    if (name) { const c = langCode(low); return c ? namesIn(P.tag).of(c) : t; }
    if (/^(?:mother tongue|native speaker)$/.test(low)) return P.levels[0]; for (const Q of Object.values(PAPER)) { const i = Q.levels.findIndex(x => x.toLowerCase() === low); if (i >= 0) return P.levels[i]; }
    const m = /^(\d+|\p{L}+)\s+(\p{L}+)$/u.exec(low), n = m && (/^\d/.test(m[1]) ? +m[1] : ONE.test(m[1]) ? 1 : 0), u = n && UNITS.find(([, rx]) => rx.test(m[2])); return u ? new Intl.NumberFormat(P.tag, {style: 'unit', unit: u[0], unitDisplay: 'long'}).format(n) : t; };
  globalThis.gbxSay = say; const capital = s => s ? s[0].toUpperCase() + s.slice(1) : s;

  // ---- dates and headings
  const day_ = (y, m, d, L, o) => { const {tag} = sayIn(L); return new Date(Date.UTC(+y, m - 1, d)).toLocaleDateString(tag !== 'en' ? tag : o.day ? 'en-GB' : 'en-US', {...o, year: 'numeric', timeZone: 'UTC'}); };
  const when = (s, L, how = 'short') => { const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(s || ''); return m ? m[2] ? day_(m[1], m[2], 15, L, {month: how}) : m[1] : String(s || ''); };
  const dateSay = (s, L) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? day_(m[1], m[2], m[3], L, {day: 'numeric', month: 'long'}) : s; };
  const span = (x, L) => { const a = when(x.from, L), b = x.to ? when(x.to, L) : x.from ? sayIn(L).now : ''; return a && b && a !== b ? a + ' \u2013 ' + b : a || b; };
  globalThis.gbxSpan = span;
  const isoDay = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'), titled = (t, L) => { const x = sayIn(L).title; return typeof x === 'function' ? x(t) : x + t; };
  globalThis.gbxPaperIn = L => { const P = sayIn(L); return {tag: P.tag === 'nb' ? 'nb-NO' : P.tag, cv: P.cv, file: P.file, short: P.short, you: P.you, title: t => titled(t, L), day: d => dateSay(typeof d === 'string' ? d : isoDay(d), L)}; };
  const PARTS = ['summary', 'work', 'education', 'skills', 'languages', 'certificates', 'projects', 'volunteer', 'interests', 'references', 'licence'];
  const url = s => /^https?:/.test(s) ? s : 'https://' + s, bareUrl = s => String(s).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

  // "yes, class B", "Klasse B", "ja": which class it is, or nothing
  const NONE = /^(?:no|nei|nej|nein|nee|non|n\u00e3o|none|ingen|keine|geen|aucun|ninguno|nessuna?|nenhuma?)(?![\p{L}])/iu, classOf = s => String(s).trim().replace(/^(?:yes|ja|oui|s[i\u00ed\u00ec]|sim)(?![\p{L}])[, ]*/iu, '').replace(/^(?:class|klasse?|kategori[ea]?|categor[i\u00ed]a|categorie|cat\u00e9gorie|clase|permis|patente|beh\u00f6righet)(?![\p{L}])[: ]*/iu, '').trim();

  // The CV as a list of plain pieces, used for the PDF, the text version and the page the person looks at.
  globalThis.gbxCvParts = (p, L = 'en') => {
    const P = sayIn(L), H = Object.fromEntries(PARTS.map((k, i) => [k, P.head[i]])), b = p.basics, out = [], head = k => out.push({t: 'head', text: H[k]});
    out.push({t: 'name', text: b.full_name || ''}); if (b.current_title) out.push({t: 'title', text: b.current_title});
    const place = [b.address, [b.postcode, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const c = [b.email && {text: b.email, link: 'mailto:' + b.email}, b.phone && {text: b.phone, link: 'tel:' + b.phone.replace(/[^\d+]/g, '')}, place && {text: place}, b.linkedin && {text: bareUrl(b.linkedin), link: url(b.linkedin)}, b.github && {text: bareUrl(b.github), link: url(b.github)}, b.website && {text: bareUrl(b.website), link: url(b.website)}].filter(Boolean);
    if (c.length) out.push({t: 'contact', list: c});
    if (p.summary) { head('summary'); out.push({t: 'para', text: p.summary}); }
    const entry = (title, sub, x, points) => out.push({t: 'entry', title, sub, date: span(x, L), points: (points || []).filter(Boolean)});
    if (p.work.length) { head('work'); p.work.forEach(w => entry(w.title || w.company, [w.title && w.company, w.place].filter(Boolean).join(', '), w, w.points && w.points.length ? w.points : w.text ? [w.text] : [])); }
    if (p.education.length) { head('education'); p.education.forEach(e => entry([e.degree, e.field].filter(Boolean).join(', ') || e.school, [(e.degree || e.field) && e.school, e.place].filter(Boolean).join(', '), e, [e.grade && P.grade + ': ' + e.grade, ...(e.points || [])])); }
    if (p.projects.length) { head('projects'); p.projects.forEach(e => entry(e.name, e.url ? bareUrl(e.url) : '', {from: e.from || e.year, to: e.to || e.year}, e.text ? [e.text] : [])); }
    if (p.skills.length) { head('skills'); const groups = new Map(); p.skills.forEach(s => { const g = s.group || ''; groups.set(g, [...(groups.get(g) || []), s.name + (s.level ? ' (' + s.level + ')' : '')]); }); for (const [g, l] of groups) out.push({t: 'line', label: g, text: l.join(', ')}); }
    if (p.languages.length) { head('languages'); out.push({t: 'line', text: p.languages.map(x => capital(say(x.name, L, true)) + (x.level ? ' (' + say(x.level, L) + ')' : '')).join(', ')}); }
    if (p.certificates.length || b.drivers_license) { head('certificates'); p.certificates.forEach(x => out.push({t: 'line', text: x.name + (x.by ? ', ' + x.by : ''), date: String(x.year || '')})); if (b.drivers_license && !NONE.test(b.drivers_license)) out.push({t: 'line', text: H.licence + (classOf(b.drivers_license) ? ': ' + classOf(b.drivers_license) : '')}); }
    if (p.volunteer.length) { head('volunteer'); p.volunteer.forEach(e => entry(e.title || e.org, e.title ? e.org || '' : '', e, e.points && e.points.length ? e.points : e.text ? [e.text] : [])); }
    if (p.interests.length) { head('interests'); out.push({t: 'line', text: p.interests.map(x => x.name).join(', ')}); }
    if (p.references.length) { head('references'); p.references.forEach(r => out.push({t: 'line', text: [r.name, r.title, r.company, r.phone, r.email].filter(Boolean).join(', ')})); }
    return out;
  };
  globalThis.gbxCvText = (p, L = 'en') => gbxCvParts(p, L).map(x => x.t === 'head' ? '\n' + x.text.toUpperCase() : x.t === 'contact' ? x.list.map(c => c.text).join(' | ') : x.t === 'entry' ? [x.title + (x.date ? '  (' + x.date + ')' : ''), x.sub, ...x.points.map(q => '- ' + q)].filter(Boolean).join('\n') : (x.label ? x.label + ': ' : '') + x.text + (x.date ? '  ' + x.date : '')).join('\n').trim();
  // What a CV cannot do without. An empty list means it can be made.
  globalThis.gbxCvMissing = p => [!p.basics.full_name && 'your name', !p.basics.email && !p.basics.phone && 'an e-mail address or a phone number', !p.work.length && !p.education.length && 'at least one job or one education'].filter(Boolean);

  const INK = '1a2234', SOFT = '404a60', ACC = '24489f';
  // A last page with only a few lines on it is pulled together onto the one before, if a little less air is enough for that.
  globalThis.gbxCvPaper = (profile, o = {}) => {
    const loose = cvPaper(profile, o, 1), n = loose.pages.length; if (n < 2 || loose.y < 420) return loose;
    for (const tight of [0.96, 0.92, 0.88]) { const d = cvPaper(profile, o, tight); if (d.pages.length < n) return d; }
    return loose;
  };
  const cvPaper = (profile, o, tight) => {
    const L = o.lang || 'en', p = o.job ? gbxTailor(profile, o.job) : profile, b = p.basics, d = gbxPaper({title: sayIn(L).cv + ' ' + (b.full_name || ''), author: b.full_name, lang: gbxPaperIn(L).tag, footer: b.full_name, tight});
    for (const x of gbxCvParts(p, L)) {
      if (x.t === 'name') d.text(x.text, {size: 23, font: 'b', color: INK, lead: 27});
      else if (x.t === 'title') d.text(x.text, {size: 12, color: ACC, lead: 17});
      else if (x.t === 'contact') { d.space(3); d.parts(x.list, {after: 5}); }
      else if (x.t === 'head') { d.space(10); d.keep(58); d.text(x.text, {size: 11.5, font: 'b', color: ACC, lead: 16}); d.space(1.5); d.rule('c9d2e6'); d.space(4); }
      else if (x.t === 'para') d.text(x.text, {size: 10, color: INK, lead: 14.2});
      else if (x.t === 'entry') { d.keep(x.points.length ? 46 : 30); d.text(x.title, {size: 10.5, font: 'b', color: INK, lead: 15, right: x.date, rsize: 9.5}); if (x.sub) d.text(x.sub, {size: 10, color: SOFT, lead: 13.6}); x.points.forEach(q => d.text(q, {size: 10, color: INK, lead: 13.8, left: 11, mark: '\u2022', mcolor: '7d8db3'})); d.space(6); }
      else if (x.t === 'line') d.text(x.text, {size: 10, color: INK, lead: 14.4, right: x.date || '', label: x.label ? x.label + ':' : ''});
    }
    return d;
  };

  // ---- the letter
  const join = (l, L) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' ' + (L === 'es' && /^h?i(?!e)/i.test(l[l.length - 1]) ? 'e' : sayIn(L).and) + ' ' + l[l.length - 1];
  const dot = s => { s = String(s).trim(); return /[.!?]$/.test(s) ? s : s + '.'; };
  // Which of the person's own skills does the advertisement name, and where were they used?
  globalThis.gbxMatches = (p, job) => {
    const ad = words((job.title || '') + ' ' + (job.text || '')), have = [], seen = new Set();
    for (const s of p.skills) { const k = words(s.name).map(stem).join(' '); if (!k || seen.has(k) || !gbxNamed(s.name, ad)) continue; seen.add(k);
      const at = [...p.work, ...p.projects.map(x => ({...x, company: x.name, points: [x.text], project: true}))].find(w => gbxNamed(s.name, [w.title, ...(w.points || []), ...(w.skills || []), w.text].filter(Boolean).join(' '))); have.push({name: s.name, at: at || null}); }
    return have;
  };
  // o.parts, when given, is filled with the paragraphs that say why the person fits, for a form that asks just that
  globalThis.gbxLetter = (profile, job, o = {}) => {
    const p = profile, b = p.basics, L = o.lang || 'en', P = sayIn(L), at = job.company || '', out = [], date = o.date || new Date(), now = p.work.find(x => !x.to), ad = adWords(job), T = job.role || job.title || '';
    out.push(job.contact ? P.dear(job.contact) : P.hello(at));
    const since = x => /^\d{4}-\d/.test(x.from || '') ? when(x.from, L, 'long') : x.from || '', open = [P.apply(T, at)];
    if (now && now.title) open.push(P.work(now.title, now.company || '', since(now)));
    else if (p.education[0] && !p.work.length) { const e = p.education[0], done = e.to && e.to <= date.toISOString().slice(0, 7), what = [e.degree, e.field].filter(Boolean).join(' ' + P.in + ' '); if (what) open.push((done ? P.done : P.study)(what, e.school || '')); }
    else if (p.work[0] && p.work[0].title) open.push(P.last(p.work[0].title, p.work[0].company || ''));
    out.push(open.join(' '));
    // what they ask for and the person has, with the place it was used
    const m = gbxMatches(p, job).slice(0, 7), groups = new Map(); m.forEach(x => { const k = x.at ? x.at.company || x.at.title : ''; groups.set(k, [...(groups.get(k) || []), x.name]); });
    if (m.length) { const used = [...groups].filter(([k]) => k), rest = groups.get('') || [], bits = used.length ? [P.several] : [];
      used.slice(0, 3).forEach(([k, l], i) => bits.push(capital(P.used(k, join(l, L), !i)))); if (rest.length) bits.push((used.length ? P.also : P.ask)(join(rest, L))); out.push(bits.join(' ')); }
    // the person's own lines that lie closest to this job, word for word
    const lines = [...p.work.flatMap(w => (w.points || []).map(q => ({q, w}))), ...p.projects.filter(x => x.text).map(x => ({q: x.name + ': ' + x.text, w: x})), ...p.volunteer.flatMap(w => (w.points || (w.text ? [w.text] : [])).map(q => ({q, w})))].map(x => ({...x, s: closeness(x.q, ad)})).filter(x => x.s > 0.12).sort((x, y) => y.s - x.s).slice(0, 3);
    if (lines.length) out.push(P.near + '\n' + lines.map(x => '\u2022 ' + dot(x.q)).join('\n'));
    if (o.parts) o.parts.fit = out.slice(2).join('\n\n');
    if (b.motivation) out.push(dot(b.motivation.replace(/\{(company|bedrift|firma)\}/gi, at || P.you).replace(/\{(title|stilling)\}/gi, T)));
    const pr = [], text = (job.text || '') + ' ' + T;
    if (b.drivers_license && !NONE.test(b.drivers_license) && /f\u00f8rerkort|k\u00f8rekort|k\u00f6rkort|driv(?:er'?s|ing)?.?licen|f\u00fchrerschein|rijbewijs|permis (?:de conduire|b(?!\p{L}))|(?:carn\u00e9|permiso) de conducir|patente|carta de condu|carteira de (?:motorista|habilita)|(?<!\p{L})cnh(?!\p{L})/iu.test(text)) pr.push(P.licence(classOf(b.drivers_license)));
    if (p.languages.length > 1 && (/spr\u00e5k|sprog|sprach|language|taal|talen|langue|idioma|lingu|l\u00edngua/iu.test(text) || p.languages.some(x => { const c = langCode(x.name); return c && new RegExp('(?<!\\p{L})' + namesIn(sayIn(gbxLang(text)).tag).of(c) + '(?!\\p{L})', 'iu').test(text); }))) pr.push(P.speak(join(p.languages.map(x => say(x.name, L, true)), L)));
    if (b.start_date) pr.push(/^(?:now|immediately|at once|asap|n\u00e5|straks|umiddelbart|med en gang|sofort|direct|per direct|omg\u00e5ende|imm\u00e9diatement|inmediat|de inmediato|subito|imediat)/i.test(b.start_date) ? P.soon : P.start(dateSay(b.start_date, L)));
    else if (b.notice_period) pr.push(/^0(?!\d)/.test(b.notice_period) || NONE.test(b.notice_period) ? P.free : P.notice(say(b.notice_period, L)));
    if (pr.length) out.push(pr.join(' '));
    out.push(P.glad, P.bye + '\n' + [b.full_name, b.phone, b.email].filter(Boolean).join('\n'));
    return out.join('\n\n');
  };
  // Which language to write in: the one the advertisement is in, unless the person's own lines are in another one, because those are used
  // word for word. want is the person's own choice under Controls.
  globalThis.gbxWriteIn = (p, job, want) => {
    if (PAPER[want]) return {lang: want};
    const own = [p.summary, ...p.work.flatMap(w => w.points || []), ...p.projects.map(x => x.text)].filter(Boolean).join(' '), mine = own.length > 60 ? gbxLang(own) : '', ad = job && (job.text || job.title) ? gbxLang(job.text || job.title) : '', en = l => namesIn('en').of(l);
    return {lang: mine || ad || 'en', note: mine && ad && mine !== ad ? `The advertisement is in ${en(ad)}, but your own lines in Memory are in ${en(mine)}, so this is too.` : ''};
  };
  globalThis.gbxLetterPaper = (text, profile, job, o = {}) => {
    const L = o.lang || 'en', b = profile.basics, d = gbxPaper({title: sayIn(L).file + (job.title ? ': ' + job.title : ''), author: b.full_name, lang: gbxPaperIn(L).tag, margin: 68}), date = o.date || new Date();
    d.text(b.full_name || '', {size: 15, font: 'b', color: INK, lead: 20});
    d.parts([b.email && {text: b.email, link: 'mailto:' + b.email}, b.phone && {text: b.phone}, [b.postcode, b.city].filter(Boolean).length && {text: [b.address, [b.postcode, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}].filter(Boolean), {after: 14}); d.rule('c9d2e6'); d.space(20);
    if (job.company) d.text(job.company, {size: 10.5, color: SOFT, lead: 15});
    d.text((b.city ? b.city + ', ' : '') + dateSay(isoDay(date), L), {size: 10.5, color: SOFT, lead: 15, after: 18});
    if (job.title) d.text(titled(job.role || job.title, L), {size: 12.5, font: 'b', color: INK, lead: 18, after: 10});
    for (const para of String(text).split(/\n{2,}/)) { for (const line of para.split('\n')) { const bullet = /^[\u2022\-*]\s+/.test(line); d.text(line.replace(/^[\u2022\-*]\s+/, ''), {size: 10.8, color: INK, lead: 16, ...(bullet ? {left: 13, mark: '\u2022', hang: 12, mcolor: '7d8db3'} : {})}); } d.space(9); }
    return d;
  };
})();
