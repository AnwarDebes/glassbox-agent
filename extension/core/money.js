// Currencies by name in any language, and numbers written as words.
// The names come from the browser itself (Intl), so "British pounds", "norske kroner" and "GBP" are the same thing without a list of our own.
(() => {
  const plain = s => String(s || '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const MAIN = {dollar: 'USD', buck: 'USD', pound: 'GBP', sterling: 'GBP', quid: 'GBP', peso: 'MXN', franc: 'CHF', krone: 'NOK', krona: 'SEK', rupee: 'INR', yuan: 'CNY', renminbi: 'CNY', rmb: 'CNY', won: 'KRW', real: 'BRL', lira: 'TRY', dinar: 'KWD', dirham: 'AED', riyal: 'SAR', shekel: 'ILS', ruble: 'RUB', rand: 'ZAR'};
  const books = new Map();
  const book = lang => {
    if (books.has(lang)) return books.get(lang);
    const names = new Map(), put = (name, code) => { const k = plain(name); if (k && !names.has(k)) names.set(k, code); };
    let all = []; try { all = Intl.supportedValuesOf('currency'); } catch (e) { /* an old browser knows only the codes */ }
    for (const code of all) { put(code, code); try { put(new Intl.DisplayNames([lang], {type: 'currency'}).of(code), code); for (const n of [1, 2, 5]) { const p = new Intl.NumberFormat(lang, {style: 'currency', currency: code, currencyDisplay: 'name'}).formatToParts(n).find(x => x.type === 'currency'); if (p) put(p.value, code); } } catch (e) { /* no such language here */ } }
    books.set(lang, names); return names;
  };
  // every currency a text names: [{code, a, b, short}]
  globalThis.gbxCurrencies = (text, langs = ['en']) => {
    const src = String(text || ''), out = [], tok = [...src.matchAll(/[\p{L}\p{M}]+/gu)].map(m => ({w: plain(m[0]), a: m.index, b: m.index + m[0].length, raw: m[0]}));
    const L = [...new Set([...langs, 'en'].map(x => String(x).slice(0, 2)))].map(book);
    for (let i = 0; i < tok.length; i++) { let hit = null; for (let n = Math.min(4, tok.length - i); n > 0 && !hit; n--) { const k = tok.slice(i, i + n).map(t => t.w).join(' '); if (n === 1 && k.length < 4 && !/^\p{Lu}{3}$/u.test(tok[i].raw)) continue; for (const b of L) if (b.has(k)) { hit = {code: b.get(k), a: tok[i].a, b: tok[i + n - 1].b, n}; break; } }
      if (!hit) { const w = tok[i].w, one = MAIN[w] || MAIN[w.replace(/s$/, '')] || (/^kr(?:oner|onor)?$/.test(w) ? 'NOK' : '') || (/^euros?$/.test(w) ? 'EUR' : '') || (/^yens?$/.test(w) ? 'JPY' : ''); if (one) hit = {code: one, a: tok[i].a, b: tok[i].b, n: 1, short: w.replace(/s$/, '')}; }
      if (hit) { out.push(hit); i += hit.n - 1; } }
    return out;
  };
  // the option of a list that stands for a currency: "GBP (\u00a3189.40)", "British Pound"; a short name takes what the list has ("dollars" in a list with CAD only)
  globalThis.gbxCurrencyAt = (hit, options, langs = ['en']) => {
    const codes = options.map(o => { const l = gbxCurrencies(o, langs); return l.length ? l[0].code : ''; }), i = codes.indexOf(hit.code); if (i >= 0) return i; if (!hit.short) return -1;
    const en = book('en'), named = c => { for (const [k, v] of en) if (v === c && k.length > 3) return k; return ''; }, fit = codes.map((c, k) => c && named(c).split(' ').some(w => w.replace(/s$/, '') === hit.short) ? k : -1).filter(k => k >= 0); return fit.length === 1 ? fit[0] : -1;
  };
  // "five thousand dollars" -> "5000 dollars"
  const EN = {zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90};
  const NO = {en: 1, ett: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, atte: 8, ni: 9, ti: 10, elleve: 11, tolv: 12, tretten: 13, fjorten: 14, femten: 15, seksten: 16, sytten: 17, atten: 18, nitten: 19, tjue: 20, tretti: 30, forti: 40, femti: 50, seksti: 60, sytti: 70, atti: 80, nitti: 90};
  const BIG = {hundred: 100, thousand: 1000, million: 1e6, billion: 1e9, hundre: 100, tusen: 1000, millioner: 1e6, k: 1000};
  globalThis.gbxCountWords = text => {
    const src = String(text || ''), norsk = /(?<!\p{L})(?:hundre|tusen|millioner)(?!\p{L})/iu.test(src), ONE = norsk ? NO : EN, AND = norsk ? 'og' : 'and', tok = [...src.matchAll(/[\p{L}\p{M}]+|\d+(?:[.,]\d+)*/gu)].map(m => ({w: /^\d/.test(m[0]) ? m[0] : plain(m[0]).replace(/ /g, ''), a: m.index, b: m.index + m[0].length})); let out = '', at = 0;
    const joined = k => /^[\s-]*$/.test(src.slice(tok[k - 1].b, tok[k].a)), num = w => /^\d/.test(w);
    for (let i = 0; i < tok.length; i++) {
      let j = i, sum = 0, cur = 0, words = 0, big = false, last = 0; const lead = tok[i].w === 'a' && tok[i + 1] && BIG[tok[i + 1].w] && joined(i + 1); if (lead) { cur = 1; j = i + 1; }
      for (; j < tok.length; j++) {
        const w = tok[j].w; if (j > i && !joined(j)) break;
        if (w === AND) { if (!big || !tok[j + 1] || !(tok[j + 1].w in ONE) || !joined(j + 1)) break; continue; }
        if (BIG[w] && (words || lead || (j > i && num(tok[j - 1].w)))) { if (BIG[w] >= 1000) { sum += (cur || 1) * BIG[w]; cur = 0; } else cur = (cur || 1) * BIG[w]; big = true; words++; last = 0; }
        else if (w in ONE) { if (last && !(last >= 20 && ONE[w] < 10)) break; cur += ONE[w]; last = ONE[w]; words++; }
        else if (num(w) && j === i && tok[j + 1] && BIG[tok[j + 1].w] && joined(j + 1)) cur = +w.replace(/,/g, '');
        else break;
      }
      while (j > i && tok[j - 1].w === AND) j--;
      if (!words) continue; out += src.slice(at, tok[i].a) + String(sum + cur); at = tok[j - 1].b; i = j - 1;
    }
    return out + src.slice(at);
  };
})();
