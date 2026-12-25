// An order or a page in another language meets the core in English, word by word, from a table that a person can read and correct
// (bridge_words.js, made from train/bridge_words.txt). A word that is not in the table stays as it is: nothing is guessed.
//   gbxBridge('Slett fakturaen fra Baxter', {langs: ['no']})   {text: 'Delete the invoice from Baxter', lang: 'no', also: [['invoice', 'fakturaen'], ...],
//                                                               back(words): the same words as the person wrote them}, or null for an English text
//   gbxToEnglish('Faktura slettet', 'no')                      'Invoice deleted': a label or a line of a page
(() => {
  const LANGS = ['en', 'no', 'sv', 'da', 'de', 'nl', 'fr', 'es', 'it', 'pt'], NORTH = /^(?:no|sv|da)$/, WEST = /^(?:de|nl)$/, SOUTH = /^(?:fr|es|it|pt)$/;
  const low = s => String(s).normalize('NFC').toLowerCase().replace(/[\u2018\u2019`\u00b4]/g, "'").replace(/\s+/g, ' ').trim();
  const fold = s => low(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/\u00df/g, 'ss').replace(/\u00f8/g, 'o').replace(/\u00e6/g, 'ae');

  // ---- the forms of a word: "ending>new ending", + the plural, * with "the" in it
  const forms = s => s.trim().split(/\s+/).map(x => { const [a, b] = x.split('>'); return {re: new RegExp(a + '$', 'u'), to: b.replace(/[+*]+$/, ''), pl: /\+/.test(b), def: /\*/.test(b)}; });
  const NOUN = {
    en: forms('>s+ y>ies+ (s|x|ch|sh)>$1es+'),
    no: forms('>en* >et* >a* >er+ >ene+* >e+ >ne+* >r+ e>en* e>et* e>a* e>er+ e>ene+* m>mmen* m>mmet* m>mmer+ m>mmene+* (.)\\1el>$1ler+ (.)\\1el>$1lene+* (.)\\1el>$1$1elen*'),
    sv: forms('>en* >et* >n* >t* >ar+ >er+ >or+ >arna+* >erna+* >na+* >n+ >en+* a>an* a>or+ a>orna+* e>en* e>ar+ e>arna+* m>mmet* m>mmen* m>mmar+ el>eln* el>lar+ el>larna+*'),
    da: forms('>en* >et* >n* >t* >er+ >e+ >r+ >erne+* >ene+* >ne+* >rne+* ([tlgknmps])>$1$1en* ([tlgknmps])>$1$1et* ([tlgknmps])>$1$1er+ ([tlgknmps])>$1$1erne+*'),
    de: forms('>e+ >en+ >n+ >er+ >s+ >es >nen+ >innen+ >ern+'),
    nl: forms(">en+ >s+ >'s+ >n+ ([bdfgklmnprst])>$1$1en+ ie>ie\u00ebn+ heid>heden+ ([aeou])\\1([^aeiou])>$1$2en+ f>ven+ s>zen+"),
    fr: forms('>s+ >x+ >e >es+ al>aux+ el>elle el>elles+'),
    es: forms('>s+ >es+ z>ces+ i\u00f3n>iones+ \u00f3n>ones+ o>a o>os+ o>as+ or>ora or>oras+'),
    it: forms('o>i+ a>e+ e>i+ a>i+ co>chi+ go>ghi+ ca>che+ ga>ghe+ io>i+ cia>ce+ gia>ge+ o>a o>e+'),
    pt: forms('>s+ >es+ \u00e3o>\u00f5es+ \u00e3o>\u00e3os+ al>ais+ el>eis+ ol>ois+ il>is+ m>ns+ o>a o>os+ o>as+ or>ora or>oras+')};
  const STATE = {en: [], no: forms('>t >e t>te (.)>$1$1e'), sv: forms('>t >a d>t d>da'), da: forms('>t >e t>te (.)>$1$1e'), de: forms('>e >en >er >es >em l>le l>len'), nl: forms('>e (.)>$1$1e ([aeou])\\1([^aeiou])>$1$2e'),
    fr: forms('>e >s >es f>ve f>ves eux>euse l>lle'), es: forms('o>a o>os o>as >s >es'), it: forms('o>a o>i o>e e>i co>chi co>che'), pt: forms('o>a o>os o>as >s >es l>is m>ns')};
  const ORDER = {   // how the verb of an order is written: the person addressed, the polite form, the bare form
    en: [], no: forms('e>! mme>m ere>er'), sv: forms('a>! mma>m'), da: forms('e>! (.)\\1e>$1'),
    de: forms('en>! en>e en>t ern>ere ern>re ern>er ern>ert eln>le eln>ele eln>el n>! ten>tet'),
    nl: forms('en>! (.)\\1en>$1 ([aeou])([^aeiou])en>$1$1$2 ([aeou])zen>$1$1s ([aeou])ven>$1$1f ven>f zen>s en>t'),
    fr: forms('er>e er>ez er>es ir>is ir>issez re>s re>ez yer>ie yer>yez e([^aeiou])er>\u00e8$1e \u00e9([^aeiou])er>\u00e8$1e'),
    es: forms('ar>a ar>e ar>\u00e1 er>e er>a ir>e ir>a car>que gar>gue zar>ce gir>ja o([^aeiou]+)ar>ue$1a o([^aeiou]+)ar>ue$1e e([^aeiou]+)ar>ie$1a e([^aeiou]+)ar>ie$1e o([^aeiou]+)er>ue$1e o([^aeiou]+)er>ue$1a e([^aeiou]+)ir>i$1e e([^aeiou]+)ir>i$1a zar>za cir>zca'),
    it: forms('are>a are>i are>ate iare>i care>chi gare>ghi ere>i ere>a ere>ete ire>i ire>a ire>ite ire>isci ire>isca'),
    pt: forms('ar>a ar>e car>que gar>gue \u00e7ar>ce er>e er>a ir>e ir>a ir>i e([^aeiou]+)ir>i$1a')};
  const DONE = {   // "deleted": what a page says afterwards
    en: [], no: forms('e>et e>t ere>ert e>te e>ede'), sv: forms('a>ad a>at a>t a>d a>ade a>ats a>ades'), da: forms('e>et e>t ere>eret e>te e>ede'), de: [], nl: [],
    fr: forms('er>\u00e9 er>\u00e9e er>\u00e9s er>\u00e9es ir>i ir>ie ir>is ir>ies re>u re>ue'), es: forms('ar>ado ar>ada ar>ados ar>adas er>ido er>ida ir>ido ir>ida ir>idos ir>idas'),
    it: forms('are>ato are>ata are>ati are>ate ere>uto ere>uta ire>ito ire>ita ire>iti ire>ite'), pt: forms('ar>ado ar>ada ar>ados ar>adas er>ido er>ida ir>ido ir>ida ir>idos ir>idas')};
  const grown = (w, list) => list.filter(f => f.re.test(w)).map(f => ({w: w.replace(f.re, f.to === '!' ? '' : f.to), pl: f.pl, def: f.def}));
  const IRREGULAR = {make: 'made', send: 'sent', buy: 'bought', pay: 'paid', find: 'found', hide: 'hidden', choose: 'chosen', write: 'written', tell: 'told', read: 'read', set: 'set', let: 'let', withdraw: 'withdrawn', show: 'shown', forget: 'forgotten'};
  const past = v => { const [a, ...b] = v.split(' '), p = IRREGULAR[a] || (/e$/.test(a) ? a + 'd' : /[^aeiou]y$/.test(a) ? a.slice(0, -1) + 'ied' : /^(?:stop|pin|star|log|submit)$/.test(a) ? a + a.slice(-1) + 'ed' : a + 'ed'); return [p, ...b].join(' '); };
  const many = w => /(?:s|news|data|people)$/.test(w) && !/(?:status|address|class|access)$/.test(w) ? w : /^person$/.test(w) ? 'people' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : /(?:s|x|ch|sh)$/.test(w) ? w + 'es' : w + 's';

  // ---- the table, once as it is written and once per language as it is looked up
  let kept = null;
  const table = () => { if (kept) return kept; kept = {verbs: [], joints: [], words: [], states: [], polite: [], first: {}}; let part = '';
    for (const l of GBX_BRIDGE.split('\n')) { const m = /^\[(\w+)\]$/.exec(l); if (m) { part = m[1]; continue; } const c = l.split('|').map(x => x.trim());
      if (part === 'first') { const f = kept.first[c[0]] = {}; for (const p of c[1].split(',')) { const [a, b] = p.split('='); f[low(a)] = b.trim(); } } else if (c.length === LANGS.length) kept[part].push(c); }
    return kept; };
  const books = {};
  const book = l => { if (books[l]) return books[l];
    const n = LANGS.indexOf(l), t = table(), first = t.first[l] || {}, B = books[l] = {verbs: new Map(), ends: new Map(), words: new Map(), joints: new Map(), polite: new Map()}, bare = {verbs: new Map(), ends: new Map(), words: new Map(), joints: new Map(), polite: new Map()};
    const put = (kind, k, v) => { if (!k) return; const m = B[kind]; if (!m.has(k)) { m.set(k, []); const f = fold(k); if (f !== k && !bare[kind].has(f)) bare[kind].set(f, k); } const a = m.get(k), was = a.find(x => x.en === v.en && x.part === v.part); if (!was) a.push(v); else if (v.rank > was.rank) Object.assign(was, v); };
    const alts = c => c.split('/').map(x => x.trim()).filter(x => x && x !== '-'), rank = (alt, en, i) => first[alt] ? (first[alt] === en ? 3 : 0) : i ? 1 : 1.5;
    for (const c of t.verbs) alts(c[n]).forEach((alt, i) => { let [head, odd] = alt.split('='); const p = low(head).split('+'), part = l !== 'en' && p.length > 1 ? (WEST.test(l) ? p[0] : p.slice(1).join(' ')) : '', base = l !== 'en' && WEST.test(l) && p.length > 1 ? p[1] : p[0], v = {en: c[0], part, rank: rank(low(head), c[0], i)};
      const own = (odd || '').split(',').map(x => low(x)).filter(Boolean), whole = own.filter(x => part && x.includes(' ') || (part && SOUTH.test(l) && /-/.test(x)));
      for (const x of whole) put('verbs', x, {...v, part: ''});
      for (const x of new Set([base, ...own.filter(x => !whole.includes(x)), ...grown(base, ORDER[l]).map(f => f.w)])) if (x.length > 1) put('verbs', x, v);
      if (WEST.test(l)) { put('ends', part ? (part.includes(' ') ? part + ' ' + base : part + base) : base, {...v, part: ''}); if (part && !part.includes(' ')) put('ends', part + (l === 'de' ? 'zu' : ' te ') + base, {...v, part: ''});
        const st = base.replace(/e?n$/, ''), ge = /^(?:be|ver|ent|er|zer|ge|ont|her)/.test(base) || /ieren$/.test(base) ? '' : 'ge'; for (const e of l === 'de' ? ['t', 'et', 'te', 'ten'] : ['d', 't', 'de', 'te']) put('words', part.replace(/ .*/, '') + ge + (l === 'nl' ? st.replace(/(.)\1$/, '$1') : st) + e, {en: past(c[0]), kind: 'state', rank: -1}); }
      else for (const f of grown(base, DONE[l])) put('words', part && !SOUTH.test(l) ? f.w + ' ' + part : f.w, {en: past(c[0]), kind: 'state', rank: -1}); });
    for (const c of t.joints) alts(c[n]).forEach((alt, i) => put('joints', low(alt), {en: c[0], rank: -i}));
    for (const kind of ['words', 'states']) for (const c of t[kind]) alts(c[n]).forEach((alt, i, all) => { const w = low(alt), v = {en: c[0], kind: kind === 'words' ? 'thing' : 'state', rank: rank(w, c[0], i), pl: kind === 'words' && i > 0 && !!MORE[l] && MORE[l].test(w) && all.slice(0, i).some(y => fold(y).slice(0, 3) === fold(w).slice(0, 3) && !/ /.test(y))}; put('words', w, v);
      const p = w.split(' '), k = SOUTH.test(l) ? 0 : p.length - 1; for (const f of grown(p[k], (kind === 'words' ? NOUN : STATE)[l])) { const q = [...p]; q[k] = f.w; put('words', q.join(' '), {...v, rank: v.rank - 0.4, pl: f.pl && kind === 'words', def: f.def}); } });
    for (const c of t.polite) for (const alt of alts(c[n])) put('polite', low(alt), {en: '', rank: 0});
    const month = new Intl.DateTimeFormat(l === 'no' ? 'nb' : l, {month: 'long', timeZone: 'UTC'}), day = new Intl.DateTimeFormat(l === 'no' ? 'nb' : l, {weekday: 'long', timeZone: 'UTC'}), eM = new Intl.DateTimeFormat('en', {month: 'long', timeZone: 'UTC'}), eD = new Intl.DateTimeFormat('en', {weekday: 'long', timeZone: 'UTC'});
    for (let i = 0; i < 12; i++) { const d = new Date(Date.UTC(2026, i, 1)); put('words', low(month.format(d)), {en: eM.format(d), kind: 'month', rank: 2}); }
    for (let i = 0; i < 7; i++) { const d = new Date(Date.UTC(2026, 2, 1 + i)), w = low(day.format(d)); put('words', w, {en: eD.format(d), kind: 'day', rank: 2}); if (l === 'pt') put('words', w.replace('-feira', ''), {en: eD.format(d), kind: 'day', rank: 1}); if (NORTH.test(l)) put('words', w + 'en', {en: eD.format(d), kind: 'day', rank: 1}); }
    if (typeof GBX_WORDS !== 'undefined') for (const c in GBX_WORDS) for (const w of (GBX_WORDS[c][l] || '').split('|')) if (w.length > 2 && !B.words.has(w) && !B.joints.has(w)) put('words', w, {en: (GBX_WORDS[c].en || c).split('|')[0], kind: 'thing', rank: -2});
    for (const m of [B.words, B.verbs, B.ends, B.joints]) for (const a of m.values()) if (a.length > 1) a.sort((x, y) => y.rank - x.rank);
    B.get = (kind, k) => B[kind].get(k) || (bare[kind].has(fold(k)) ? B[kind].get(bare[kind].get(fold(k))) : fold(k) !== k && B[kind].get(fold(k))) || null;
    return B; };

  // ---- a sentence in pieces: quoted words, addresses, numbers and names are never touched
  const PIECE = /"[^"]*"|\u201c[^\u201d]*\u201d|\u201e[^\u201c\u201d"]*[\u201c\u201d"]|\u00ab[^\u00bb]*\u00bb|\u00bb[^\u00ab]*\u00ab|(?<![\p{L}\p{N}])[\u2018'][^'\u2019]+['\u2019](?![\p{L}\p{N}])|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?:https?:\/\/|www\.)\S*[^\s.,;!?)]|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:com|org|net|io|app|dev|no|se|dk|de|nl|fr|es|it|pt|br|uk|eu|co|info)(?![\p{L}\p{N}])(?:\/[^\s,;]*)?|[#@][\p{L}\p{N}_-]+|\d{1,2}[.\/]\s?\d{1,2}[.\/]\s?\d{2,4}(?!\d)|\d{4}-\d{2}-\d{2}|\d{1,2}[:h]\d{2}(?!\d)|\d{1,3}(?:[ \u00a0\u202f.,']\d{3})+(?:[.,]\d{1,2})?(?![\p{L}\p{N}])|\d+(?:[.,]\d+)?(?![\p{L}\p{N}-])|\b(?:kl|ca|nr|Nr|Str)\.|(?:[cdjlmnst]|qu|jusqu|all|dall|dell|nell|sull|un|quest)['\u2019](?=\p{L})|[\p{L}\p{N}\p{M}]+(?:[-_.\/&+'\u2019][\p{L}\p{N}\p{M}]+)*|\n|[^\s]/giu;
  const pieces = s => [...s.matchAll(PIECE)].map(m => { const t = m[0], kind = /^["\u201c\u201e\u00ab\u00bb\u2018]|^'.+'$/u.test(t) && t.length > 2 ? 'quote' : /@.+\.|^https?:|^www\.|^[#@]./.test(t) || /^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:com|org|net|io|app|dev|no|se|dk|de|nl|fr|es|it|pt|br|uk|eu|co|info)(?:\/|$)/iu.test(t) ? 'name' : /^\d[\d.,:\/\sh'\u00a0\u202f-]*$/.test(t) ? 'num' : /[\p{L}\p{N}]/u.test(t) ? 'word' : 'mark'; return {t, k: low(t), a: m.index, b: m.index + t.length, kind, cap: /^\p{Lu}/u.test(t)}; });
  const key = (T, i, n) => { let s = ''; for (let j = i; j < i + n; j++) { if (!T[j] || (T[j].kind !== 'word' && !(T[j].kind === 'mark' && T[j].t === '-'))) return ''; s += (s && !/'$/.test(s) ? ' ' : '') + T[j].k; } return s; };

  // a word that is not in the table: two known words in one ("e-postvarsler")
  const apart = (w, l) => { if (w.length < 7 || SOUTH.test(l) || l === 'en') return null; const B = book(l); for (let c = 3; c <= w.length - 3; c++) { const b = B.get('words', w.slice(c)); if (!b) continue; const a0 = w.slice(0, c).replace(/-$/, ''); for (const a of [a0, a0.replace(/s$/, ''), a0.replace(/(?:es|en|er|n|e)$/, ''), a0 + 'e', a0 + 'a']) { const v = a.length > 2 && B.get('words', a); if (v) return {en: v[0].en + ' ' + (b[0].pl ? many(b[0].en) : b[0].en), def: b[0].def, also: [...v.slice(1).map(x => x.en), ...b.slice(1).map(x => x.en)]}; } } return null; };

  // ---- which language is it: the one whose words explain most of the sentence
  const weigh = (T, l) => { const B = book(l); let s = 0, start = true; for (let i = 0; i < T.length; i++) { const x = T[i]; if (x.kind === 'mark') { if (/[.!?;:,]/.test(x.t)) start = true; continue; } if (x.kind !== 'word') { start = false; continue; } let n = 0, v = 0; for (n = Math.min(4, T.length - i); n >= 1 && !v; n--) { const k = key(T, i, n); if (!k) continue; const one = k.length < 2 ? 0.6 : 1; v = B.get('polite', k) ? n : B.get('joints', k) ? one * n : start && B.get('verbs', k) ? 1.5 : B.get('words', k) ? (x.cap && !start && l !== 'de' ? 0.5 : 1) * n : B.get('ends', k) || B.get('verbs', k) ? 0.9 : 0; } if (!v && apart(x.k, l)) v = 0.9; s += v; if (n > 0) i += n; start = false; } return s; };
  // The small words say it first: only the languages that know most of them are looked at closely.
  let small = null;
  const likely = T => { if (!small) { small = {}; LANGS.slice(1).forEach((l, i) => { small[l] = new Set([...table().joints, ...table().polite].flatMap(c => c[i + 1].split('/').flatMap(x => low(x).split(' '))).concat(table().verbs.flatMap(c => c[i + 1].split('/').map(x => fold(x.split('=')[0]).replace(/^.*\+(?=\p{L}{4})/u, '').slice(0, 4))))); }); } const n = LANGS.slice(1).map(l => [l, T.reduce((s, x, i) => s + (x.kind !== 'word' ? 0 : small[l].has(x.k) || small[l].has(x.k.split(/['\u2019]/)[0]) ? 1 : (i === 0 || i === T.length - 1) && small[l].has(fold(x.k).slice(0, 4)) ? 1 : 0), 0)]).sort((a, b) => b[1] - a[1]); return n.filter((x, i) => x[1] > 0 && x[1] >= n[0][1] - 1 && i < 5).map(x => x[0]); };
  const guess = (T, langs) => { const words = T.filter(x => x.kind === 'word' && !(x.cap && x.a > 0)).length; if (!words) return 'en'; const en = weigh(T, 'en'); if (en >= words * 0.86) return 'en'; let best = 'en', top = en + 0.4; for (const l of new Set([...likely(T), ...langs.filter(l => LANGS.indexOf(l) > 0)])) { const s = weigh(T, l) + (langs.includes(l) ? 0.45 : 0); if (s > top) { best = l; top = s; } } return top < Math.max(1, words * 0.34) ? 'en' : best; };

  const SETS = /^(?:set|change|update|switch|increase|decrease|convert|rename|make|replace)(?![\w])/, TAKES = /^(?:remove|delete|unsubscribe|withdraw|disconnect|unlink|clear|unfollow|copy|archive|download|unblock)/, GIVES = /^(?:add|send|forward|invite|assign|transfer|move|copy|reply|share|write|link|connect|post|pay|upload|go to|export|answer|allow|subscribe|log in)/;
  const MAILS = /(?:email|message|letter|invitation|request|call|notification|comment|reply|post|review|note|answer|mail|invoice|bill|payment|order|quote)s?$/, NAMED = /^(?:label|folder|list|project|tag|group|channel|category|playlist|album|board|team|workspace|template|milestone|column|section|album|course|contact|store|shop|company|calendar)s?$/, SPAN = /^(?:minute|hour|day|week|month|year)s?$/;
  const TO = {no: [['til']], sv: [['till']], da: [['til']], de: [['auf'], ['zu', 'zum', 'zur'], ['in', 'ins'], ['an', 'ans', 'nach']], nl: [['naar', 'op'], ['aan'], ['in']], fr: [['\u00e0', 'au', 'aux'], ['en'], ['sur']], es: [['a', 'al'], ['en'], ['por']], it: [['a', 'al', 'alla', 'allo', 'ai', 'alle', 'agli', "all'"], ['su', 'sul', 'sulla'], ['in']], pt: [['para'], ['em', 'a'], ['por']]};
  const THE = {no: /^$/, sv: /^$/, da: /^$/, nl: /^$/, de: /^(?:des|zum|zur|ans|ins|im|am|beim|vom)$/, fr: /^(?:du|des|au|aux)$/, es: /^(?:del|al)$/, it: /^(?:(?:de|da|ne|a|su)(?:l|ll[aeo]|i|gli|ll')|al|ai)$/, pt: /^(?:d[oa]s?|n[oa]s?|aos?|\u00e0s?|pel[oa]s?)$/};

  const OF = {no: /^av$/, sv: /^av$/, da: /^af$/, de: /^(?:von|vom|des)$/, nl: /^van$/, fr: /^(?:de|du|des|d')$/, es: /^(?:de|del)$/, it: /^(?:di|d'|de(?:l|ll[aeo]|i|gli|ll'))$/, pt: /^(?:de|d[oa]s?)$/};
  const MORE = {no: /(?:er|e)$/, da: /(?:er|e)$/, sv: /(?:[aeo]r|n)$/, de: /(?:e|en|er|n)$/, nl: /(?:en|s|n)$/, fr: /[sx]$/, es: /s$/, it: /[ie]$/, pt: /s$/};

  // Numbers as English writes them: 1.250,50 is 1250.50, 15.04.2026 is 15 April 2026, 14h30 is 14:30
  const EN_M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const number = (t, clock) => { let m = /^(\d{1,2})[.\/]\s?(\d{1,2})[.\/]\s?(\d{2,4})$/.exec(t); if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] <= 31) return +m[1] + ' ' + EN_M[+m[2] - 1] + ' ' + (m[3].length < 3 ? '20' + m[3].padStart(2, '0') : m[3]);
    m = /^(\d{1,2})[:h.](\d{2})$/.exec(t); if (m && +m[1] < 25 && +m[2] < 60 && (clock || !t.includes('.'))) return m[1] + ':' + m[2]; if (clock && /^\d{1,2}$/.test(t) && +t < 25) return t + ':00';
    if (/^\d{1,3}(?:[. \u00a0\u202f']\d{3})+(?:,\d{1,2})?$/.test(t)) return t.replace(/[. \u00a0\u202f']/g, '').replace(',', '.'); if (/^\d+,\d+$/.test(t) && !/^\d{1,3},\d{3}$/.test(t)) return t.replace(',', '.'); return t; };

  // ---- the sentence itself, clause by clause: the verb goes to the front, everything else keeps its place
  const turn = (s, l, o = {}) => {
    const T = pieces(s), B = book(l), N = T.length, out = [], isAnd = i => { const j = i < N && T[i].kind === 'word' && B.get('joints', T[i].k); return !!j && /^(?:and|then|also)$/.test(j[0].en) ? j[0].en : ''; };
    const at = (kind, i, e, most = 5) => { for (let n = Math.min(most, e - i); n >= 1; n--) { const k = key(T, i, n), v = k && B.get(kind, k); if (v) return {n, v, k}; } return null; };
    const isWord = i => i < N && T[i].kind === 'word' && !!B.get('words', T[i].k), isThe = i => { const j = i < N && T[i].kind === 'word' && B.get('joints', T[i].k); return !!j && j.some(x => /^(?:the|a|my|this|that|all|every|both|his|her|their|our)$/.test(x.en)); };
    // the second part of a verb: "sl\u00e5 \u2026 av", "f\u00fcge \u2026 hinzu", "mets \u2026 \u00e0 jour"
    const partAt = (v, from, e) => { const n = v.part.split(' ').length, joint = !!B.get('joints', v.part), hits = []; for (let j = from; j + n <= e; j++) if (key(T, j, n) === v.part) hits.push(j); if (!hits.length) return null; const next = hits.find(j => j === from), last = hits.find(j => j + n === e || (T[j + n] && (T[j + n].kind === 'mark' || (j > from && (B.get('joints', T[j + n].k) || []).some(y => /^(?:to|from|of|on|in|for|with|about|as|by|at)$/.test(y.en)) && !isThe(j + n)))));
      if (WEST.test(l)) return last !== undefined ? {i: last, n} : joint ? null : {i: hits[hits.length - 1], n}; if (next !== undefined) return {i: next, n}; if (last !== undefined) return {i: last, n}; if (/^(?:til|till)$/.test(v.part)) return {i: hits[hits.length - 1], n, joint: true}; return joint || SOUTH.test(l) ? null : {i: hits[0], n}; };
    const verbAt = (i, e) => { let best = null; for (let n = Math.min(4, e - i); n >= 1; n--) { const k = key(T, i, n), list = k && B.get('verbs', k); if (!list) continue; for (const v of list) { const p = v.part ? partAt(v, i + n, e) : null; if (v.part && !p) continue; const w = n * 2 + (v.part ? 3 : 0) + v.rank * 0.5; if (!best || w > best.w) best = {en: v.en, i, n, p, w}; } }
      if (!best && SOUTH.test(l) && T[i] && T[i].kind === 'word') { const m = /^(.{3,}?)-?(me|te|se|nos|lo|la|los|las|le|les|li|gli|ne|mi|ti|ci|o|a|os|as|moi|le|la)$/.exec(T[i].k), v = m && B.get('verbs', m[1].normalize('NFD').replace(/\u0301/g, '').normalize('NFC')); if (v && (/-/.test(T[i].k) || !/^[oa]s?$/.test(m[2]))) best = {en: v[0].en + (/^(?:me|mi|moi)$/.test(m[2]) ? ' me' : /s$|^li$/.test(m[2]) ? ' them' : ' it'), i, n: 1, p: null, w: 1}; } return best; };
    const verbEnd = (i, e) => { if (!WEST.test(l)) return null; for (let n = Math.min(4, e - i); n >= 1; n--) { const k = key(T, e - n, n).replace(/^(?:zu|te) /, ''), v = k && B.get('ends', k); if (v && (n === e - i || !v[0].part)) return {en: v[0].en, i: e - n, n, p: null, w: 1}; } return null; };
    const starts = i => { if (i >= N || T[i].kind !== 'word') return false; const v = at('verbs', i, N, 3); if (!v) return !!at('polite', i, N, 4) && !/^(?:tak|takk|tack|danke|merci|gracias|grazie|obrigad[oa]|bedankt)$/.test(T[i].k); if (!isWord(i) && !B.get('joints', T[i].k)) return true; const j = i + v.n; return j < N && (T[j].kind === 'quote' || T[j].cap || isThe(j) || isWord(j)) && !(i > 0 && isThe(i - 1)); };
    const ordinal = i => T[i].t === '.' && i > 0 && T[i - 1].kind === 'num' && T[i - 1].b === T[i].a && /^\d{1,2}$/.test(T[i - 1].t) && i + 1 < N && T[i + 1].kind === 'word' && T[i + 1].a - T[i].b < 3 && (NORTH.test(l) || l === 'de') && (!T[i + 1].cap || isWord(i + 1));
    const clauseEnd = i => { for (let j = i + 1; j < N; j++) { const x = T[j]; if (x.kind === 'mark' && /[.!?;\n]/.test(x.t) && !ordinal(j)) return j; if ((x.kind === 'mark' && x.t === ',') || isAnd(j)) { let q = j + 1; while (q < N && (isAnd(q) || (at('polite', q, N, 4) && (q += at('polite', q, N, 4).n - 1, true)))) q++; if (starts(q)) return j; if (WEST.test(l) && isAnd(j) && B.get('ends', T[j - 1].k) && j - 1 > i) return j; } } return N; };
    const add = (en, i, n, x = {}) => { if (en) out.push({en, a: T[i].a, b: T[i + n - 1].b, own: s.slice(T[i].a, T[i + n - 1].b), ...x}); };
    // names that end in s by themselves
    const OWNS = /^(?:lukas|jonas|thomas|andreas|markus|nils|lars|jens|hans|magnus|rasmus|mathias|matthias|tobias|elias|klaus|johannes|hannes|anders|mats|niklas|nicolas|nikolas|carlos|luis|james|charles|chris|dennis|boris|doris|iris|agnes|ines|frances|williams|jones|davis|adams|roberts|phillips|evans|edwards|collins|stevens|morris|rogers|reeves|harris|lewis|jesus|marcos|louis|alexis)$/;
    let i = 0, named = 0;
    while (i < N) {
      for (let p; (p = at('polite', i, N, 7)) || (T[i] && T[i].kind === 'mark' && /[,\u00bf\u00a1]/.test(T[i].t) && out.length === 0);) i += p ? p.n : 1;
      if (i >= N) break; if (T[i].kind === 'mark') { out.push({en: T[i].t, a: T[i].a, b: T[i].b, own: T[i].t, mark: true}); i++; continue; }
      { const w = isAnd(i); if (w) { add(w, i, 1, {joint: true}); i++; continue; } }
      const e = clauseEnd(i), v = verbAt(i, e) || verbEnd(i, e) || (o.label ? null : null), gone = new Set(), from = out.length; let prev = null;
      if (v) { add(v.en, v.i, v.n, {verb: true}); for (let j = v.i; j < v.i + v.n; j++) gone.add(j); if (v.p && !v.p.joint) for (let j = v.p.i; j < v.p.i + v.p.n; j++) gone.add(j); }
      const verb = v ? v.en : '', places = [], strong = (TO[l] || []).find(set => { places.length = 0; for (let j = i; j < e; j++) if (!gone.has(j) && T[j].kind === 'word' && set.includes(T[j].k)) places.push(j); return places.length; }), lastTo = strong ? places[places.length - 1] : -1;
      let lastOf = -1; for (let j = i; j < e; j++) if (T[j].kind === 'word' && OF[l].test(T[j].k)) lastOf = j;
      for (let j = i; j < e;) { const x = T[j]; if (gone.has(j)) { j++; continue; }
        const was = out[out.length - 1], thing = was && was.kind === 'thing';
        if (x.kind === 'quote' || x.kind === 'name') { add(x.t, j, 1, {fixed: true}); j++; continue; }
        if (x.kind === 'num') { let n = 1; const next = T[j + 1], clock = (was && was.en === 'at') || (next && /^(?:uhr|h|heures?|horas?|uur)$/.test(next.k) && (/^(?:uhr|h|uur)$/.test(next.k) || (was && /^(?:at|to|from)$/.test(was.en)))); let t = number(x.t, clock); if (clock && next && /^(?:uhr|h|heures?|horas?|uur)$/.test(next.k)) { n = 2; const mm = T[j + 2]; if (mm && mm.kind === 'num' && /^\d{2}$/.test(mm.t)) { t = x.t + ':' + mm.t; n = 3; } }
          if (n === 1 && next && ordinal(j + 1)) { const w = B.get('words', T[j + 2].k); n = 2; if (!w || w[0].kind !== 'month') t += /1[123]$/.test(t) ? 'th' : /1$/.test(t) ? 'st' : /2$/.test(t) ? 'nd' : /3$/.test(t) ? 'rd' : 'th'; } add(t, j, n, {kind: 'num'}); j += n; continue; }
        if (x.kind === 'mark') { out.push({en: x.t, a: x.a, b: x.b, own: x.t, mark: true}); j++; continue; }
        let J = at('joints', j, e); if (J && J.n > 1 && J.v[0].en === 'at' && !(T[j + J.n] && T[j + J.n].kind === 'num')) J = at('joints', j, e, 1); const W = at('words', j, e), P = at('polite', j, e); if (P && P.n >= Math.max(J ? J.n : 0, W ? W.n : 0) && (P.n > 1 || /^(?:takk|tack|tak|danke|bitte|gracias|grazie|merci|obrigad[oa]|graag|alsjeblieft|alstublieft|bedankt|sn\u00e4lla|venligst|veuillez)$/.test(P.k))) { j += P.n; continue; }
        // what is called something keeps its name as it is written
        if (named && !(J && /^(?:with|for|in|on|and|to|from|under|as|by|then|or)$/.test(J.v[0].en) && !x.cap)) { add(x.t, j, 1, {fixed: true}); named = 2; j++; continue; } if (named === 2) named = 0;
        if (J && (!W || J.n >= W.n) && !(W && W.n === J.n && WEST.test(l) && x.cap && !J.v.some(y => y.en === 'the'))) { const list = J.v.map(y => y.en), has = w => list.includes(w); let en = list[0]; const next = T[j + J.n], nx = next && isThe(j + J.n) && T[j + J.n + 1] ? T[j + J.n + 1] : next, nw = nx && nx.kind === 'word' && B.get('words', nx.k), to = has('to') || (TO[l] || []).some(set => set.includes(J.k)), of = OF[l].test(J.k) || has('of');
          if (en === 'called') { add('called', j, J.n, {joint: true}); j += J.n; named = 1; continue; }
          if (next && next.kind === 'num' && /^(?:om|over|dans|en|in|tra|fra|em|dentro de)$/.test(J.k) && T[j + J.n + 1] && (B.get('words', T[j + J.n + 1].k) || []).some(y => SPAN.test(y.en))) en = 'in';
          else if (to && j === lastTo && SETS.test(verb) && !(/^(?:in|en|em|sur|su|op|a|al)$/.test(J.k) && nw && /^(?:setting|calendar|menu|list|profile|account|page|app)s?$/.test(nw[0].en) && !/^(?:rename|convert)/.test(verb))) en = 'to';
          else if (to && has('to') && GIVES.test(verb)) en = 'to';
          else if (to && has('to')) en = SETS.test(verb) ? (thing ? 'of' : 'to') : out.length - from === 1 && v ? (l === 'es' && next && (next.cap || next.kind === 'quote') ? '' : 'to') : has('for') || NORTH.test(l) ? 'for' : l === 'pt' && nw ? 'the' : 'to';
          else if (of && !(J.k === 'der')) en = (TAKES.test(verb) && j === lastOf) || (was && MAILS.test(was.en) && nx && nx === next && (nx.cap || nx.kind === 'quote') && !(l === 'de' && nw)) ? 'from' : has('from') && !has('of') && !/^(?:von|vom|van)$/.test(J.k) ? 'from' : SETS.test(verb) && /^(?:von|vom|van|de|di)$/.test(J.k) && nw && nw[0].kind === 'state' && lastTo > j ? 'from' : 'of';
          else if (J.k === 'der' && l === 'de') en = thing ? 'of the' : 'the';
          else if (J.k === 'des') en = thing || WEST.test(l) ? 'of the' : '';
          else if (has('as') && /^(?:som|als|comme|como|come)$/.test(J.k)) en = /^(?:mark|save|set|use|add|assign|show|make|pin|send|report|invite)/.test(verb) ? 'as' : l === 'nl' || l === 'de' ? 'as' : has('who') ? 'that' : 'as';
          else if (has('if') && has('about')) en = next && /^(?:du|jeg|det|den|han|hun|hon|vi|de|jag|man|i|noen|n\u00e5gon)$/.test(next.k) ? 'if' : 'about';
          else if (has('about') && (has('over') || has('on') || has('from'))) en = next && next.kind === 'num' ? (has('over') ? 'over' : 'on') : thing || /^(?:write|ask|tell|send|remind|reply)/.test(verb) ? 'about' : has('on') ? 'on' : 'over';
          else if (has('on') && (verb === 'log in' || verb === 'go to' || (/^(?:add|assign|apply)$/.test(verb) && !places.length))) en = 'to';
          else if (has('the') && has('it')) en = next && (next.kind !== 'word' || !B.get('joints', next.k) || isWord(j + J.n)) && j + J.n < e && next.kind !== 'mark' ? 'the' : 'it';
          else if (has('has') && has('to')) en = 'to';
          if (/^(?:of|to|in|on|from|by|at|about)$/.test(en) && THE[l].test(J.k)) en += ' the';
          if (/ (?:to|from)$/.test(verb) && out.length - from === 1 && /^(?:to|from|in|on|at|of)(?: the)?$/.test(en)) en = / the$/.test(en) ? 'the' : ''; if (en === 'of' && thing && next && next.kind === 'num') en = '';
          if (en) add(en, j, J.n, {joint: true}); j += J.n; continue; }
        if (W) { let w = W.v[0]; const next = T[j + W.n], hour = W.v.find(y => y.en === 'hour'); if (hour && was && was.kind === 'num') w = hour; if (w.en === 'layer' && W.v.some(y => y.en === 'low') && was && /^(?:to|as)$/.test(was.en)) w = W.v.find(y => y.en === 'low'); const fixed = x.cap && j > i && was && NAMED.test(was.en), en = w.pl && !(l === 'de' && T[j - 1] && T[j - 1].k === 'des') ? many(w.en) : w.en, also = W.v.slice(1).map(y => y.en);
          if (fixed || (x.cap && j > i && l !== 'de' && was && was.fixed && !was.quote)) add(s.slice(x.a, T[j + W.n - 1].b), j, W.n, {fixed: true, also: [en, ...also]});
          else { if (w.def && !(was && (/^(?:the|this|that|my|all|both|his|her|their|our)$|the$/.test(was.en)))) out.push({en: 'the', a: x.a, b: x.a, own: '', joint: true}); add((x.cap && j > i && l !== 'de' && !/^(?:month|day)$/.test(w.kind) && en[0] ? en[0].toUpperCase() + en.slice(1) : en), j, W.n, {kind: w.kind, also}); } j += W.n; continue; }
        // "Baxters faktura", "Kari sin faktura", "kundens navn"
        const nextW = isWord(j + 1) || (T[j + 1] && T[j + 1].kind === 'num'); if ((NORTH.test(l) || l === 'de') && /s$/i.test(x.t) && x.t.length > 3 && j + 1 < e) { const known = B.get('words', x.k.slice(0, -1)); if (known && known[0].kind === 'thing') { add(known[0].en + "'s", j, 1, {kind: 'owner', also: []}); j++; continue; } if (x.cap && nextW && j > i) { add((OWNS.test(x.k) ? x.t : x.t.slice(0, -1)) + "'s", j, 1, {fixed: true}); j++; continue; } }
        if (l === 'no' && /^(?:sin|sitt|si|sine)$/.test(x.k) && was && was.fixed) { was.en += "'s"; j++; continue; }
        const c = apart(x.k, l); if (c) { if (c.def && !(was && /the$/.test(was.en))) out.push({en: 'the', a: x.a, b: x.a, own: '', joint: true}); add(c.en, j, 1, {kind: 'thing', also: c.also}); j++; continue; }
        const act = !x.cap && (B.get('verbs', x.k) || B.get('ends', x.k)); if (act && !act[0].part) { add(act[0].en, j, 1, {verb: true}); j++; continue; }
        if (NORTH.test(l) && /^(?:\u00e5|att|at)$/.test(x.k)) { add('to', j, 1, {joint: true}); j++; continue; }
        add(x.t, j, 1, {fixed: x.cap, raw: true}); j++; }
      // "etiqueta nueva" is a new label; "pon la prioridad alta" sets it to high
      if (SOUTH.test(l)) for (let j = from; j + 2 < out.length; j++) if (out[j].kind === 'thing' && out[j + 1].en === 'of' && out[j + 2].kind === 'thing' && !(out[j + 3] && out[j + 3].kind === 'num')) { const [p, , q] = out.splice(j, 3); out.splice(j, 0, {...q, en: q.en.replace(/s$/, '')}, p); }
      if (SOUTH.test(l)) for (let j = from; j + 1 < out.length; j++) if (out[j].kind === 'thing' && out[j + 1].kind === 'state') { const last = j + 2 >= out.length || out[j + 2].mark; if (last && SETS.test(verb) && !/^(?:un)?read$/.test(out[j + 1].en)) { out.splice(j + 1, 0, {en: 'to', a: out[j + 1].a, b: out[j + 1].a, own: '', joint: true}); j++; } else { const [p, q] = [out[j], out[j + 1]]; out[j] = q; out[j + 1] = p; j++; } }
      i = e; }
    return out; };
  const join = out => { let s = ''; for (const x of out) { x.at = s.length + (s && !(x.mark && /^[.,;:!?)\]}%\u201d]$/.test(x.en)) && !/[(\[{\n]$/.test(s) ? 1 : 0); s += (x.at > s.length ? ' ' : '') + x.en; } return s; };
  const big = (s, was) => /^\p{Lu}/u.test(was.trim()) ? s.replace(/^\p{Ll}/u, x => x.toUpperCase()) : s;

  globalThis.gbxBridge = (text, o = {}) => { const s = String(text || ''); if (!/\p{L}{2}/u.test(s)) return null; const langs = (o.langs || []).map(gbxLangCode), l = o.lang || guess(pieces(s.slice(0, 600)), langs); if (l === 'en' || !LANGS.includes(l)) return null;
    const out = turn(s, l), en = big(join(out), s), words = x => low(x).split(/[^\p{L}\p{N}\p{M}'+-]+/u).filter(w => w && !/^(?:the|an?)$/.test(w)), also = []; for (const x of out) if (!x.mark && !x.joint && x.own && (low(x.en) !== low(x.own) || (x.also || []).length)) also.push([x.en, x.own, ...(x.also || [])]);
    // the same words as the person wrote them, for everything that is typed: "Meeting with Kari" is "M\u00f8te med Kari"
    const back = v => { const w = words(v); if (!w.length) return v; const flat = []; out.forEach((x, i) => { if (!x.mark) for (const y of words(x.en)) flat.push([y, i]); }); for (let i = 0; i + w.length <= flat.length; i++) if (w.every((y, k) => flat[i + k][0] === y || flat[i + k][0].replace(/'s$/, '') === y)) { const a = out.slice(flat[i][1], flat[i + w.length - 1][1] + 1).filter(x => x.own); if (!a.length) return v; const ok = a.every((x, k) => !k || x.a >= a[k - 1].b), t = ok ? s.slice(a[0].a, a[a.length - 1].b) : a.map(x => x.own).join(' '); return a.every(x => low(x.en) === low(x.own)) ? v : t.replace(/^["'\u201c\u201e\u00ab\u2018]|["'\u201d\u201c\u00bb\u2019]$/gu, ''); } return v; };
    return {text: en, lang: l, also, back, out}; };

  // A label or a line of a page. What is not known stays, so names and numbers are the same on both sides.
  const seen = new Map();
  globalThis.gbxToEnglish = (text, lang) => { const l = gbxLangCode(lang), s = String(text == null ? '' : text); if (l === 'en' || !LANGS.includes(l) || !/\p{L}{2}/u.test(s)) return s; const k = l + '|' + s, was = seen.get(k); if (was !== undefined) return was; const m = /^(\W*)([\s\S]*?)(\W*)$/u.exec(s), v = s.length > 400 ? s : big(join(turn(s, l, {label: true})), s) || s; if (seen.size > 20000) seen.clear(); seen.set(k, v); return v; };
  // Everything a look at a page brought, in English, for the part that reads and weighs. Keys, places and typed values stay as they are, so what is
  // pressed is the page's own button. own: from the English words back to the page's words; undo(): the look as it was.
  globalThis.gbxPageInEnglish = L => { const l = (L.langs || [])[0]; if (!l || l === 'en') return null; const ours = LANGS.includes(l), own = new Map(), old = [], T_ = new Map();
    const mixed = s => ours && s.length < 90 && weigh(pieces(s), 'en') > weigh(pieces(s), l) + 0.3;   // an English label on a page in another language
    const en = s => { let v = T_.get(s); if (v === undefined) { v = s.length > 400 || !/\p{L}{2}/u.test(s) || mixed(s) ? s : ours ? gbxToEnglish(s, l) : gbxEnglish(s, [l]); T_.set(s, v); if (v !== s && !own.has(v)) own.set(v, s); } return v; };
    const set = (o, k) => { const s = o && o[k]; if (typeof s === 'string' && s) { const v = en(s); if (v !== s) { old.push([o, k, s]); o[k] = v; } } else if (Array.isArray(s) && s.some(x => typeof x === 'string')) { old.push([o, k, s]); o[k] = s.map(x => typeof x === 'string' ? en(x) : x); } };
    for (const c of L.cands) { for (const k of ['label', 'shown', 'place', 'near', 'sec', 'ctx', 'over', 'alts', 'options']) set(c, k); if (c.value && !['text', 'textarea', 'password'].includes(c.kind)) set(c, 'value'); }
    for (const it of L.items) { set(it, 'title'); for (const x of it.lines) set(x, '0'); set(it, 'cells'); } for (const x of L.lines) { set(x, '0'); set(x, '9'); } for (const x of L.lists) { set(x, 'head'); set(x, 'cols'); } set(L, 'title'); set(L, 'says'); set(L, 'news'); if (L.front) set(L.front, 'text');
    if (L.F) { for (const f of L.F.fields) { for (const k of ['label', 'place', 'help', 'section', 'over', 'options', 'error']) set(f, k); if (['select', 'combo', 'radio', 'checks'].includes(f.kind)) set(f, 'value'); } for (const b of L.F.buttons || []) set(b, 'text'); set(L.F, 'errors'); set(L.F, 'heads'); set(L.F, 'said'); set(L.F, 'dialog'); }
    return {lang: l, own, undo: () => { for (let i = old.length - 1; i >= 0; i--) old[i][0][old[i][1]] = old[i][2]; }}; };
  globalThis.gbxBridgeLangs = LANGS.slice(1); globalThis.gbxOrderLang = (text, langs = []) => guess(pieces(String(text || '').slice(0, 600)), langs.map(gbxLangCode));
})();
