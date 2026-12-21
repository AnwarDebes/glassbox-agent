// When something is to be done. "Every weekday at 8, find new jobs" is taken apart into a time and the instruction that is
// left. English and Norwegian. A time is only read at the start or the end of a sentence, never inside quotes, so that
// "what is the weather tomorrow" stays a question.
//   gbxWhen(text, now)     {when, rest, say} or null
//   gbxNext(when, after)   the first moment after `after` (ms), in the computer's own time zone, also across summer time
//   gbxWhenSay(when)       the same in plain words
const WHEN_DAYS = [['sunday', 's\u00f8ndag', 'sun'], ['monday', 'mandag', 'mon'], ['tuesday', 'tirsdag', 'tue', 'tues'], ['wednesday', 'onsdag', 'wed'], ['thursday', 'torsdag', 'thu', 'thur', 'thurs'], ['friday', 'fredag', 'fri'], ['saturday', 'l\u00f8rdag', 'sat']];
const WHEN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'ma[iy]', 'jun', 'jul', 'aug', 'sep', 'o[ck]t', 'nov', 'de[cs]'];
const DAYNAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NUMWORD = {a: 1, an: 1, one: 1, en: 1, et: 1, ett: 1, ei: 1, two: 2, to: 2, other: 2, second: 2, annen: 2, annenhver: 2, three: 3, tre: 3, four: 4, fire: 4, five: 5, fem: 5, six: 6, seks: 6, ten: 10, ti: 10, fifteen: 15, femten: 15, twenty: 20, tjue: 20, thirty: 30, tretti: 30, half: 0.5};
const whenNum = s => s === undefined || s === '' ? 1 : /^\d/.test(s) ? parseFloat(String(s).replace(',', '.')) : NUMWORD[s] || NUMWORD[String(s).replace(/th$/, '')] || 1;

