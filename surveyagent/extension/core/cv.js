// The person's background, and what is written from it: a CV and a letter. Everything here comes from the facts in Memory.
// Lines may be left out or put in another order for a job; nothing is ever added, rounded up or invented.
//   gbxFactKey(name)             which of the known facts a name means: "mobil" -> phone, "last name" -> last_name
//   gbxProfile(facts)            the facts as one background: basics, work, education, skills, languages, ...
//   gbxCvPaper(profile, o)       the CV as a PDF (bytes), for a job if one is given
//   gbxLetter(profile, job, o)   the letter as text, with what it could not say
//   gbxLang(text)                'no' or 'en'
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

  const NO_WORDS = /\b(og|jeg|vi|du|deg|for|til|med|som|er|av|p\u00e5|en|et|det|den|ikke|har|hos|dere|oss|skal|kan|\u00e5|stillingen|arbeid|erfaring|s\u00f8ker|v\u00e5r|v\u00e5re|innen|gode|utdanning)\b/gi, EN_WORDS = /\b(and|the|we|you|your|for|to|with|as|is|of|on|a|an|it|not|have|our|us|will|can|position|work|experience|looking|within|good|education|are|in)\b/gi;
  globalThis.gbxLang = text => { const s = String(text || ''), n = (s.match(NO_WORDS) || []).length + (s.match(/[\u00e6\u00f8\u00e5]/gi) || []).length * 0.5, e = (s.match(EN_WORDS) || []).length; return n > e ? 'no' : 'en'; };

  // ---- the facts as one background
  const first = (...l) => l.find(x => x) || '';
  globalThis.gbxProfile = facts => {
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

  // ---- small fixed words said in the other language; the person's own sentences are never translated
  const WORDS = [['norwegian', 'norsk'], ['english', 'engelsk'], ['swedish', 'svensk'], ['danish', 'dansk'], ['german', 'tysk'], ['french', 'fransk'], ['spanish', 'spansk'], ['italian', 'italiensk'], ['portuguese', 'portugisisk'], ['polish', 'polsk'], ['russian', 'russisk'], ['ukrainian', 'ukrainsk'], ['arabic', 'arabisk'], ['turkish', 'tyrkisk'], ['persian', 'persisk'], ['farsi', 'farsi'], ['kurdish', 'kurdisk'], ['somali', 'somali'], ['tigrinya', 'tigrinja'], ['urdu', 'urdu'], ['hindi', 'hindi'], ['chinese', 'kinesisk'], ['japanese', 'japansk'], ['korean', 'koreansk'], ['dutch', 'nederlandsk'], ['finnish', 'finsk'], ['icelandic', 'islandsk'], ['sami', 'samisk'], ['greek', 'gresk'], ['romanian', 'rumensk'], ['lithuanian', 'litauisk'], ['thai', 'thai'], ['vietnamese', 'vietnamesisk'],
    ['mother tongue', 'morsm\u00e5l'], ['native', 'morsm\u00e5l'], ['native speaker', 'morsm\u00e5l'], ['fluent', 'flytende'], ['very good', 'meget god'], ['good', 'god'], ['basic', 'grunnleggende'], ['intermediate', 'middels'], ['advanced', 'avansert'], ['conversational', 'muntlig'], ['months', 'm\u00e5neder'], ['month', 'm\u00e5ned'], ['weeks', 'uker'], ['week', 'uke'], ['days', 'dager'], ['year', '\u00e5r'], ['years', '\u00e5r']];
  const TO = {no: new Map(WORDS.map(([e, n]) => [e, n])), en: new Map(WORDS.slice().reverse().map(([e, n]) => [n, e]))};
  const say = (s, L, name) => { const t = String(s || ''), whole = TO[L].get(t.toLowerCase().trim()), up = x => name && L === 'en' ? x[0].toUpperCase() + x.slice(1) : x; if (whole) return up(whole); const m = /^(\d+)\s+(\S+)$/.exec(t.trim()); return m && TO[L].get(m[2].toLowerCase()) ? m[1] + ' ' + TO[L].get(m[2].toLowerCase()) : t; };
  globalThis.gbxSay = say; const capital = s => s ? s[0].toUpperCase() + s.slice(1) : s;

  // ---- dates and headings
  const MON = {en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], no: ['jan.', 'feb.', 'mars', 'april', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.']};
  const LONG = {en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], no: ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember']};
  const when = (s, L, table = MON) => { const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(s || ''); return m ? (m[2] ? table[L][m[2] - 1] + ' ' : '') + m[1] : String(s || ''); };
  const span = (x, L) => { const a = when(x.from, L), b = x.to ? when(x.to, L) : x.from ? (L === 'no' ? 'n\u00e5' : 'now') : ''; return a && b && a !== b ? a + ' \u2013 ' + b : a || b; };
  globalThis.gbxSpan = span;
  const HEAD = {en: {summary: 'Profile', work: 'Experience', education: 'Education', skills: 'Skills', languages: 'Languages', certificates: 'Certificates and courses', projects: 'Projects', volunteer: 'Volunteer work', interests: 'Interests', references: 'References', born: 'Born', licence: 'Driving licence'},
    no: {summary: 'Om meg', work: 'Arbeidserfaring', education: 'Utdanning', skills: 'Kompetanse', languages: 'Spr\u00e5k', certificates: 'Sertifikater og kurs', projects: 'Prosjekter', volunteer: 'Verv og frivillig arbeid', interests: 'Interesser', references: 'Referanser', born: 'F\u00f8dt', licence: 'F\u00f8rerkort'}};
  const url = s => /^https?:/.test(s) ? s : 'https://' + s, bareUrl = s => String(s).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

  // The CV as a list of plain pieces, used for the PDF, the text version and the page the person looks at.
  globalThis.gbxCvParts = (p, L = 'en') => {
    const H = HEAD[L], b = p.basics, out = [], head = k => out.push({t: 'head', text: H[k]});
    out.push({t: 'name', text: b.full_name || ''}); if (b.current_title) out.push({t: 'title', text: b.current_title});
    const place = [b.address, [b.postcode, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const c = [b.email && {text: b.email, link: 'mailto:' + b.email}, b.phone && {text: b.phone, link: 'tel:' + b.phone.replace(/[^\d+]/g, '')}, place && {text: place}, b.linkedin && {text: bareUrl(b.linkedin), link: url(b.linkedin)}, b.github && {text: bareUrl(b.github), link: url(b.github)}, b.website && {text: bareUrl(b.website), link: url(b.website)}].filter(Boolean);
    if (c.length) out.push({t: 'contact', list: c});
    if (p.summary) { head('summary'); out.push({t: 'para', text: p.summary}); }
    const entry = (title, sub, x, points) => out.push({t: 'entry', title, sub, date: span(x, L), points: (points || []).filter(Boolean)});
    if (p.work.length) { head('work'); p.work.forEach(w => entry(w.title || w.company, [w.title && w.company, w.place].filter(Boolean).join(', '), w, w.points && w.points.length ? w.points : w.text ? [w.text] : [])); }
    if (p.education.length) { head('education'); p.education.forEach(e => entry([e.degree, e.field].filter(Boolean).join(', ') || e.school, [(e.degree || e.field) && e.school, e.place].filter(Boolean).join(', '), e, [e.grade && (L === 'no' ? 'Karakter: ' : 'Grade: ') + e.grade, ...(e.points || [])])); }
    if (p.projects.length) { head('projects'); p.projects.forEach(e => entry(e.name, e.url ? bareUrl(e.url) : '', {from: e.from || e.year, to: e.to || e.year}, e.text ? [e.text] : [])); }
    if (p.skills.length) { head('skills'); const groups = new Map(); p.skills.forEach(s => { const g = s.group || ''; groups.set(g, [...(groups.get(g) || []), s.name + (s.level ? ' (' + s.level + ')' : '')]); }); for (const [g, l] of groups) out.push({t: 'line', label: g, text: l.join(', ')}); }
    if (p.languages.length) { head('languages'); out.push({t: 'line', text: p.languages.map(x => capital(say(x.name, L, true)) + (x.level ? ' (' + say(x.level, L) + ')' : '')).join(', ')}); }
    if (p.certificates.length || b.drivers_license) { head('certificates'); p.certificates.forEach(x => out.push({t: 'line', text: x.name + (x.by ? ', ' + x.by : ''), date: String(x.year || '')})); if (b.drivers_license && !/^(no|nei|none)$/i.test(b.drivers_license)) out.push({t: 'line', text: H.licence + (/^(yes|ja)$/i.test(b.drivers_license) ? '' : ': ' + b.drivers_license.replace(/^(yes|ja)[, ]+/i, ''))}); }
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
    const L = o.lang || 'en', p = o.job ? gbxTailor(profile, o.job) : profile, b = p.basics, d = gbxPaper({title: 'CV ' + (b.full_name || ''), author: b.full_name, lang: L === 'no' ? 'nb-NO' : 'en', footer: b.full_name, tight});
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
  const join = (l, L) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + (L === 'no' ? ' og ' : ' and ') + l[l.length - 1];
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
    const p = profile, b = p.basics, L = o.lang || 'en', no = L === 'no', at = job.company || '', out = [], date = o.date || new Date(), now = p.work.find(x => !x.to), ad = adWords(job);
    const T = job.role || job.title || (no ? 'stillingen' : 'the position');
    out.push(job.contact ? (no ? 'Hei ' : 'Dear ') + job.contact + ',' : no ? 'Hei,' : at ? 'Dear hiring team at ' + at + ',' : 'Dear hiring team,');
    const since = x => /^\d{4}-\d/.test(x.from || '') ? when(x.from, L, LONG) : x.from || '';
    let open = no ? 'Jeg s\u00f8ker stillingen som ' + T + (at ? ' hos ' + at : '') + '.' : 'I am applying for the position of ' + T + (at ? ' at ' + at : '') + '.';
    if (now && now.title) open += no ? ' I dag jobber jeg som ' + now.title + (now.company ? ' hos ' + now.company : '') + (since(now) ? ', der jeg har v\u00e6rt siden ' + since(now) : '') + '.' : ' I work as ' + now.title + (now.company ? ' at ' + now.company : '') + (since(now) ? ', where I have been since ' + since(now) : '') + '.';
    else if (p.education[0] && !p.work.length) { const e = p.education[0], done = e.to && e.to <= date.toISOString().slice(0, 7), what = [e.degree, e.field].filter(Boolean).join(no ? ' i ' : ' in '); if (what) open += done ? (no ? ' Jeg har ' + what + (e.school ? ' fra ' + e.school : '') + '.' : ' I have completed ' + what + (e.school ? ' at ' + e.school : '') + '.') : no ? ' Jeg holder p\u00e5 med ' + what + (e.school ? ' ved ' + e.school : '') + '.' : ' I am studying ' + what + (e.school ? ' at ' + e.school : '') + '.'; }
    else if (p.work[0]) { const w = p.work[0]; open += no ? ' Sist jobbet jeg som ' + (w.title || '') + (w.company ? ' hos ' + w.company : '') + '.' : ' Most recently I worked as ' + (w.title || '') + (w.company ? ' at ' + w.company : '') + '.'; }
    out.push(open);
    // what they ask for and the person has, with the place it was used
    const m = gbxMatches(p, job).slice(0, 7), groups = new Map(); m.forEach(x => { const k = x.at ? x.at.company || x.at.title : ''; groups.set(k, [...(groups.get(k) || []), x.name]); });
    if (m.length) { const used = [...groups].filter(([k]) => k), rest = groups.get('') || [], bits = [];
      used.slice(0, 3).forEach(([k, l], i) => bits.push(no ? (i ? 'Hos ' + k + ' har jeg brukt ' + join(l, L) + '.' : join(l, L) + ' har jeg brukt hos ' + k + '.') : (i ? 'At ' + k + ' I have used ' + join(l, L) + '.' : 'I have used ' + join(l, L) + ' at ' + k + '.')));
      if (rest.length) bits.push(no ? (used.length ? 'Jeg har ogs\u00e5 kompetanse i ' : 'Dere ber om ' + join(rest, L) + '. Det har jeg kompetanse i.') + (used.length ? join(rest, L) + '.' : '') : used.length ? 'I also know ' + join(rest, L) + '.' : 'You ask for ' + join(rest, L) + ', which I know well enough to list in my CV.');
      out.push((used.length ? (no ? 'Flere av tingene dere ber om, har jeg jobbet med. ' : 'I have worked with several of the things you ask for. ') : '') + bits.join(' ').replace(/^\w/, c => c.toUpperCase())); }
    // the person's own lines that lie closest to this job, word for word
    const lines = [...p.work.flatMap(w => (w.points || []).map(q => ({q, w}))), ...p.projects.filter(x => x.text).map(x => ({q: x.name + ': ' + x.text, w: x})), ...p.volunteer.flatMap(w => (w.points || (w.text ? [w.text] : [])).map(q => ({q, w})))].map(x => ({...x, s: closeness(x.q, ad)})).filter(x => x.s > 0.12).sort((x, y) => y.s - x.s).slice(0, 3);
    if (lines.length) out.push((no ? 'Noe av det jeg har gjort som ligger n\u00e6r denne jobben:' : 'Some of what I have done that is close to this job:') + '\n' + lines.map(x => '\u2022 ' + dot(x.q)).join('\n'));
    if (o.parts) o.parts.fit = out.slice(2).join('\n\n');
    if (b.motivation) out.push(dot(b.motivation.replace(/\{(company|bedrift|firma)\}/gi, at || (no ? 'dere' : 'you')).replace(/\{(title|stilling)\}/gi, T)));
    const pr = [], text = (job.text || '') + ' ' + T;
    if (/f\u00f8rerkort|driv(?:er'?s|ing)?.?licen/i.test(text) && b.drivers_license && !/^(no|nei)/i.test(b.drivers_license)) pr.push(no ? 'Jeg har f\u00f8rerkort' + (/^(ja|yes)$/i.test(b.drivers_license) ? '' : ' klasse ' + b.drivers_license.replace(/^(ja|yes|class|klasse)[, ]*/i, '')) + '.' : 'I have a driving licence' + (/^(ja|yes)$/i.test(b.drivers_license) ? '' : ', class ' + b.drivers_license.replace(/^(ja|yes|class|klasse)[, ]*/i, '')) + '.');
    if (p.languages.length > 1 && /spr\u00e5k|language|norsk|engelsk|norwegian|english/i.test(text)) pr.push(no ? 'Jeg snakker ' + join(p.languages.map(x => say(x.name, L).toLowerCase()), L) + '.' : 'I speak ' + join(p.languages.map(x => capital(say(x.name, L, true))), L) + '.');
    if (b.start_date) pr.push(/^(now|immediately|at once|asap|n\u00e5|straks|umiddelbart|med en gang)/i.test(b.start_date) ? (no ? 'Jeg kan begynne med en gang.' : 'I can start right away.') : (no ? 'Jeg kan begynne ' : 'I can start ') + dateSay(b.start_date, L) + '.');
    else if (b.notice_period) pr.push(/^(0|none|no|ingen)\b/i.test(b.notice_period) ? (no ? 'Jeg har ingen oppsigelsestid.' : 'I have no notice period.') : no ? 'Oppsigelsestiden min er ' + say(b.notice_period, L) + '.' : 'My notice period is ' + say(b.notice_period, L) + '.');
    if (pr.length) out.push(pr.join(' '));
    out.push(no ? 'Jeg forteller gjerne mer i et intervju.' : 'I would be glad to tell you more in an interview.');
    out.push((no ? 'Vennlig hilsen\n' : 'Kind regards,\n') + [b.full_name, b.phone, b.email].filter(Boolean).join('\n'));
    return out.join('\n\n');
  };
  // Which language to write in: the one the advertisement is in, unless the person's own lines are in the other one, because those
  // are used word for word. o.want is the person's own choice in Settings.
  globalThis.gbxWriteIn = (p, job, want) => {
    if (want === 'no' || want === 'en') return {lang: want};
    const own = [p.summary, ...p.work.flatMap(w => w.points || []), ...p.projects.map(x => x.text)].filter(Boolean).join(' '), mine = own.length > 60 ? gbxLang(own) : '', ad = job && (job.text || job.title) ? gbxLang(job.text || job.title) : '';
    return {lang: mine || ad || 'en', note: mine && ad && mine !== ad ? (ad === 'no' ? 'The advertisement is in Norwegian, but your own lines in Memory are in English, so this is too.' : 'The advertisement is in English, but your own lines in Memory are in Norwegian, so this is too.') : ''};
  };
  const dateSay = (s, L) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? (L === 'no' ? +m[3] + '. ' + LONG.no[m[2] - 1] + ' ' + m[1] : +m[3] + ' ' + LONG.en[m[2] - 1] + ' ' + m[1]) : s; };
  globalThis.gbxLetterPaper = (text, profile, job, o = {}) => {
    const L = o.lang || 'en', b = profile.basics, d = gbxPaper({title: (L === 'no' ? 'S\u00f8knad: ' : 'Application: ') + (job.title || ''), author: b.full_name, lang: L === 'no' ? 'nb-NO' : 'en', margin: 68}), date = o.date || new Date();
    d.text(b.full_name || '', {size: 15, font: 'b', color: INK, lead: 20});
    d.parts([b.email && {text: b.email, link: 'mailto:' + b.email}, b.phone && {text: b.phone}, [b.postcode, b.city].filter(Boolean).length && {text: [b.address, [b.postcode, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}].filter(Boolean), {after: 14}); d.rule('c9d2e6'); d.space(20);
    if (job.company) d.text(job.company, {size: 10.5, color: SOFT, lead: 15});
    d.text((b.city ? b.city + ', ' : '') + dateSay([date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'), L), {size: 10.5, color: SOFT, lead: 15, after: 18});
    if (job.title) d.text((L === 'no' ? 'S\u00f8knad p\u00e5 stillingen som ' : 'Application for the position of ') + (job.role || job.title), {size: 12.5, font: 'b', color: INK, lead: 18, after: 10});
    for (const para of String(text).split(/\n{2,}/)) { for (const line of para.split('\n')) { const bullet = /^[\u2022\-*]\s+/.test(line); d.text(line.replace(/^[\u2022\-*]\s+/, ''), {size: 10.8, color: INK, lead: 16, ...(bullet ? {left: 13, mark: '\u2022', hang: 12, mcolor: '7d8db3'} : {})}); } d.space(9); }
    return d;
  };
})();
