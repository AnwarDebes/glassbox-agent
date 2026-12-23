// What the words on a page mean, whatever language it is written in. GBX_WORDS (world_words.js) is the dictionary.
//   gbxMeaning('Jetzt kaufen', ['de'])     {buy: 3}   3: exactly that, 2: a short label that holds it, 1: a longer text that holds it
//   gbxSays('Jetzt kaufen', 'buy', langs)  3          the same for one thing, or several: 'send post reply'
//   gbxPageLangs()                         ['de', 'en']  the languages of the page this runs in
//   gbxRisk(label, {langs, submit, form})  'buy', 'remove', 'account', 'submit' or '': what pressing it does to the world
//   gbxAmount('ab 1.299,00 \u20ac')            {n: 1299, cur: 'EUR'}
// Pure functions over text, but for gbxPageLangs: the same file runs in pages, in the background and in Node.
(() => {
  const ZERO = [0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xf20, 0x1040, 0x17e0, 0x1810, 0xff10];
  const digits = globalThis.gbxDigits = s => String(s == null ? '' : s).replace(/[^\x00-\x7f]/g, ch => { if (!/\p{Nd}/u.test(ch)) return ch; const c = ch.codePointAt(0), z = ZERO.find(x => c >= x && c < x + 10); return z === undefined ? ch : String(c - z); });
  const plain = globalThis.gbxPlain = s => String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/\u0307/g, '').replace(/\u2019/g, "'").replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}+]+|[^\p{L}\p{N})]+$/gu, '').trim();
  // Languages that put no spaces between words, or hang small words on the end of others: there a word is looked for anywhere.
  const TIGHT = /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f\u1000-\u109f\u1780-\u17ff\uac00-\ud7af]/;
  const ALIAS = {nb: 'no', nn: 'no', iw: 'he', in: 'id', ji: 'yi', tl: 'fil', cmn: 'zh', yue: 'zh', wuu: 'zh', hbs: 'sr', sh: 'sr', mo: 'ro', arb: 'ar', prs: 'fa', gsw: 'de', lb: 'de', ast: 'es', sco: 'en'};
  globalThis.gbxLangCode = code => { const l = String(code || '').toLowerCase().split(/[-_]/)[0]; return ALIAS[l] || l; };
  const books = {};
  const book = l => { if (books[l]) return books[l];
    const m = new Map(), loose = []; for (const c in GBX_WORDS) for (const w of (GBX_WORDS[c][l] || '').split('|')) if (w) { if (!m.has(w)) m.set(w, []); if (!m.get(w).includes(c)) m.get(w).push(c); if (TIGHT.test(w) && w.length > 1) loose.push(w); }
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
    if (is('buy') && !is('add_cart') && !is('orders help details about', 3) && !(o.link && !o.submit && String(label).length > 28)) return 'buy';
    if (o.submit && f.card && !is('back cancel close search', 3)) return 'buy';
    if (CANCELS.test(label) || is('unsubscribe')) return 'remove';
    if (is('remove') && !is('filter cart search sort')) return 'remove';
    if (o.link && !o.submit) return is('send post', 3) && !/^(?:post|posts|enter)$/i.test(plain(label)) ? 'submit' : '';
    if (is('signup') || (o.submit && f.password > 1)) return o.submit || f.password ? 'account' : '';
    if (f.login && o.submit) return '';
    if (is('send post reply', 2) || is('confirm', 2) || /^(?:finish|complete|tweet|i agree|agree|fullf\u00f8r)\b/i.test(plain(label))) return 'submit';
    if (HARMLESS.split(' ').some(c => m[c] >= 2)) return '';
    return o.submit ? 'submit' : ''; };

  // ---------------------------------------------------------------- money and numbers, as they are written round the world
  const SIGN = {'\u20ac': 'EUR', '\u00a3': 'GBP', '\u20b9': 'INR', '\u20bd': 'RUB', '\u20a9': 'KRW', '\u20ba': 'TRY', '\u20ab': 'VND', '\u20aa': 'ILS', '\u0e3f': 'THB', '\u20b4': 'UAH', '\u20b1': 'PHP', '\u20a6': 'NGN', '\u20bf': 'BTC', '\u20b8': 'KZT', '\u20be': 'GEL', '\u17db': 'KHR',
    'r$': 'BRL', 'us$': 'USD', 'a$': 'AUD', 'au$': 'AUD', 'c$': 'CAD', 'ca$': 'CAD', 'nz$': 'NZD', 's$': 'SGD', 'hk$': 'HKD', 'nt$': 'TWD', 'mx$': 'MXN', 'z\u0142': 'PLN', 'k\u010d': 'CZK', 'ft': 'HUF', 'lei': 'RON', '\u043b\u0432': 'BGN', '\u0440\u0443\u0431': 'RUB', '\u0433\u0440\u043d': 'UAH', 'rp': 'IDR', 'rm': 'MYR', 'fr.': 'CHF', 'euro': 'EUR', 'euros': 'EUR', 'dollar': 'USD', 'dollars': 'USD', 'bucks': 'USD', 'pound': 'GBP', 'pounds': 'GBP', 'kroner': '', 'kronor': 'SEK', '\u5186': 'JPY', '\u5143': 'CNY', '\uc6d0': 'KRW', '\u0111': 'VND', 'yen': 'JPY', 'yuan': 'CNY', 'rupees': 'INR', 'tl': 'TRY',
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
})();
