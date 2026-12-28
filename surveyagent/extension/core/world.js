// What the words on a page mean, whatever language it is written in. GBX_WORDS (world_words.js) is the dictionary.
//   gbxMeaning('Jetzt kaufen', ['de'])     {buy: 3}   3: exactly that, 2: a short label that holds it, 1: a longer text that holds it
//   gbxSays('Jetzt kaufen', 'buy', langs)  3          the same for one thing, or several: 'send post reply'
//   gbxPageLangs()                         ['de', 'en']  the languages of the page this runs in
//   gbxRisk(label, {langs, submit, form})  'buy', 'remove', 'account', 'submit' or '': what pressing it does to the world
//   gbxAmount('ab 1.299,00 \u20ac')            {n: 1299, cur: 'EUR'}
//   gbxEnglish('Vorname *', ['de'])        'first name *'      gbxCountry('Norwegen', ['de']) 'NO'
//   gbxDays('from 5 May to 12 May')        [{iso: '2027-05-05', from, to}, ...]
//   gbxPrivate('CVV')                      which private thing a name in Memory stands for, or ''
// Pure functions over text, but for gbxPageLangs: the same file runs in pages, in the background and in Node.
(() => {
  const ZERO = [0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xf20, 0x1040, 0x17e0, 0x1810, 0xff10];
  const digits = globalThis.gbxDigits = s => String(s == null ? '' : s).replace(/[^\x00-\x7f]/g, ch => { if (!/\p{Nd}/u.test(ch)) return ch; const c = ch.codePointAt(0), z = ZERO.find(x => c >= x && c < x + 10); return z === undefined ? ch : String(c - z); });
  const plain0 = s => s.normalize('NFKC').toLowerCase().replace(/(?<![\p{L}\p{N}])wi[-\u2010\u2011\s]fi(?![\p{L}\p{N}])/gu, 'wifi').replace(/\u0307/g, '').replace(/\u2019/g, "'").replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}+]+|[^\p{L}\p{N})]+$/gu, '').trim(), plains = new Map();
  const plain = globalThis.gbxPlain = s => { s = String(s == null ? '' : s); if (s.length > 200) return plain0(s); let v = plains.get(s); if (v === undefined) { v = plain0(s); if (plains.size >= 40000) plains.clear(); plains.set(s, v); } return v; };   // remembers its answers
  // Languages that put no spaces between words, or hang small words on the end of others: there a word is looked for anywhere.
  const TIGHT = /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f\u1000-\u109f\u1780-\u17ff\uac00-\ud7af]/;
  const ALIAS = {nb: 'no', nn: 'no', iw: 'he', in: 'id', ji: 'yi', tl: 'fil', cmn: 'zh', yue: 'zh', wuu: 'zh', hbs: 'sr', sh: 'sr', mo: 'ro', arb: 'ar', prs: 'fa', gsw: 'de', lb: 'de', ast: 'es', sco: 'en'};
  globalThis.gbxLangCode = code => { const l = String(code || '').toLowerCase().split(/[-_]/)[0]; return ALIAS[l] || l; };
  const books = {};
  const book = l => { if (books[l]) return books[l];
    const m = new Map(), loose = []; for (const c in GBX_WORDS) for (const w of (GBX_WORDS[c][l] || '').split('|').map(plain)) if (w) { if (!m.has(w)) m.set(w, []); if (!m.get(w).includes(c)) m.get(w).push(c); if (TIGHT.test(w) && w.length > 1) loose.push(w); }
    return (books[l] = {m, loose}); };
  const kept = new Map();
  const meaning = globalThis.gbxMeaning = (text, langs) => {
    langs = langs && langs.length ? langs : ['en']; const key = langs.join() + '|' + text, was = kept.get(key); if (was) return was;
    const s = plain(String(text == null ? '' : text).slice(0, 300)), out = {}, put = (c, n) => { if (!(out[c] >= n)) out[c] = n; };
    if (s) for (const l of langs.includes('en') ? langs : [...langs, 'en']) { const {m, loose} = book(l);
      for (const c of m.get(s) || []) put(c, 3);
      const w = s.split(/[^\p{L}\p{N}\p{M}'.+-]+/u).map(x => x.replace(/^[.'-]+|[.'-]+$/g, '')).filter(Boolean), n = w.length <= 6 ? 2 : 1;
      if (m.size) for (let i = 0; i < w.length; i++) for (let j = 1, p = ''; j <= 6 && i + j <= w.length; j++) { p = p ? p + ' ' + w[i + j - 1] : w[i]; if (p.length < 3) continue; const hit = m.get(p); if (hit) for (const c of hit) put(c, n); }
      if (loose.length && TIGHT.test(s)) for (const x of loose) if (s.includes(x)) for (const c of m.get(x)) put(c, s.length <= x.length + 8 ? 2 : 1); }
    if (kept.size > 4000) kept.clear(); kept.set(key, out); return out; };
  globalThis.gbxSays = (text, what, langs) => { const m = meaning(text, langs); return Math.max(0, ...what.split(' ').map(c => m[c] || 0)); };
  // The usual word for something in a language, to look for or to show.
  globalThis.gbxWord = (concept, lang) => ((GBX_WORDS[concept] || {})[gbxLangCode(lang)] || (GBX_WORDS[concept] || {}).en || '').split('|')[0];
  // The same text in English, as far as the dictionary reaches: what was learned from English pages then holds for the others.
  // Norwegian stays as it is, because the machines learned it as well.
  const inEn = new Map();
  globalThis.gbxEnglish = (text, langs) => { const l = (langs || []).filter(x => x !== 'en' && x !== 'no' && GBX_WORDS.send[x]); if (!l.length || !text) return text || '';
    const key = l.join() + '|' + text, was = inEn.get(key); if (was !== undefined) return was; let s = String(text); const en = c => (GBX_WORDS[c].en || '').split('|')[0], known = book('en').m;
    for (const g of l) { const {m, loose} = book(g);
      if (loose.length && TIGHT.test(s)) { for (const w of [...loose].sort((a, b) => b.length - a.length)) { const i = s.toLowerCase().indexOf(w); if (i >= 0) s = s.slice(0, i) + ' ' + en(m.get(w)[0]) + ' ' + s.slice(i + w.length); } s = s.replace(/ {2,}/g, ' ').trim(); continue; }
      const parts = s.split(/([^\p{L}\p{N}\p{M}'\u2019-]+)/u); let out = '';
      for (let i = 0; i < parts.length; i++) { if (i % 2) { out += parts[i]; continue; } let hit = 0; for (let n = 5; n >= 1 && !hit; n--) { if (!parts[i + 2 * n - 2]) continue; const w = plain(parts.slice(i, i + 2 * n - 1).join('')), c = w.length > 1 && !known.has(w) && m.get(w); if (c) { out += en(c[0]); hit = n; } } if (hit) i += 2 * hit - 2; else out += parts[i]; }
      s = out; }
    if (inEn.size > 6000) inEn.clear(); inEn.set(key, s); return s; };
  // Which languages do these labels speak? The one whose words fit most of them, when it is clear.
  globalThis.gbxGuessLang = labels => { const n = {}, en = book('en').m, set = new Set(labels.map(plain).filter(x => x && x.length < 40).slice(0, 250));
    const all = Object.keys(GBX_WORDS.send); for (const l of all) { if (l === 'en') continue; const m = book(l).m; for (const x of set) if (!en.has(x) && m.has(x)) n[l] = (n[l] || 0) + 1; }
    const e = [...set].filter(x => en.has(x)).length, [a, b] = Object.entries(n).sort((x, y) => y[1] - x[1]);
    return a && a[1] >= 2 && a[1] > e / 2 ? [a[0], a[1], b ? b[1] : 0] : null; };
  globalThis.gbxPageLangs = () => { const d = document.documentElement, said = gbxLangCode(d.lang || (document.querySelector('meta[http-equiv="content-language" i]') || {}).content || ''), k = said + location.href + Math.round(Math.log2(document.getElementsByTagName('*').length + 1)); const was = globalThis.__gbxLangs; if (was && was.k === k) return was.l;
    const labels = [...document.querySelectorAll('button,a,label,input[type=submit],input[type=button],th,[role=button]')].slice(0, 400).map(e => e.value && e.tagName === 'INPUT' ? e.value : e.textContent || '').filter(x => x.length < 60), g = gbxGuessLang(labels);
    const l = [...new Set([g && (g[0] !== said && g[1] > 2) ? g[0] : '', GBX_WORDS.send[said] ? said : '', g ? g[0] : '', 'en'].filter(Boolean))].slice(0, 3); globalThis.__gbxLangs = {k, l}; return l; };

  // What pressing something does to the world outside this browser. form: {search, login, password, card, texts} says what stands in its form.
  const HARMLESS = 'search next continue back close cancel filter sort more show_more show_less menu login ok cart play refresh skip expand collapse select open edit add details help clear', CANCELS = /\bcancel (?:my |the |this |your )?(?:order|booking|reservation|subscription|plan|membership|account|appointment|flight|trip|ticket)|\b(?:close|deactivate|terminate) (?:my |the |this |your )?account|\berase\b/i;
  globalThis.gbxRisk = (label, o = {}) => { const m = meaning(label, o.langs), f = o.form || {}, is = (what, n = 2) => what.split(' ').some(c => m[c] >= n);
    if (f.search && o.submit && !is('buy remove send post', 3)) return '';
    if (is('buy') && !is('add_cart') && !is('orders help details about', 3) && !(o.link && !o.submit)) return 'buy';
    // "Make payment", "Zahlung best\u00e4tigen", "Send $20": the word for paying is a noun here, or only the sum says it
    if (!(o.link && !o.submit) && !/remind|request|receipt|method|history|details?\b|settings|terms|invoice|link\b|info|purring|erinnerung|kvittering|quittung/i.test(label) && ((is('payment', 1) && (is('confirm send', 1) || /\b(?:make|submit|complete|authori[sz]e|process|finish|approve|schedule)\b/i.test(label))) || (is('send confirm', 1) && globalThis.gbxAmounts && gbxAmounts(String(label)).some(a => a.cur || /[$\u20ac\u00a3\u00a5\u20b9]|\b(?:kr|usd|eur|nok|sek|dkk|gbp)\b/i.test(label))))) return 'buy';
    if (o.submit && f.card && !is('back cancel close search', 3)) return 'buy';
    if (o.pays && !HARMLESS.split(' ').some(c => m[c] >= 2) && !is('add_cart remove save checkout coupon share print download help')) return 'buy';  // the main button under the total
    if (is('donate bet transfer deposit withdraw upgrade', 3) && !(o.link && !o.submit)) return 'buy';  // money moves, or a paid plan begins
    if (!(o.link && !o.submit) && /^\W*(?:trash(?:\s?can)?|bin|garbage|rubbish)\W*$/i.test(label)) return 'remove';  // the picture of a bin
    if (CANCELS.test(label) || is('unsubscribe') || (is('block leave_group disconnect deactivate wipe', 3) && !(o.link && !o.submit))) return 'remove';
    if (is('remove') && !is('filter cart search sort')) return 'remove';
    if (o.link && !o.submit) return '';  // it only opens another page
    if (is('signup') || (o.submit && f.password > 1)) return o.submit || f.password ? 'account' : '';
    if (f.login && o.submit) return '';
    if (is('send post reply', 2) || is('confirm', 2) || is('invite approve reject vote merge make_public report sign connect book', 3) || /^(?:finish|complete|tweet|i agree|agree|fullf\u00f8r)\b/i.test(plain(label))) return 'submit';
    if (HARMLESS.split(' ').some(c => m[c] >= 2)) return '';
    return o.submit ? 'submit' : ''; };

  // Things that are nobody's business: they are kept as secrets, never written into a log, and typed only as the limits allow.
  const PRIVATE = [['password', 'password', /pass ?(?:word|code|phrase)|\bpwd\b|\bpin\b|secret|token|api.?key/], ['card_code', 'card_code', /\bcv[vc2]\b|\bcsc\b|security code|card code|kontrollkode/], ['card_date', 'card_date', /\bexp(?:iry|ires|iration)?\b.*|card date|utl\u00f8p/], ['card_name', 'card_name', /name on (?:the )?card|card ?holder/], ['card_number', 'card_number', /(?:credit|debit|bank|visa|master)? ?card(?: ?(?:number|no|nr))?$|kortnummer/],
    ['passport', 'passport', /passport|\bpass ?(?:nr|no|number)\b/], ['bank_account', 'bank_account', /\biban\b|bank ?account|account ?(?:number|no)\b|sort code|routing|\bbic\b|\bswift\b|kontonummer/], ['national_id', 'national_id', /\bssn\b|social security|national (?:id|insurance)|personal (?:number|id)|(?:id|identity) (?:number|no|card)|tax (?:id|number)|\bcpf\b|\bdni\b|\bnie\b|\bpesel\b|\bbsn\b|aadhaar|f\u00f8dselsnummer|personnummer|licen[cs]e number/]];
  globalThis.gbxPrivate = (key, langs) => { const k = plain(String(key || '').replace(/_/g, ' ')), m = meaning(k, langs); const hit = PRIVATE.find(([, , rx]) => rx.test(k)) || PRIVATE.find(([, c]) => m[c] === 3); return hit ? hit[0] : ''; };

  // ---------------------------------------------------------------- countries, months and days, in any language the browser knows
  const DIAL = Object.fromEntries('AF93 AL355 DZ213 AD376 AO244 AG1 AR54 AM374 AW297 AU61 AT43 AZ994 BS1 BH973 BD880 BB1 BY375 BE32 BZ501 BJ229 BM1 BT975 BO591 BA387 BW267 BR55 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 CF236 TD235 CL56 CN86 CO57 KM269 CG242 CD243 CR506 CI225 HR385 CU53 CY357 CZ420 DK45 DJ253 DM1 DO1 EC593 EG20 SV503 GQ240 ER291 EE372 SZ268 ET251 FO298 FJ679 FI358 FR33 GA241 GM220 GE995 DE49 GH233 GI350 GR30 GL299 GD1 GT502 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IL972 IT39 JM1 JP81 JO962 KZ7 KE254 KI686 KP850 KR82 KW965 KG996 LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MH692 MR222 MU230 MX52 FM691 MD373 MC377 MN976 ME382 MA212 MZ258 MM95 NA264 NR674 NP977 NL31 NZ64 NI505 NE227 NG234 MK389 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 PH63 PL48 PT351 PR1 QA974 RO40 RU7 RW250 KN1 LC1 VC1 WS685 SM378 ST239 SA966 SN221 RS381 SC248 SL232 SG65 SK421 SI386 SB677 SO252 ZA27 SS211 ES34 LK94 SD249 SR597 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 TL670 TG228 TO676 TT1 TN216 TR90 TM993 TV688 UG256 UA380 AE971 GB44 US1 UY598 UZ998 VU678 VE58 VN84 YE967 ZM260 ZW263 XK383'.split(' ').map(x => [x.slice(0, 2), x.slice(2)]));
  const ALSO = {usa: 'US', us: 'US', 'united states of america': 'US', america: 'US', uk: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'great britain': 'GB', storbritannia: 'GB', holland: 'NL', korea: 'KR', 'south korea': 'KR', 'czech republic': 'CZ', turkey: 'TR', 'ivory coast': 'CI', uae: 'AE', emirates: 'AE', burma: 'MM', macedonia: 'MK', palestine: 'PS', congo: 'CG', noreg: 'NO', norge: 'NO', 'hong kong': 'HK', macau: 'MO'};
  const namesIn = {}, tag = l => l === 'no' ? 'nb' : l, landsIn = l => { if (namesIn[l]) return namesIn[l]; const m = new Map(); try { const d = new Intl.DisplayNames([tag(l)], {type: 'region'}); for (const c in DIAL) { const n = d.of(c); if (n && n !== c) m.set(plain(n), c); } } catch (e) {} return (namesIn[l] = m); };
  // 'Norwegen' -> 'NO'. langs: the languages to try beside English and Norwegian
  globalThis.gbxCountry = (text, langs = []) => { const s = String(text || '').trim(), p = plain(s); if (!p) return ''; if (/^[A-Z]{2}$/.test(s) && DIAL[s]) return s; if (ALSO[p]) return ALSO[p]; for (const l of new Set(['en', 'no', ...langs])) { const c = landsIn(l).get(p); if (c) return c; } return ''; };
  globalThis.gbxCountryNames = (code, langs = []) => { const out = []; for (const l of new Set([...langs, 'en', 'no'])) for (const [n, c] of landsIn(l)) if (c === code) { try { out.push(new Intl.DisplayNames([tag(l)], {type: 'region'}).of(code)); } catch (e) {} } for (const a in ALSO) if (ALSO[a] === code) out.push(a.length < 4 ? a.toUpperCase() : a.replace(/(?<!\p{L})\p{L}/gu, x => x.toUpperCase())); return [...new Set([...out, code])]; };
  globalThis.gbxDial = code => DIAL[code] || '';
  globalThis.gbxDialled = phone => { const n = String(phone).replace(/^(?:\+|00)|\D/g, ''), first = {1: 'US', 7: 'RU', 39: 'IT', 44: 'GB', 47: 'NO', 61: 'AU', 212: 'MA', 262: 'RE'}; for (let k = 4; k > 0; k--) { const d = n.slice(0, k); if (first[d]) return first[d]; const c = Object.keys(DIAL).find(c => DIAL[c] === d); if (c) return c; } return ''; };
  const monthsIn = {}, months = l => { if (monthsIn[l]) return monthsIn[l]; const m = new Map(); try { for (const month of ['long', 'short']) for (const day of [undefined, 'numeric']) { const f = new Intl.DateTimeFormat(tag(l), {month, day, timeZone: 'UTC', calendar: 'gregory'}); for (let i = 0; i < 12; i++) { const w = plain((f.formatToParts(new Date(Date.UTC(2024, i, 15))).find(x => x.type === 'month') || {}).value); if (w && !/^\d+$/.test(w) && !m.has(w)) m.set(w, i + 1); } } } catch (e) {} return (monthsIn[l] = m); };
  const daysIn = {}, days = l => { if (daysIn[l]) return daysIn[l]; const m = new Map(); try { for (const weekday of ['long', 'short']) { const f = new Intl.DateTimeFormat(tag(l), {weekday, timeZone: 'UTC'}); for (let i = 0; i < 7; i++) { const w = plain(f.format(new Date(Date.UTC(2024, 0, 7 + i)))); if (w.length > 1 && !m.has(w)) m.set(w, i); } } } catch (e) {} return (daysIn[l] = m); };
  globalThis.gbxMonth = (text, langs = ['en']) => { const p = plain(text); for (const l of new Set([...langs, 'en'])) { const m = months(l), hit = m.get(p) || (p.length > 2 && [...m].find(([w]) => w.length > 2 && (w.startsWith(p) || p.startsWith(w) && w.length > 3)) || [])[1]; if (hit) return hit; } return 0; };
  // The day a text speaks of, as 2027-05-05, or ''. now decides which year is meant, and what "tomorrow" is.
  // {iso, from, to}: from and to say where in the text it stands.
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), real = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getMonth() === m - 1 && x.getDate() === d ? x : null; };
  globalThis.gbxDays = (text, langs = ['en'], now = new Date()) => { const s = digits(String(text || '')), low_ = s.toLowerCase(), out = [], L = [...new Set([...langs, 'en'])], put = (d, from, len) => { if (d && !out.some(o => from < o.to && from + len > o.from)) out.push({iso: iso(d), from, to: from + len}); }, plus = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
    const near_ = (m, d) => { const x = real(now.getFullYear(), m, d); return x && x < plus(0) ? real(now.getFullYear() + 1, m, d) : x; }, year = y => y ? (y.length === 2 ? 2000 + +y : +y) : 0; let m; const each = (rx, f) => { rx.lastIndex = 0; while ((m = rx.exec(low_))) f(m); };
    each(/(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/g, m => put(real(+m[1], +m[2], +m[3]), m.index, m[0].length));
    each(/(?<!\d)(\d{4})\s?[\u5e74\ub144]\s?(\d{1,2})\s?[\u6708\uc6d4]\s?(\d{1,2})\s?[\u65e5\uc77c]/g, m => put(real(+m[1], +m[2], +m[3]), m.index, m[0].length)); each(/(?<!\d)(\d{1,2})\s?[\u6708\uc6d4]\s?(\d{1,2})\s?[\u65e5\uc77c]/g, m => put(near_(+m[1], +m[2]), m.index, m[0].length));
    const us = L[0] === 'en' && !/en-(?!us)/i.test(langs[0] || ''); each(/(?<![\d.,])(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/g, m => { let [a, b] = [+m[1], +m[3]]; if ((us && m[2] === '/' && a <= 12) || b > 12) [a, b] = [b, a]; put(real(year(m[4]), b, a), m.index, m[0].length); });
    const names = new Map(), wd = new Map(); for (const l of L) { for (const [w, i] of months(l)) if (!names.has(w)) names.set(w, i); for (const [w, i] of days(l)) if (!wd.has(w)) wd.set(w, i); } const alt = x => [...x.keys()].filter(w => w.length > 2).sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), M = alt(names), W = alt(wd), B = '(?<![\\p{L}\\p{N}])', A = '(?![\\p{L}])';
    const after = new RegExp('(?:' + M + ')\\.?\\s+$', 'u');
    if (M) { each(new RegExp(B + '(\\d{1,2})(?:st|nd|rd|th|er|\u00ba|\\.)?(?:\\s+(?:of|de|del|di)\\s+|\\s*[-.]?\\s*)(' + M + ')\\.?' + A + '(?:(?:\\s+(?:de|del))?,?\\s*(\\d{4}))?', 'gu'), m => after.test(low_.slice(Math.max(0, m.index - 14), m.index)) ? 0 : put(m[3] ? real(+m[3], names.get(m[2]), +m[1]) : near_(names.get(m[2]), +m[1]), m.index, m[0].length));
      each(new RegExp(B + '(' + M + ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s*(\\d{4}))?', 'gu'), m => put(m[3] ? real(+m[3], names.get(m[1]), +m[2]) : near_(names.get(m[1]), +m[2]), m.index, m[0].length)); }
    for (const [c, n] of [['today', 0], ['tomorrow', 1], ['yesterday', -1]]) for (const l of L) for (const w of ((GBX_WORDS[c] || {})[l] || '').split('|')) if (w) { const i = low_.indexOf(w); if (i >= 0 && (TIGHT.test(w) || (!/\p{L}/u.test(low_[i - 1] || ' ') && !/\p{L}/u.test(low_[i + w.length] || ' ')))) put(plus(n), i, w.length); }
    each(/\bin (\d+|a|an|one|two|three) (day|week|month)s?\b|\bom (\d+|en|ei|to|tre) (dag|uke|m\u00e5ned)(?:er)?\b/g, m => { const q = m[1] || m[3], u = m[2] || m[4], n = +q || ({a: 1, an: 1, one: 1, en: 1, ei: 1, two: 2, to: 2, three: 3, tre: 3})[q]; put(/^m/.test(u) ? new Date(now.getFullYear(), now.getMonth() + n, now.getDate()) : plus(n * (/^d/.test(u) ? 1 : 7)), m.index, m[0].length); });
    // "Thursday the 14th", "on the 14th", "Donnerstag, den 14.": the next such day, and with the name of the day the next 14th that is a Thursday
    { const nth = (n, w) => { for (let k = 0; k < 15; k++) { const d = real(now.getFullYear() + Math.floor((now.getMonth() + k) / 12), (now.getMonth() + k) % 12 + 1, n); if (d && d >= plus(0) && (w === undefined || d.getDay() === w)) return d; } return null; }, N_ = '(?!\\s*(?:' + (M || 'x') + '|month|floor|grade|place|street|avenue|row|edition|anniversary|birthday|century|time|one|item|entry|of\\s)(?!\\p{L}))(?![\\p{L}\\d:]|[.,]\\d)';
      if (W) each(new RegExp(B + '(' + W + ')\\.?,?\\s+(?:(?:the|den|le|el|il|dem|dia)\\s+(\\d{1,2})(?:st|nd|rd|th|\\.|\u00ba)?|(\\d{1,2})(?:st|nd|rd|th))' + N_, 'gu'), m => { const n = +(m[2] || m[3]); if (n > 0 && n < 32) put(nth(n, wd.get(m[1])), m.index, m[0].length); });
      each(new RegExp(B + '(?:on|by|until|till|from|before|for|to)\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)' + N_, 'gu'), m => { const n = +m[1], i = m[0].search(/the\s/); if (n > 0 && n < 32) put(nth(n), m.index + i, m[0].length - i); }); }
    if (W) each(new RegExp(B + '((?:this|next|on|coming|neste|til|p\u00e5|den) )?(' + W + ')' + A, 'gu'), m => { const n = (wd.get(m[2]) - now.getDay() + 7) % 7 || 7; put(plus(n + (/next/.test(m[1] || '') && n < 7 && wd.get(m[2]) > now.getDay() ? 7 : 0)), m.index + (m[1] || '').length, m[2].length); });
    for (const d of [...out]) { const said = low_.slice(d.from, d.to), [y, mo, day] = d.iso.split('-').map(Number), num = /^\d{1,2}(?!\d)/.test(said) && !/^\d+[-/.]\d/.test(said);
      if (/^\p{L}/u.test(said) && /\d/.test(said)) { const x = /^\s*(?:to|-|\u2013|\u2014|until|till|through|thru|and|&|til|og|bis|al|au)\s*(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?(?![\d:]|[.,]\d|\s*(?:am|pm|a\.m|p\.m|%|\p{L}*(?:people|person|adult|guest|night|day|hour|ticket|room|star|child|kid)))(?!\s?\p{L}{3,}\s\d)/u.exec(low_.slice(d.to)); if (x && +x[1] <= 31) put(+x[1] > day ? real(y, mo, +x[1]) : real(mo === 12 ? y + 1 : y, mo % 12 + 1, +x[1]), d.to + x[0].length - x[1].length, x[1].length); }
      else if (num) { const x = new RegExp('(?<![\\d:.,])(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s*(?:to|-|\u2013|\u2014|until|till|through|and|&|til|og|bis|al|au|y|e|et|und)\\s*(?:the\\s+)?' + (W ? '(?:(?:' + W + '),?\\s+)?' : '') + '$', 'u').exec(low_.slice(0, d.from)); if (x && +x[1] <= 31) put(+x[1] < day ? real(y, mo, +x[1]) : real(mo === 1 ? y - 1 : y, (mo + 10) % 12 + 1, +x[1]), x.index, x[1].length); } }
    // "Friday, 3 May", "3 May (Friday)": the name of the day belongs to the date and is no second one
    const of_ = d => out.find(o => o !== d && /\d/.test(low_.slice(o.from, o.to)) && (o.from >= d.to ? /^[\s,.]*(?:(?:the|den|le|el|il|de|d\.)\s+)?$/u.test(low_.slice(d.to, o.from)) : o.to <= d.from && /^,?\s*\(?\s*$/u.test(low_.slice(o.to, d.from)))), twice = out.filter(d => wd.has(low_.slice(d.from, d.to))).map(d => [d, of_(d)]).filter(x => x[1]);
    for (const [d, o] of twice) { o.from = Math.min(o.from, d.from); o.to = Math.max(o.to, d.to); out.splice(out.indexOf(d), 1); }
    return out.sort((a, b) => a.from - b.from); };
  globalThis.gbxDay = (text, langs, now) => (gbxDays(text, langs, now)[0] || {}).iso || '';

  // ---------------------------------------------------------------- money and numbers, as they are written round the world
  const SIGN = {'\u20ac': 'EUR', '\u00a3': 'GBP', '\u20b9': 'INR', '\u20bd': 'RUB', '\u20a9': 'KRW', '\u20ba': 'TRY', '\u20ab': 'VND', '\u20aa': 'ILS', '\u0e3f': 'THB', '\u20b4': 'UAH', '\u20b1': 'PHP', '\u20a6': 'NGN', '\u20bf': 'BTC', '\u20b8': 'KZT', '\u20be': 'GEL', '\u17db': 'KHR',
    'r$': 'BRL', 'us$': 'USD', 'a$': 'AUD', 'au$': 'AUD', 'c$': 'CAD', 'ca$': 'CAD', 'nz$': 'NZD', 's$': 'SGD', 'hk$': 'HKD', 'nt$': 'TWD', 'mx$': 'MXN', 'z\u0142': 'PLN', 'k\u010d': 'CZK', 'ft': 'HUF', 'lei': 'RON', '\u043b\u0432': 'BGN', '\u0440\u0443\u0431': 'RUB', '\u0433\u0440\u043d': 'UAH', 'rp': 'IDR', 'rm': 'MYR', 'fr.': 'CHF', 'euro': 'EUR', 'euros': 'EUR', 'dollar': 'USD', 'dollars': 'USD', 'bucks': 'USD', 'pound': 'GBP', 'pounds': 'GBP', 'kroner': '', 'kronor': 'SEK', '\u5186': 'JPY', '\u5143': 'CNY', '\uc6d0': 'KRW', '\u0111': 'VND', 'yen': 'JPY', 'yuan': 'CNY', 'rupees': 'INR', 'rs': 'INR', 'tl': 'TRY',
    '\u062f.\u0625': 'AED', '\u062f\u0631\u0647\u0645': 'AED', '\u0631.\u0633': 'SAR', '\u0631\u064a\u0627\u0644': 'SAR', '\u062a\u0648\u0645\u0627\u0646': 'IRR'};
  const HOME = {'$': {en: 'USD', es: 'USD', pt: 'USD', zh: 'USD'}, 'kr': {no: 'NOK', sv: 'SEK', da: 'DKK', is: 'ISK'}, '\u00a5': {ja: 'JPY', zh: 'CNY'}};
  let CODES = null; const codes = () => CODES || (CODES = new Set((Intl.supportedValuesOf ? Intl.supportedValuesOf('currency') : ['USD', 'EUR', 'GBP', 'NOK', 'SEK', 'DKK', 'JPY', 'CNY', 'INR', 'CHF', 'AUD', 'CAD']).concat(['BTC'])));
  const numberOf = globalThis.gbxNumber = s => { s = digits(s).replace(/[\u066b]/g, '.').replace(/[\u066c\s\u00a0\u202f\u2009'\u2019_]/g, ' ').replace(/(\d) (?=\d{3}(?!\d))/g, '$1').trim(); const x = /-?\d[\d.,]*/.exec(s); if (!x) return null;
    let v = x[0].replace(/[.,]+$/, ''); const c = v.lastIndexOf(','), d = v.lastIndexOf('.'), last = Math.max(c, d), tail = last < 0 ? '' : v.slice(last + 1), many = (v.match(/[.,]/g) || []).length;
    if (last < 0) return +v; const mixed = c >= 0 && d >= 0; if (mixed || (many === 1 && tail.length !== 3) || (many === 1 && /^-?0[.,]/.test(v))) return +(v.slice(0, last).replace(/[.,]/g, '') + '.' + tail); return +v.replace(/[.,]/g, ''); };
  const NUM = "\\d(?:[\\d.,\\u066b\\u066c]|[ \\u00a0\\u202f\\u2009'\\u2019](?=\\d{3}(?!\\d)))*", KNOWN = Object.keys(SIGN).concat('$', 'kr', '\u00a5', '\uffe5').sort((a, b) => b.length - a.length).map(x => x.replace(/[$.]/g, '\\$&')).join('|');
  const MONEY = new RegExp('(?:(?<![\\p{L}])(' + KNOWN + ')|(?<![\\p{L}])([A-Z]{3}))\\.?\\s?(' + NUM + ')|(' + NUM + ')(?:,-|\\.-|:-|,\\u2013)?\\s?(?:(' + KNOWN + ')(?![\\p{L}])|([A-Z]{3})(?![\\p{L}])|(?<=[,.:][-\\u2013])())', 'giu');
  globalThis.gbxAmounts = (text, lang) => { const out = [], s = digits(String(text == null ? '' : text)); MONEY.lastIndex = 0;
    for (let m; (m = MONEY.exec(s)) && out.length < 40;) { const sign = (m[1] || m[5] || '').toLowerCase().replace('\uffe5', '\u00a5'), code = m[2] || m[6] || ''; if (code && !codes().has(code)) { MONEY.lastIndex = m.index + (m[2] ? 3 : (m[4] || '').length || 1); continue; }
      const n = numberOf(m[3] || m[4]); if (n === null || !isFinite(n)) continue; out.push({n, cur: code || (HOME[sign] ? HOME[sign][gbxLangCode(lang)] || (sign === '$' ? 'USD' : sign === '\u00a5' ? 'JPY' : '') : SIGN[sign] || ''), text: m[0].trim(), at: m.index}); }
    return out; };
  globalThis.gbxAmount = (text, lang) => gbxAmounts(text, lang)[0] || null;

  // ---- how a field wants a day written, read from the pattern or the example it shows, in any language: "TT.MM.JJJJ", "jj/mm/aaaa",
  // "MMM d, yyyy", "31.12.2026". Four of the same letter are the year; the month is the group with an m or the letter of its own word.
  //   gbxDayLike('2027-05-03', 'TT.MM.JJJJ') -> '03.05.2027', '' when there is no pattern in the text
  const RUN = '(\\p{L})(\\@{0,3})', PATTERN = new RegExp('(?<![\\p{L}\\p{N}])' + RUN.replace('@', '1') + '([.\\/\\-\\s,]{0,3})' + RUN.replace('@', '4') + '([.\\/\\-\\s,]{0,3})' + RUN.replace('@', '7') + '(?![\\p{L}\\p{N}])', 'iu');
  const MONTHLY = /^[m\u043c\u03bc\u00b5]$/iu, MONTH_TOO = /^[khla]$/iu, MONTH_YEAR = /(?<![\p{L}\p{N}])([m\u043c\u03bc\u00b5])\1?([.\/\- ]{1,3})(\p{L})\3{3}(?![\p{L}\p{N}])/iu, EXAMPLE = /(?<!\d)(\d{1,4})([.\/-])(\d{1,2})\2(\d{4}|\d{1,2})(?!\d)/;
  const local = (y, m, d, lang, o) => new Date(Date.UTC(+y, m - 1, +d)).toLocaleDateString((lang === 'no' ? 'nb' : lang || 'en') + '-u-ca-gregory-nu-latn', {...o, timeZone: 'UTC'});
  globalThis.gbxDayLike = (iso, pattern, lang) => {
    const [y, m, d] = String(iso).split('-'), s = String(pattern || '').slice(0, 300); if (!d || !s) return '';
    const cjk = /[\u5e74\ub144]\s*([\/.-]?)\s*[\u6708\uc6d4]\s*[\/.-]?\s*[\u65e5\uc77c]/u.exec(s); if (cjk) return cjk[1] ? [y, m, d].join(cjk[1]) : /\ub144/.test(s) ? `${y}\ub144 ${+m}\uc6d4 ${+d}\uc77c` : `${y}\u5e74${+m}\u6708${+d}\u65e5`;
    const k = PATTERN.exec(s); if (k) {
      const g = [[k[1], 1 + k[2].length], [k[4], 1 + k[5].length], [k[7], 1 + k[8].length]], years = g.filter(x => x[1] === 4), short = !years.length && g.every(x => x[1] === 2) && g.some(x => MONTHLY.test(x[0])) && k[3];
      const at = years.length ? g.findIndex(x => x[1] === 4 && !MONTHLY.test(x[0])) : short ? (/^[y\u00e5]$/iu.test(g[0][0]) ? 0 : 2) : -1;
      if (at >= 0) { const rest = [0, 1, 2].filter(i => i !== at), mo = rest.find(i => MONTHLY.test(g[i][0])) ?? rest.find(i => MONTH_TOO.test(g[i][0])) ?? 1, da = rest.find(i => i !== mo);
        if (g[da][1] < 3) { const w = []; w[at] = g[at][1] === 4 ? y : y.slice(2); w[da] = g[da][1] === 1 ? String(+d) : d; w[mo] = [String(+m), m, local(y, m, d, lang, {month: 'short'}), local(y, m, d, lang, {month: 'long'})][g[mo][1] - 1]; const dot = (k[6].includes('. ') || (at === 0 && k[6] === '.')) && s[k.index + k[0].length] === '.' ? '.' : ''; return w[0] + k[3] + w[1] + k[6] + w[2] + dot; } } }
    const two = MONTH_YEAR.exec(s); if (two && !/\d/.test(two[0])) return m + two[2] + y;
    const e = EXAMPLE.exec(s.replace(/\\d\{(\d)\}|\[0-9\]\{(\d)\}/g, (x, a, b) => '0'.repeat(+(a || b))).replace(/\\([.\/-])/g, '$1')); if (!e) return '';
    const [, a, sep, b, c] = e, one = a.length === 1 || b.length === 1, D = one ? String(+d) : d, M = one ? String(+m) : m, Y = c.length === 4 ? y : y.slice(2);
    if (a.length === 4) return [y, M, D].join(sep) + (sep === '.' && /^\d{4}\.\d+\.\d+\.(?!\d)/.test(s.slice(s.indexOf(e[0]))) ? '.' : ''); if (a.length === 3) return ''; if (+a > 12) return [D, M, Y].join(sep); if (+b > 12) return [M, D, Y].join(sep);
    const us = local('2026', '03', '22', lang === 'en' ? 'en-US' : lang, {}).startsWith('3'); return sep === '/' && (!lang || lang === 'en') ? '' : (sep === '/' && us ? [M, D, Y] : [D, M, Y]).join(sep); };
  // the short way people who speak this language write a day; in English that would be read in two ways, so there the year comes first
  globalThis.gbxDayShort = (iso, lang) => { const [y, m, d] = iso.split('-'); return !lang || lang === 'en' ? iso : local(y, m, d, lang, {year: 'numeric', month: '2-digit', day: '2-digit'}); };
})();
