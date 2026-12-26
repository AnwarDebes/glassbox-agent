// Orders that give a field its value: "Enter House as Provider's Last Name", "Select Neurology as Specialty from the dropdown list",
// "Put Oslo as the city and 0150 as the postcode", "ZIP code: 08544". Where the value ends and the name of the field begins cannot be seen in
// the sentence. The page says it: every place where the sentence could be cut is tried, and the cut that leaves the name of a field of this page
// on one side is the right one. An order that does not come out as nothing but such pairs is left to the others.
//   gbxPairs(text, fields, {langs, now})  ->  {set: [{f, v, iso?, name, s, a, b}], rest, verb} or null
(() => {
  const plain = s => gbxPlain(String(s === undefined || s === null ? '' : s));
  const END = '(?![\\p{L}\\p{N}])', BEG = '(?<![\\p{L}\\p{N}])';
  const VERB = new RegExp('^\\W*(?:(?:please|now|then|next|finally|also|and|just|simply)\\s+)*(enter|type|input|insert|put|write|key|fill|select|choose|pick|set|use|specify|provide|change|update|edit|make|give|state|add|correct|replace)(?:\\s+(?:in|out|down))?' + END + '\\s*(?:(?:here|there|now)\\s+)?', 'iu');
  // what may follow the pairs is an order of its own
  const ORDER = new RegExp('^\\W*(?:(?:please|then|finally|now|also)\\s+)*(?:submit|press|click|tap|hit|save|send|continue|proceed|go|open|search|find|look|check|uncheck|tick|untick|select|choose|pick|confirm|apply|finish|close|cancel|add|remove|delete|clear|turn|enable|disable|switch|move|drag|scroll|upload|attach|download|print|show|tell|log|sign|register|book|buy|order|pay|accept|agree|leave|do|don[\\u2019\']?t|never|make|copy|paste|wait|return|start|stop|run|play|read|write|enter|type|fill|set|change|update|put|use|create|format|sort|filter|post|publish|reply|bold|hand|complete|request|get|calculate|convert|translate)' + END, 'iu');
  const LITTLE = new Set(('what whats which who is are was were do does will your you yours my our his her their its the a an this that these those of for to in on at and or by with please enter type select choose pick provide specify write input fill put add give here below above '
    + 'e g eg ie etc required optional mandatory s').split(' '));
  // words that say little: "number" fits many fields, "phone" one
  const WEAK = new Set('name number no nr count code date type address field id info information details detail value amount list data text title status time full'.split(' '));
  const KIND = '(?:input\\s+|text\\s+|entry\\s+|form\\s+|search\\s+)?(?:field|fields|box|input|textbox|text\\s*area|dropdown|drop-down|drop\\s+down|select(?:or|ion)?|list|menu|picker|combo\\s*box|slot|column|section|area|part|question|option|entry|line)(?:\\s+(?:list|menu|box|field))?';
  const words = s => plain(s).replace(/['\u2019`\u00b4]s(?![\p{L}])/gu, ' ').replace(/['\u2019`\u00b4]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim().split(' ').filter(Boolean);
  const content = s => { const l = words(s), k = l.filter(w => !LITTLE.has(w)); return k.length ? k : l; };
  const camel = s => String(s || '').replace(/\[(\w+)\]/g, ' $1').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_.:]+/g, ' ');

  // near in letters or in use, but not the same field
  const OTHER = new Set([['country', 'county'], ['mail', 'email'], ['mailing', 'email'], ['user', 'use'], ['from', 'form'], ['start', 'state'], ['home', 'work'], ['mobile', 'home'], ['mobile', 'work'], ['company', 'companion'], ['street', 'state'], ['billing', 'shipping'], ['city', 'state'], ['month', 'year'], ['minimum', 'maximum'], ['min', 'max'], ['old', 'new'], ['current', 'new']].flatMap(([a, b]) => [a + ' ' + b, b + ' ' + a]));
  // how well do the words of the order name what stands on the field? 1 = the same
  const near = (P, L) => {
    if (!P.length || !L.length) return 0;
    if (P.join('') === L.join('')) return 1;
    const w = x => WEAK.has(x) ? 0.45 : /^\d+$/.test(x) ? 1.2 : 1, best = (x, l) => { let b = 0; for (const y of l) { const s = x === y ? 1 : (x.length > 2 && y.length > 2 && !OTHER.has(x + ' ' + y) ? gbxSimWord(x, y) : 0); if (s > b) b = s; } return b >= 0.7 ? b : 0; };
    let a = 0, n = 0, c = 0, m = 0;
    for (const x of P) { n += w(x); a += w(x) * best(x, L); }
    for (const y of L) { m += w(y); c += w(y) * best(y, P); }
    const p = a / n, l = c / m;
    // two words written as one: "zipcode" and "ZIP Code"
    if (p < 0.99 && l < 0.99 && (L.join('').includes(P.join('')) && P.join('').length > 4 || P.join('').includes(L.join('')) && L.join('').length > 5)) return 0.86;
    return p * (0.52 + 0.46 * l); };
  const SAME = new Set(['email', 'phone', 'first_name', 'last_name', 'full_name', 'middle_name', 'postcode', 'city', 'country', 'state', 'birthdate', 'company', 'username', 'password', 'gender', 'quantity', 'size', 'color', 'subject', 'message', 'comment', 'date_out', 'date_back', 'from_place', 'to_place', 'nationality', 'language', 'currency', 'guests', 'price', 'title', 'description', 'category', 'national_id', 'job', 'salary', 'website', 'address', 'time', 'date']);

  // every name a field goes by, in the page's words and in English
  const names = (f, langs) => {
    const out = [], add = (s, k) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); if (!t || t.length > 160 || !/\p{L}/u.test(t)) return; const c = content(t.replace(/\((?:[^()]*)\)/g, ' ')); if (c.length) out.push({t, c, k}); };
    add(f.label, 1); if (f.over && f.over !== f.label) add(f.over, 0.93); add(f.place, 0.94); if (f.c && f.c.label && f.c.label !== f.label) add(f.c.label, 0.92); if (f.name) add(camel(f.name), 0.84);
    if (langs.some(l => l !== 'en')) { const e = f.label && gbxEnglish(f.label, langs); if (e && e !== f.label) add(e, 0.97); }
    return out; };

  const quote = s => { const m = /^\s*(?:["\u201c\u201e\u00ab]([^"\u201d\u201c\u00bb]*)["\u201d\u201c\u00bb]|'([^']*)'|\u2018([^\u2019]*)\u2019|`([^`]*)`)\s*$/u.exec(s); return m ? (m[1] ?? m[2] ?? m[3] ?? m[4]) : null; };
  // quoted words are not looked into: they are masked by signs that nothing else uses
  const mask = s => String(s).replace(/["\u201c\u201e\u00ab][^"\u201d\u201c\u00bb]*["\u201d\u201c\u00bb]|(?<![\p{L}\p{N}])'[^']+'(?![\p{L}\p{N}])|\u2018[^\u2019]+\u2019(?![\p{L}])/gu, m => m[0] + '\u0001'.repeat(Math.max(0, m.length - 2)) + m[m.length - 1]);

  // "without any special characters", "in capital letters", "digits only": what is to be done to the value first
  const MOD = [
    [/\s*[,(]?\s*(?:without|with\s+no|removing|leaving\s+out|excluding|omitting)\s+(?:(?:any|all|the)\s+)?(?:special\s+(?:characters?|signs?|symbols?)|punctuation(?:\s+marks?)?|symbols?|formatting|dashes|hyphens|brackets|parenthes[ei]s|spaces|separators?)(?:\s*(?:,|and|or)\s*(?:special\s+characters?|punctuation|symbols?|dashes|hyphens|brackets|parenthes[ei]s|spaces|separators?))*\)?/iu, (v, m) => /special|punct|symbol|format/i.test(m) ? v.replace(/[^\p{L}\p{N}\s]/gu, '').replace(/(?<=\d)\s+(?=\d)/g, '').trim() : [[/dash|hyphen/i, /[-\u2010-\u2015]/g], [/bracket|parenth/i, /[()[\]{}]/g], [/space/i, /\s+/g], [/separator/i, /[\s.,-]/g]].reduce((a, [k, r]) => k.test(m) ? a.replace(r, '') : a, v).trim()],
    [/\s*[,(]?\s*(?:using\s+|as\s+|with\s+)?(?:only\s+(?:the\s+)?(?:digits|numbers)|(?:digits|numbers)\s+only)\)?/iu, v => v.replace(/\D+/g, '')],
    [/\s*[,(]?\s*(?:in|using|with|all\s+in)\s+(?:all\s+)?(?:capital\s+letters|capitals|upper\s*-?case(?:\s+letters)?|caps)\)?/iu, v => v.toUpperCase()],
    [/\s*[,(]?\s*(?:in|using|with|all\s+in)\s+(?:all\s+)?(?:small\s+letters|lower\s*-?case(?:\s+letters)?)\)?/iu, v => v.toLowerCase()]];
  // "Format (804)-(813)-(8888) without any special characters and fill in the phone number field"
  const FORMAT = /^(\W*(?:please\s+)?)(?:format|write|convert|rewrite|reformat|normali[sz]e|turn|take)\s+(.+?)\s+((?:without|with\s+no|as|using|in)\s+[\p{L}\s]{4,60}?)\s*,?\s+and\s+(?:then\s+)?(?:fill|enter|type|put|write|insert|input)\s+(?:(?:it|that|this|the\s+(?:result|number|text|value))\s+)?(?:(?:in|into|out|on)\s+)*(?=\S)/iu;

  // Values that are laid out as data: {"one way": True, "use miles": True, "upgrade": "MVP Gold 75K"}
  const laid = src => { const a = src.indexOf('{'), b = src.lastIndexOf('}'); if (a < 0 || b <= a) return null; const s = src.slice(a + 1, b), out = [], Q = /["'\u201c\u2018\u00ab`]/; let i = 0; const skip = r => { while (i < s.length && r.test(s[i])) i++; };
    const str = () => { const q = s[i], e = {'\u201c': '\u201d', '\u2018': '\u2019', '\u00ab': '\u00bb'}[q] || q; let j = i + 1, t = ''; while (j < s.length && s[j] !== e) { if (s[j] === '\\' && j + 1 < s.length) j++; t += s[j++]; } i = j + 1; return t.trim(); };
    while (skip(/[\s,;{}]/), i < s.length) { let k = '', v; if (Q.test(s[i])) k = str(); else { const m = /^[^:=,{}]{1,80}/.exec(s.slice(i)); if (!m) return null; k = m[0].trim(); i += m[0].length; } skip(/\s/); if (!/[:=]/.test(s[i] || '')) return null; i++; skip(/\s/);
      if (Q.test(s[i] || '')) v = str(); else if (s[i] === '[') { const e = s.indexOf(']', i); if (e < 0) return null; v = [...s.slice(i + 1, e).matchAll(/["'\u201c\u2018]([^"'\u201d\u2019]*)["'\u201d\u2019]|([^,\s][^,]*)/g)].map(m => (m[1] ?? m[2]).trim()).filter(Boolean); i = e + 1; } else if (s[i] === '{') continue; else { const m = /^[^,;}\n]*/.exec(s.slice(i)); i += m[0].length; v = m[0].trim(); v = /^(?:true|yes)$/i.test(v) ? true : /^(?:false|no)$/i.test(v) ? false : /^(?:none|null|n\/a|undefined)?$/i.test(v) ? null : v; }
      if (k) out.push({k: camel(k).trim(), v}); if (out.length > 60) return null; }
    return out.length ? {list: out, after: src.slice(b + 1).replace(/^[\s.,;]+/, '').replace(/^(?:and\s+)?(?:then\s+)?/i, '').trim()} : null; };

  // does this look like such an order at all? (then a page that is still being drawn is waited for)
  globalThis.gbxPairish = text => { const s = String(text || ''); return s.length < 600 && laid(s) ? true : s.length < 600 && VERB.test(s) && new RegExp('\\s(?:as|for|in|into|under|to|with)' + END + '|[:=]', 'iu').test(mask(s)); };

  // the field that these words name best, or null when none does, or two do
  globalThis.gbxFieldNamed = (phrase, fields, o = {}) => { const langs = o.langs || ['en'], c = content(phrase); if (!c.length) return null; const l = (fields || []).filter(f => !f.disabled).map(f => ({f, s: Math.max(0, ...names(f, langs).map(n => { let v = near(c, n.c); if (v < 0.88) { const m = gbxMeaning(phrase, langs), y = gbxMeaning(n.t.replace(/[*:\s]+$/, ''), langs), k = Object.keys(m).find(k => SAME.has(k) && m[k] > 2 && (y[k] || 0) > 1); if (k) v = Math.max(v, y[k] > 2 ? 0.9 : 0.8); } return v * n.k; }))})).filter(x => x.s >= (o.least || 0.62)).sort((a, b) => b.s - a.s); return l.length && !(l[1] && l[1].s > l[0].s - 0.02) ? l[0].f : null; };

  globalThis.gbxPairs = (text, fields, o = {}) => {
    const langs = o.langs || ['en'], now = o.now || new Date(); let src = String(text || '').trim();
    if (!src || src.length > 1500 || /\?\s*$/.test(src) || !fields || !fields.length) return null;
    const FM = FORMAT.exec(src); if (FM && MOD.some(([r]) => r.test(' ' + FM[3]))) src = FM[1] + 'Enter ' + FM[2] + ' ' + FM[3] + ' in ' + src.slice(FM[0].length);
    const use = fields.filter(f => !f.disabled && f.kind !== 'file'), front = use.filter(f => f.front), F = (front.length ? front : use).map(f => ({f, n: names(f, langs)})).filter(x => x.n.length); if (!F.length) return null;
    const means = new Map(), meaning = s => { const k = plain(s); if (!means.has(k)) means.set(k, gbxMeaning(s, langs)); return means.get(k); };
    const dateish = f => /^(?:date|datetime-local|month|week)$/.test(f.type || '') || f.date || (f.kind === 'text' && (/^\D{0,3}\d{1,4}[./-]\d{1,2}[./-]\d{2,4}\D{0,3}$/.test(String(f.value || '')) || /date|calendar/i.test([f.label, f.place, f.name].join(' ')) && !/(?:up|vali|man)date|candidate/i.test([f.label, f.place, f.name].join(' ')))) || (['text', 'combo', 'select'].includes(f.kind) && !/^(?:email|tel|number|password|url)$/.test(f.type || '') && !(f.options || []).length && (m => ['birthdate', 'date', 'date_out', 'date_back'].some(k => (m[k] || 0) > 1))(meaning(f.label || f.place || '')) || /(?:^|[^\p{L}])(?:dd|mm|yyyy|yy|\u00e5\u00e5\u00e5\u00e5|jjjj|tt|aaaa|jj)[./\-\s](?:dd|mm|yyyy|yy|\u00e5\u00e5\u00e5\u00e5|jjjj|tt|aaaa|jj)/iu.test(f.place || ''));

    // ---- which field do these words name?
    const found = new Map();
    const field = phrase => { const key = plain(phrase); if (found.has(key)) return found.get(key);
      let p = String(phrase).replace(/^\s*(?:the\s+|a\s+|an\s+|my\s+|your\s+)?(?:field|box|input|dropdown|list|menu|question|label)\s+(?:(?:called|named|labell?ed|titled|for|with\s+the\s+(?:label|name|title))\s+)?(?=\S)/iu, ' ').trim(); const q = quote(p); if (q !== null) p = q;
      const bare = p.replace(new RegExp('\\s+' + KIND + '\\s*$', 'iu'), '').trim(), tries = [...new Set([p, bare, bare.replace(/^.*\s(?:called|named|labell?ed|titled)\s+/iu, '')])].filter(x => /\p{L}|\d/u.test(x)); let out = [];
      for (const x of tries) { const c = content(x); if (!c.length || c.length > 9) continue; const m = meaning(x.replace(/^(?:the|a|an|my|your)\s+/i, '').replace(/['\u2019]s(?!\p{L})/gu, ''));
        for (const {f, n} of F) { let s = 0; for (const l of n) { let v = near(c, l.c); if (v < 0.88) { const y = meaning(l.t.replace(/[*:\s]+$/, '')), k = Object.keys(m).find(k => SAME.has(k) && m[k] > 2 && (y[k] || 0) > 1); if (k) v = Math.max(v, y[k] > 2 ? 0.9 : 0.8); } s = Math.max(s, v * l.k); } if (s > 0.5) { const old = out.find(z => z.f === f); if (old) old.s = Math.max(old.s, s); else out.push({f, s}); } } }
      out.sort((a, b) => b.s - a.s); found.set(key, out); return out; };

    // ---- can this be the value of that field?
    const value = (raw, f, hit) => { let v = raw.trim().replace(/^[,;:\s]+|[,;\s]+$/g, ''), q = quote(v), wasQ = q !== null; const mods = []; if (!wasQ) for (const [r, g] of MOD) { const m = r.exec(v); if (m && m.index > 0) { mods.push([g, m[0]]); v = (v.slice(0, m.index) + v.slice(m.index + m[0].length)).trim(); q = quote(v); wasQ = q !== null; } }
      if (!wasQ) { // "zipcode 08544", "the name Gregory", "the text "abc""
        const m = /^(?:the\s+|a\s+|an\s+)?((?:[\p{L}\p{M}'\u2019-]+\s+){1,4}?)(?=\S)/u.exec(v); let cut = 0; const w = v.split(/\s+/); for (let k = Math.min(4, w.length - 1); k > 0 && m; k--) { const head = w.slice(0, k).join(' '), rest = w.slice(k).join(' '); if (!/^["\u201c\u2018'(+\d]|^\p{Lu}/u.test(rest) && f.kind !== 'select' && f.kind !== 'radio' && f.kind !== 'combo') continue; const c = content(head); if (!c.length) continue; if (/^(?:the\s+)?(?:value|text|word|words|name|number|code|date|phrase|option|string|amount|choice|item|time|day)$/iu.test(head) || Math.max(...names(f, langs).map(l => near(c, l.c))) > 0.8) { cut = k; break; } }
        if (cut) { v = w.slice(cut).join(' '); q = quote(v); wasQ = q !== null; } }
      if (wasQ) v = q; else v = v.replace(/^(?:to|as|with|is|be)\s+(?=\S)/iu, '').replace(/[.!]+$/, m => /\p{L}\.$/u.test(v) && /(?:^|\s)(?:\p{L}\.)+$|(?:Inc|Ltd|Co|Corp|Jr|Sr|St|Dr|Mr|Mrs|Ms|No)\.$/u.test(v) ? m : ''); if (!v || v.length > 1000) return null;
      if (!wasQ && /["\u201c\u00ab][^"\u201d\u00bb]+["\u201d\u00bb]/.test(v)) return null;
      // what the person has and what stands somewhere is not a value: Memory and the page know it
      if (!wasQ && /^(?:my|our|your|his|her|their|its|it|them|this|that|these|those|some|any|something|anything|everything|random|same)(?!\p{L})/iu.test(v) && !(f.options || []).length) return null;
      for (const [g, m] of mods) v = g(v, m); if (!v) return null;
      const says = v, opts = (f.options || []).filter(x => String(x).trim()), day = () => { const d = gbxDays(v, langs, now); return d.length === 1 && (v.length - (d[0].to - d[0].from)) < 14 ? d[0].iso : d.length > 1 ? null : gbxDayOf(v, langs, now, f.label || '') || null; };
      if (f.kind === 'check') { if (/^(?:yes|on|true|checked|ticked|selected|enabled)$/i.test(v)) return {v: true, s: 1}; if (/^(?:no|off|false|unchecked|unticked|none|disabled)$/i.test(v)) return {v: false, s: 1}; return null; }
      if (opts.length) { const l = opts.find(x => plain(x) === plain(v)) || (r => typeof r === 'string' ? r : r ? opts.find(x => plain(x) === plain(v)) || '' : '')(gbxInOptions(v, opts)) || gbxChoose(opts, {role: '', type: 'quote', value: v}, langs, f.label || ''); if (l) return {v: l, s: 1, asked: v}; if (['select', 'radio', 'checks', 'swatch'].includes(f.kind) || f.faced) return null; }
      if (dateish(f)) { const d = day(); if (d) return {v: says, iso: d, s: 1}; if (/^(?:date|datetime-local|month|week)$/.test(f.type || '')) return null; if (!wasQ && !/\d/.test(v)) return null; }
      if (f.readonly && f.kind === 'text') return null;
      if (f.type === 'number' || f.type === 'range') { if (f.type === 'range') return {v, s: 1}; const n = /[-+]?\d[\d.,\s]*/.exec(gbxCountWords ? gbxCountWords(v) : v); if (!n) return null; return {v: wasQ ? v : String(gbxNumber ? gbxNumber(n[0].trim()) ?? n[0].trim() : n[0].trim()), s: 1}; }
      if (f.type === 'email' && !/@/.test(v)) return null; if (f.type === 'tel' && (v.match(/\d/g) || []).length < 3) return null; if (f.type === 'time') { const c = globalThis.gbxClocks ? gbxClocks(v) : []; if (!c.length) return null; const n = c[0].n !== undefined ? c[0].n : c[0]; return {v: typeof n === 'number' ? String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0') : v, s: 1}; }
      if (!wasQ && /^(?:the|a|an)\s+\p{Ll}/u.test(v) && v.split(/\s+/).length < 5 && !['area', 'rich'].includes(f.kind)) return null;
      return {v, s: wasQ || /\d|@|^\p{Lu}/u.test(v) ? 1 : 0.94}; };

    // ---- data in braces: every name has to be a field, or a choice that one of the lists offers
    const D_ = laid(src); if (D_) { const set = [], miss = []; for (const {k, v} of D_.list) { if (v === null || v === '') continue; const at = {s: 0.9, a: 0, b: 0, verb: 'fill', way: 'D', name: k}, l = field(k).filter(x => x.s >= 0.6), choice = () => { let b = null; for (const f of use) for (const x of f.options || []) { const s = near(content(k), content(x)); if (s > 0.8 && (!b || s > b.s) && ['radio', 'select', 'combo', 'checks'].includes(f.kind)) b = {f, v: x, s}; } return b; }; let hit = null;
        if (typeof v === 'boolean') { const c = l.find(x => x.f.kind === 'check'), o = choice(); if (c && !(o && o.s > c.s)) hit = {f: c.f, v}; else if (o) { if (v) hit = {f: o.f, v: o.v}; else continue; } else for (const x of l) { const y = value(v ? 'Yes' : 'No', x.f); if (y && (x.f.options || []).length) { hit = {f: x.f, v: y.v}; break; } } }
        else if (Array.isArray(v)) { const x = l.find(x => (x.f.options || []).length); if (x) { const g = v.map(w => value('"' + w + '"', x.f)).filter(Boolean).map(y => y.v); if (g.length) hit = {f: x.f, v: g}; } else if (l[0]) hit = {f: l[0].f, v: v.join(', ')}; }
        else for (const x of l) { const y = value('"' + String(v).replace(/"/g, '\'') + '"', x.f); if (y) { hit = {f: x.f, v: y.v, iso: y.iso, asked: y.asked}; break; } }
        if (hit && !set.some(x => x.f === hit.f && !Array.isArray(x.v))) set.push({...at, ...hit}); else miss.push(k); }
      return set.length && set.length >= miss.length ? {set, miss, rest: ORDER.test(D_.after) ? D_.after : '', verb: 'fill'} : null; }

    // ---- one clause: verb, value and field in either order
    const LINK = new RegExp('\\s+(as|for|in|into|inside|on|onto|under|at|to|with|is|be|should\\s+be|must\\s+be|equals)' + END + '(?:\\s+(?:being|equal\\s+to))?\\s*|\\s*(:|=)\\s*', 'giu'), AFTER = new RegExp('\\s*,?\\s+(?:in|on|under|from|of|at|within|inside|below|above|for|near|to|beside|by|using|through|via|using)' + END, 'giu');
    const clause = (from, to, first) => { let seg = src.slice(from, to), v0 = VERB.exec(seg), verb = v0 ? v0[1].toLowerCase() : '', body = v0 ? seg.slice(v0[0].length) : seg.replace(/^\s*(?:and|then|also)\s+/i, ''); body = body.replace(/\s+(?:please|now)\s*$/i, '').replace(/[\s,;]+$/, ''); if (!body.trim()) return null; const M = mask(body), at = src.indexOf(body, from); let best = null, second = null;
      const offer = (F_, V_, way, less, link) => { const l = field(F_); if (!l.length || l[0].s < 0.62) return; const top = l.filter(x => x.s > l[0].s - 0.035); let hit = null;
        const okay = top.map(x => ({x, w: value(V_, x.f)})).filter(y => y.w); if (!okay.length) return;
        // fields of one and the same name: the place said with them decides, else nobody can know
        if (okay.length > 1) { const pl = less.place ? content(less.place) : [], r = pl.length ? okay.map(y => [Math.max(near(pl, content(y.x.f.section || '')), near(pl, content(y.x.f.c && y.x.f.c.sec || ''))), y]).sort((a, b) => b[0] - a[0]) : []; if (r.length && r[0][0] > 0.6 && r[0][0] > r[1][0] + 0.1) hit = r[0][1]; else if (okay[0].x.s > okay[1].x.s + 0.012) hit = okay[0]; else { const o_ = okay.filter(y => ['select', 'radio', 'combo'].includes(y.x.f.kind) && (y.x.f.options || []).length); if (o_.length === 1) hit = o_[0]; else return void (best = best || {tie: 1, s: 0}); } } else hit = okay[0];
        const s = hit.x.s * hit.w.s - less.n; if (way === 'C' && hit.x.s < 0.88) return; if (!best || best.tie || s > best.s + 1e-9) { if (best && !best.tie && best.f !== hit.x.f) second = best; best = {f: hit.x.f, v: hit.w.v, iso: hit.w.iso, asked: hit.w.asked, name: String(hit.x.f.label || F_).slice(0, 80), s, a: at, b: at + body.length, verb, way, link}; } };
      const heads = s => { const m_ = mask(s), out = [{t: s, n: 0, place: ''}]; for (const m of m_.matchAll(AFTER)) if (m.index > 0) out.push({t: s.slice(0, m.index), n: 0.015 + out.length * 0.004, place: s.slice(m.index + m[0].length)}); return out; };
      for (const m of M.matchAll(LINK)) { const l = body.slice(0, m.index), r = body.slice(m.index + m[0].length), k = (m[1] || m[2]).toLowerCase().replace(/\s+/g, ' '); if (!l.trim() || !r.trim()) continue;
        if (/^(?:as|for|in|into|inside|on|onto|under|at)$/.test(k) && verb) for (const h of heads(r)) offer(h.t, l, 'A', {n: h.n + (k === 'as' ? 0 : 0.01), place: h.place}, k);
        if (/^(?:as|for)$/.test(k) && !verb && !first) for (const h of heads(r)) offer(h.t, l, 'A', {n: h.n + 0.01, place: h.place}, k);
        if ((/^(?:to|with|=|:)$/.test(k) || (k === 'as' && verb)) && (verb || !first || /^[:=]$/.test(k)) || /^(?:is|be|should be|must be|equals)$/.test(k) && !verb && !first) for (const h of heads(l)) offer(h.t, r, 'B', {n: h.n + (k === 'as' ? 0.02 : 0), place: h.place}, k); }
      // "3 adults", "1 child of age 14": the number stands before the name of a field that counts
      if (verb) { const m = /^(?:another\s+|(?:an?\s+)?additional\s+|just\s+|only\s+)?(\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+((?:[\p{L}-]+\s+){0,2}?[\p{L}-]{3,})(?:\s*,?\s*\(?(?:(?:(?:of|at|with)\s+)?(?:the\s+|an?\s+)?age[sd]?(?:\s+of)?\s+(\d{1,2})(?:\s*(?:years?(?:\s+old)?|yrs?))?|(?:who\s+is\s+)?(\d{1,2})\s*-?\s*(?:years?|yrs?)[\s-]*old)\)?)?$/iu.exec(body.trim()); if (m) { const NUM = {a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12}, n = NUM[m[1].toLowerCase()] || +m[1], old = m[3] || m[4], l = field(m[2]).filter(x => x.s > 0.62 && (/^(?:number|range)$/.test(x.f.type || '') || /^\D{0,14}\d{1,3}\D{0,14}$/.test(String(x.f.value || '')) || (x.f.options || []).filter(o => /\d/.test(o)).length > 1)); if (l.length && !(l[1] && l[1].s > l[0].s - 0.02)) { const f = l[0].f, was = /^(?:add)$/.test(verb) ? +(/\d+/.exec(String(f.value || '')) || [0])[0] : 0, v = String(was + n), o = (f.options || []).find(x => new RegExp('^\\D*' + v + '\\D*$').test(x)); if (!best || best.tie || best.s < 0.9) best = {f, v: o || v, asked: v, name: String(f.label || m[2]).slice(0, 80), s: 0.9, a: at, b: at + body.length, verb, way: 'N', ...(old ? {age: +old} : {})}; if (old) { const g = field('age').filter(x => x.s > 0.6 && x.f !== f); if (g.length === 1) best.also = {f: g[0].f, v: (g[0].f.options || []).find(x => new RegExp('^\\D*' + old + '\\D*$').test(x)) || old, name: g[0].f.label, s: 0.9, a: at, b: at + body.length, verb, way: 'N'}; } } } }
      // "the font Times from the dropdown", "zipcode 08544": the name stands right before the value
      if (verb) for (const h of heads(body)) { const w = h.t.trim().split(/\s+/); if (h.place && !new RegExp('(?:^|\\s)' + KIND + '\\W*$', 'iu').test(h.place) && h.t !== body) continue; for (let k = 1; k < Math.min(6, w.length); k++) if (!(/^(?:set|change|update|make|edit|correct)$/.test(verb) && /^[\p{L}-]+(?:\s+[\p{L}-]+)?\s+(?:to|as|with|equal)\s+\S/iu.test(mask(w.slice(k).join(' '))))) offer(w.slice(0, k).join(' '), w.slice(k).join(' '), 'C', {n: h.n + 0.05, place: h.place}, ''); }
      if (!best || best.tie) return best; if (second && second.s > best.s - 0.02 && second.f !== best.f && second.way !== best.way) return null; return best; };

    // ---- the sentence as a row of such clauses, and what comes after them
    const Mx = mask(src), cuts = [{a: 0, b: 0}]; for (const m of Mx.matchAll(/\s*[,;]\s*(?:(?:and|then|and\s+then)\s+)?|\s+(?:and\s+then|and|then|&)\s+|(?<=[\p{L}\p{N}"\u201d')\u0001])[.!]\s+(?=\S)|\s*\n+\s*/giu)) if (m.index > 0) cuts.push({a: m.index, b: m.index + m[0].length}); if (cuts.length > 26) return null; cuts.push({a: src.length, b: src.length});
    const memo = new Map(), go = i => { if (i >= cuts.length - 1) return {n: 0, s: 0, set: [], rest: ''}; if (memo.has(i)) return memo.get(i); let best = null; const from = cuts[i].b;
      for (let j = i + 1; j < cuts.length && j - i < 9; j++) { const c = clause(from, cuts[j].a, i === 0); if (!c || c.tie) continue; const r = go(j); if (!r || r.set.some(x => x.f === c.f)) continue; const t = {n: r.n + 1, s: r.s + c.s, set: [{...c, verb: c.verb || ''}, ...r.set], rest: r.rest}; if (!best || t.n > best.n || (t.n === best.n && t.s > best.s)) best = t; }
      const left = src.slice(from).replace(/^[\s,;.]+/, '').trim(); if (i > 0 && ORDER.test(left) && (!best || (best.rest && best.rest.length > left.length))) best = best || {n: 0, s: 0, set: [], rest: left};
      memo.set(i, best); return best; };
    const r = go(0); if (!r || !r.set.length) return null; if (r.set.some(x => x.s < 0.6)) return null;
    for (const x of [...r.set]) if (x.also && !r.set.some(y => y.f === x.also.f)) r.set.splice(r.set.indexOf(x) + 1, 0, x.also);
    return {set: r.set, rest: /^\W*(?:do\s+not|don['\u2019]?t|never)\s+(?:submit|send|save|press)/iu.test(r.rest) ? '' : r.rest, verb: r.set[0].verb}; };
})();