const W_DAY = '(?:(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?s?|(?:s\u00f8n|man|tirs|ons|tors|fre|l\u00f8r)dag(?:er|ene)?)';
const W_DAYS = W_DAY + '(?:\\s*(?:,|and|og|&|,\\s*and|,\\s*og)\\s*' + W_DAY + ')*';
const W_CLOCK = '(?:(?:at|kl\\.?|klokka|klokken|by|around|@)\\s*)?(?:\\d{1,2}(?:[:.]\\d{2})?\\s*(?:am|pm|a\\.m\\.|p\\.m\\.|o.?clock)|\\d{1,2}[:.]\\d{2}|noon|midday|midnight|midnatt)|(?:at|kl\\.?|klokka|klokken)\\s*\\d{1,2}(?!\\s*(?:%|kr|usd|eur|percent|\\d))';
const W_CLOCKS = '(?:' + W_CLOCK + ')(?:\\s*(?:,|and|og)\\s*(?:' + W_CLOCK + '|\\d{1,2}(?:[:.]\\d{2})?))*';
const W_PART = '(?:in the |on the |om )?(?:morning|afternoon|evening|night|morgenen|formiddagen|ettermiddagen|kvelden|natten)s?';
const W_NUM = '(?:\\d+(?:[.,]\\d+)?|an?|one|en|et|ett|ei|two|to|three|tre|four|fire|five|fem|six|seks|ten|ti|fifteen|femten|twenty|tjue|thirty|tretti|half an?)';
const W_UNIT = '(?:min(?:ute?s?|utt(?:er)?|s)?|hours?|hrs?|timer?|days?|dag(?:er)?|weeks?|uker?|months?|m\u00e5ned(?:er)?)';
const W_MON = '(?:jan(?:uary?|uar)?|feb(?:ruary?|ruar)?|mar(?:ch|s)?|apr(?:il)?|ma[iy]|june?|juni?|july?|juli?|aug(?:ust)?|sep(?:t|tember)?|o[ck]t(?:ober)?|nov(?:ember)?|de[cs](?:ember)?)';
const EVERY = '(?:every|each|hver|hvert|per)';
const REPEATS = [
  ['weekdays', EVERY + '\\s+(?:week\\s?day|working day|work day|hverdag|ukedag|virkedag|arbeidsdag)s?|(?:on |p\u00e5 )?(?:weekdays|working days|hverdager|ukedager|virkedager|hverdagene)'],
  ['weekends', EVERY + '\\s+(?:weekend|helg)s?|(?:on |at |i )?(?:the )?(?:weekends|helgene|helger)'],
  ['named', EVERY + '\\s+(?:' + W_DAYS + ')|(?:on|p\u00e5)\\s+(?:sun|mon|tues|wednes|thurs|fri|satur)days(?:\\s*(?:,|and|og|&)\\s*(?:sun|mon|tues|wednes|thurs|fri|satur)days)*'],
  ['part', EVERY + '\\s+(?:morning|afternoon|evening|night|noon|morgen|formiddag|ettermiddag|kveld|natt)'],
  ['monthday', '(?:on\\s+)?(?:the\\s+|den\\s+)?(?:\\d{1,2}(?:st|nd|rd|th|\\.)?|first|f\u00f8rste)\\s*(?:day\\s*)?(?:of\\s+|i\\s+)?' + EVERY + '\\s+(?:month|m\u00e5ned)|' + EVERY + '\\s+(?:month|m\u00e5ned)\\s+(?:on\\s+)?(?:the\\s+|den\\s+)?(?:\\d{1,2}(?:st|nd|rd|th|\\.)?|first|f\u00f8rste)'],
  ['times', '(?:twice|two times|three times|four times|to ganger|tre ganger|fire ganger)\\s+(?:a|per|om|every|each)\\s+(?:day|dagen)'],
  ['step', '(?:' + EVERY + '\\s+(?:other|second|' + W_NUM + '(?:st|nd|rd|th|\\.)?)|annenhver|annethvert)\\s+' + W_UNIT],
  ['unit', EVERY + '\\s+(?:single\\s+|eneste\\s+)?(?:minute|hour|day|week|month|minutt|time|dag|uke|m\u00e5ned)|(?:once|en gang|\u00e9n gang)\\s+(?:a|an|per|i|om|every)\\s+(?:day|week|month|hour|dagen|uken|uka|m\u00e5neden|timen)|hourly|daily|weekly|monthly|daglig|ukentlig|m\u00e5nedlig'],
];
const ONCE = [
  ['in', '(?:in|after|om|etter)\\s+(?:about\\s+|ca\\.?\\s+)?(?:half an hour|en halv time|' + W_NUM + '\\s+' + W_UNIT + ')(?:\\s+from now)?'],
  ['date', '(?:on\\s+|p\u00e5\\s+)?(?:the\\s+|den\\s+)?(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+)?' + W_MON + '(?:\\s+\\d{4})?|' + W_MON + '\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?)'],
  ['day', '(?:tomorrow|today|tonight|this (?:morning|afternoon|evening)|i\\s?morgen(?: tidlig)?|i\\s?dag|i\\s?kveld|i\\s?natt|i ettermiddag|i\\s?overmorgen|the day after tomorrow|(?:on|next|this|p\u00e5|neste|f\u00f8rstkommende)\\s+' + W_DAY + ')(?:\\s+(?:morning|afternoon|evening|night|morgen|formiddag|ettermiddag|kveld))?'],
];
const HOUR_OF = [[/afternoon|ettermiddag/, 15], [/morning|morgen|formiddag/, 8], [/evening|kveld|tonight/, 18], [/night|natt/, 22], [/noon/, 12]];
const pad2 = n => String(n).padStart(2, '0');

function whenClocks(s) {
  const out = [], rx = /(noon|midday)|(midnight|midnatt)|(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/gi; let m;
  while ((m = rx.exec(s))) {
    if (m[1]) out.push('12:00'); else if (m[2]) out.push('00:00');
    else { let h = +m[3]; const mi = +(m[4] || 0), ap = (m[5] || '').toLowerCase()[0]; if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0; if (h < 24 && mi < 60) out.push(pad2(h) + ':' + pad2(mi)); }
  }
  return [...new Set(out)].sort();
}
const whenPart = s => { const p = HOUR_OF.find(([rx]) => rx.test(s)); return p ? pad2(p[1]) + ':00' : ''; };
const whenDays = s => WHEN_DAYS.map((names, i) => [names, i]).filter(([names]) => names.some(n => new RegExp('(^|[^\\p{L}])' + n + '(?:day)?(?:s|er|ene)?(?![\\p{L}])', 'iu').test(s))).map(x => x[1]);

function gbxWhen(text, now = Date.now()) {
  // words in quotes are not looked at, but keep their place
  const src = String(text || '').trim(), low = src.toLowerCase().replace(/"[^"]*"|\u201c[^\u201d]*\u201d|\u00ab[^\u00bb]*\u00bb/g, x => '\u0001'.repeat(x.length));
  if (!low) return null;
  const mid = /^((?:please\s+)?(?:remind me|minne? meg(?: p\u00e5)?))\s+(.+?)[\s,]+((?:to|about|that|p\u00e5|om|at|\u00e5)\s+.+)$/i.exec(src);  // "remind me tomorrow at 9 to call": the time stands in the middle
  if (mid) { const w = gbxWhen(mid[2] + ', xyz', now); if (w && w.rest === 'Xyz') return {...w, rest: mid[1][0].toUpperCase() + mid[1].slice(1) + ' ' + mid[3]}; }
  const clock = '(?:\\s*,?\\s*(?:' + W_PART + ')?\\s*,?\\s*(' + W_CLOCKS + '))', part = '(\\s+' + W_PART + ')?';
  const tidy = s => s.replace(/^[\s,;:.\-\u2013]+/, '').replace(/^(?:then|please|and|s\u00e5|v\u00e6r s\u00e5 snill)\s+/i, '').replace(/[\s,;]+$/, '').trim();
  const hits = [];
  for (const [repeat, list] of [[true, REPEATS], [false, ONCE]]) for (const [kind, rx] of list) {
    // time words before or after the day: "every monday at 8", "at 8 every monday"
    const body = '(?:(' + W_CLOCKS + ')\\s*,?\\s+)?((?:' + rx + '))' + part + clock + '?';
    const a = new RegExp('^(?:please\\s+|from now on,?\\s+)?' + body + '(?=[\\s,:.]|$)', 'i').exec(low), b = new RegExp('(?:^|[\\s,])' + body + '[\\s.!]*$', 'i').exec(low);
    if (a) hits.push({kind, repeat, at: 'start', m: a, len: a[0].length, rest: tidy(src.slice(a[0].length))});
    if (b) hits.push({kind, repeat, at: 'end', m: b, len: b[0].length, rest: tidy(src.slice(0, b.index))});
  }
  { const only = '((?:' + W_CLOCK + '))', a = new RegExp('^' + only + '(?=[\\s,:]|$)', 'i').exec(low), b = new RegExp('(?:^|[\\s,])' + only + '[\\s.!]*$', 'i').exec(low), sure = s => /\d[:.]\d{2}|kl|am\b|pm\b|noon|midnight|midnatt|at \d/i.test(s);
    if (a && sure(a[1])) hits.push({kind: 'clock', at: 'start', m: a, len: a[0].length, rest: tidy(src.slice(a[0].length))});
    if (b && sure(b[1]) && /[:.]\d{2}|kl|am\b|pm\b|noon|midnight|midnatt/i.test(b[1])) hits.push({kind: 'clock', at: 'end', m: b, len: b[0].length, rest: tidy(src.slice(0, b.index))}); }
  hits.sort((x, y) => y.len - x.len || (y.repeat ? 1 : 0) - (x.repeat ? 1 : 0));
  for (const h of hits) {
    if (!h.rest || h.rest.length < 3) continue;
    const when = whenOf(h, now, low); if (!when) continue;
    // "tomorrow" or "on Friday" at the end without a time of day usually belongs to the question itself
    if (h.kind === 'day' && h.at === 'end' && !/^(?:please\s+)?(?:remind|minne? meg|husk)/.test(low) && !whenClocks((h.m[1] || '') + ' ' + (h.m[4] || '')).length) continue;
    if (h.kind === 'date' && h.at === 'end' && !/^(?:please\s+)?(?:remind|minne? meg|husk)/.test(low) && !whenClocks((h.m[1] || '') + ' ' + (h.m[4] || '')).length) continue;
    const next = gbxNext(when, now); if (!next) continue;
    return {when, rest: h.rest[0].toUpperCase() + h.rest.slice(1), say: gbxWhenSay(when, now), next};
  }
  return null;
}
function whenOf(h, now, low) {
  if (h.kind === 'clock') { const [t] = whenClocks(h.m[1]); if (!t) return null; const d = new Date(now), [hh, mm] = t.split(':').map(Number); let at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm).getTime(); if (at <= now) at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, hh, mm).getTime(); return {kind: 'once', at}; }
  const s = h.m[2] || '', times = whenClocks(((h.m[1] || '') + ' ' + (h.m[4] || '')).trim()), of = whenPart(s + ' ' + (h.m[3] || '')), T = def => times.length ? times : [of || def];
  const all = [0, 1, 2, 3, 4, 5, 6], n0 = new Date(now), hm = pad2(n0.getHours()) + ':' + pad2(n0.getMinutes());
  switch (h.kind) {
    case 'weekdays': return {kind: 'days', days: [1, 2, 3, 4, 5], times: T('08:00')};
    case 'weekends': return {kind: 'days', days: [0, 6], times: T('10:00')};
    case 'named': { const days = whenDays(s); return days.length ? {kind: 'days', days, times: T('08:00')} : null; }
    case 'part': return {kind: 'days', days: all, times: T('08:00')};
    case 'times': return {kind: 'days', days: all, times: times.length ? times : /three|tre /.test(s) ? ['08:00', '13:00', '18:00'] : /four|fire /.test(s) ? ['08:00', '12:00', '16:00', '20:00'] : ['08:00', '18:00']};
    case 'monthday': { const d = /first|f\u00f8rste/.test(s) ? 1 : +(/\d{1,2}/.exec(s) || [0])[0]; return d >= 1 && d <= 31 ? {kind: 'month', day: d, times: T('08:00')} : null; }
    case 'unit': case 'step': {
      const u = /min/.test(s) ? 'min' : /hour|hrs?|hourly|timen?\b|timer|timen/.test(s) ? 'hour' : /week|uke/.test(s) ? 'week' : /month|m\u00e5ned/.test(s) ? 'month' : 'day';
      const k = h.kind === 'unit' ? 1 : /other|second|annen|annet/.test(s) ? 2 : whenNum((new RegExp('(?:every|each|hver|hvert|per)\\s+(' + W_NUM + ')', 'i').exec(s) || [])[1]);
      if (u === 'min' || u === 'hour') return {kind: 'every', ms: Math.max(5, k * (u === 'min' ? 1 : 60)) * 60000, from: now};
      if (u === 'day') return k === 1 ? {kind: 'days', days: all, times: T('08:00')} : {kind: 'step', n: k, from: now, times: T('08:00')};
      if (u === 'week') return {kind: 'step', n: 7 * k, from: now, times: T(hm)};
      return {kind: 'month', day: Math.min(28, n0.getDate()), times: T('08:00')}; }
    case 'in': { if (/half an hour|halv time/.test(s)) return {kind: 'once', at: now + 18e5};
      const m = new RegExp('(' + W_NUM + ')\\s+(' + W_UNIT + ')', 'i').exec(s); if (!m) return null; const k = whenNum(m[1]), u = m[2];
      if (/^(?:month|m\u00e5ned)/.test(u)) { const d = new Date(now); d.setMonth(d.getMonth() + k); return {kind: 'once', at: d.getTime()}; }
      if (/^(?:day|dag|week|uke)/.test(u)) { const d = new Date(now); d.setDate(d.getDate() + k * (/^(?:week|uke)/.test(u) ? 7 : 1)); if (times.length) { const [hh, mm] = times[0].split(':').map(Number); d.setHours(hh, mm, 0, 0); } return {kind: 'once', at: d.getTime()}; }
      return {kind: 'once', at: now + k * (/^(?:min)/.test(u) ? 60000 : 36e5)}; }
    case 'date': { let y = n0.getFullYear(), mo, d; const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
      if (iso) [y, mo, d] = [+iso[1], +iso[2] - 1, +iso[3]]; else { mo = WHEN_MONTHS.findIndex(x => new RegExp('(^|[^a-z])' + x, 'i').test(s)); d = +(/(^|\D)(\d{1,2})(?!\d)/.exec(s) || [])[2]; const yy = /\d{4}/.exec(s); if (yy) y = +yy[0]; }
      if (!(mo >= 0) || !d) return null; const [hh, mm] = T('08:00')[0].split(':').map(Number); let at = new Date(y, mo, d, hh, mm).getTime(); if (at <= now && !iso && !/\d{4}/.test(s)) at = new Date(y + 1, mo, d, hh, mm).getTime(); return at > now ? {kind: 'once', at} : null; }
    case 'day': { const days = whenDays(s); let add = /after tomorrow|overmorgen/.test(s) ? 2 : /tomorrow|i\s?morgen/.test(s) ? 1 : 0;
      const [hh, mm] = T('08:00')[0].split(':').map(Number);
      if (days.length) { add = (days[0] - n0.getDay() + 7) % 7; if (!add && new Date(n0.getFullYear(), n0.getMonth(), n0.getDate(), hh, mm).getTime() <= now) add = 7; if (!add && /next|neste/.test(s)) add = 7; }
      const at = new Date(n0.getFullYear(), n0.getMonth(), n0.getDate() + add, hh, mm).getTime(); return at > now ? {kind: 'once', at} : null; }
  }
  return null;
}
function gbxNext(w, after) {
  if (!w) return 0;
  if (w.kind === 'once') return w.at > after ? w.at : 0;
  if (w.kind === 'every') { const k = Math.floor((after - w.from) / w.ms) + 1; return w.from + Math.max(1, k) * w.ms; }
  const a = new Date(after), times = (w.times && w.times.length ? w.times : ['08:00']).map(t => t.split(':').map(Number));
  const day0 = w.kind === 'step' ? new Date(w.from) : null, dayNo = d => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);  // whole days, whatever summer time does to their length
  for (let i = 0; i < 800; i++) {
    const d = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const fits = w.kind === 'days' ? w.days.includes(d.getDay()) : w.kind === 'month' ? d.getDate() === Math.min(w.day, last) : (dayNo(d) - dayNo(day0)) >= 0 && (dayNo(d) - dayNo(day0)) % w.n === 0;
    if (!fits) continue;
    for (const [h, m] of times) { const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime(); if (at > after) return at; }
  }
  return 0;
}
function gbxWhenSay(w, now = Date.now()) {
  const at = t => { const d = new Date(t), n = new Date(now), day = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5), c = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return (day === 0 ? 'Today' : day === 1 ? 'Tomorrow' : day > 1 && day < 7 ? DAYNAME[d.getDay()] : d.getDate() + ' ' + d.toLocaleString('en-GB', {month: 'long'}) + (d.getFullYear() !== n.getFullYear() ? ' ' + d.getFullYear() : '')) + ' at ' + c; };
  if (!w) return '';
  if (w.kind === 'once') return at(w.at);
  if (w.kind === 'every') { const m = w.ms / 60000; return m % 60 ? 'Every ' + m + ' minutes' : m === 60 ? 'Every hour' : 'Every ' + m / 60 + ' hours'; }
  const t = ' at ' + w.times.join(' and ');
  if (w.kind === 'month') return 'On day ' + w.day + ' of every month' + t;
  if (w.kind === 'step') return w.n === 7 ? 'Every ' + DAYNAME[new Date(w.from).getDay()] + t : w.n % 7 ? 'Every ' + (w.n === 2 ? 'other' : w.n) + ' day' + (w.n === 2 ? '' : 's') + t : 'Every ' + (w.n === 14 ? 'other' : w.n / 7) + ' week' + (w.n === 14 ? '' : 's') + t;
  const d = w.days; if (d.length === 7) return 'Every day' + t; if (d.length === 5 && !d.includes(0) && !d.includes(6)) return 'Every weekday' + t; if (d.length === 2 && d.includes(0) && d.includes(6)) return 'Every weekend day' + t;
  return 'Every ' + d.map(x => DAYNAME[x]).join(', ').replace(/, ([^,]*)$/, ' and $1') + t;
}
Object.assign(globalThis, {gbxWhen, gbxNext, gbxWhenSay});
