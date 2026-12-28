// Orders and pages in 29 languages are read in English: node tests/bridge_test.cjs [language ...]
// tests/world/words.txt holds the labels of a small app and eight orders in each language; tests/run_world.py lets the agent carry them out in a browser.
const fs = require('fs'), path = require('path'), ext = path.join(__dirname, '../extension'), core = f => require(path.join(ext, 'core', f + '.js'));
for (const f of ['world_words', 'world', 'reldays', 'bridge_words', 'cutwords', 'tongue', 'bridge']) core(f);
const only = process.argv.slice(2), lines = fs.readFileSync(path.join(__dirname, 'world/words.txt'), 'utf8').split(/\r?\n/), labels = {}, orders = {};
for (const l of lines) { const m = /^([a-z]{2}) ([=>]) (.*)$/.exec(l); if (m) (m[2] === '=' ? labels : orders)[m[1]] = m[3].split(' | '); }
let good = 0; const bad = [], ok = (name, x, detail) => { if (x) good++; else bad.push(name + (detail ? ': ' + detail : '')); };

// what the English of an order has to say, whatever its exact words are
const MUST = [
  ['notifications by mail off', s => /turn off|switch off|disable|deactivate/i.test(s) && /e-?mail/i.test(s) && /notification/i.test(s)],
  ['a new display name', s => /display name/i.test(s) && /change|set|rename/i.test(s) && /'Ada Lund'/.test(s)],
  ['a person deleted', s => /^(?:delete|remove)/i.test(s) && /Maria Silva/.test(s)],
  ['a person added', s => /add|create/i.test(s) && /contact/i.test(s) && /Jon Berg/.test(s) && /5551234/.test(s)],
  ['a mug into the cart', s => /^(?:add|put)/i.test(s) && /blue/i.test(s) && /mug/i.test(s) && /(?:to|in|into) (?:the )?cart$/i.test(s)],
  ['an event with day and time', s => /^create/i.test(s) && /event|appointment|meeting/i.test(s) && /on 14 March/i.test(s) && /at 15:30/.test(s) && /'[^']+'/.test(s)],
  ['dark mode on', s => /dark (?:mode|theme)/i.test(s) && /turn on|switch|enable|activate/i.test(s)],
  ['a person among the favourites', s => /Peter\w* Novak/.test(s) && /favou?rites|^star|^bookmark/i.test(s)]];
for (const l of Object.keys(orders)) { if (l === 'en' || (only.length && !only.includes(l))) continue; const book = path.join(ext, 'data/words', l + '.txt'); if (!gbxHasBook(l) && fs.existsSync(book)) gbxTakeBook(l, fs.readFileSync(book, 'utf8'));
  orders[l].forEach((s, i) => { const b = gbxBridge(s, gbxBridgeLangs.includes(l) ? {langs: [l]} : {lang: l}); ok(l + ' ' + MUST[i][0], b && MUST[i][1](b.text), s + '  =>  ' + (b ? b.text : 'not read')); });
  // what is typed and compared stays in the words of the person
  const b = gbxBridge(orders[l][4], gbxBridgeLangs.includes(l) ? {langs: [l]} : {lang: l}), own = b && b.back(/mug blue/i.test(b.text) ? 'mug blue' : 'blue mug'); ok(l + ' gives the words back', own && own.split(/\s+/).every(w => orders[l][4].toLowerCase().includes(w.toLowerCase())), own);
  // the buttons an app cannot do without
  const at = x => labels.en.indexOf(x), en = x => gbxToEnglish(labels[l][at(x)], l); for (const [x, rx] of [['Settings', /^(?:settings|preferences|options)$/i], ['Save', /^save$/i], ['Cancel', /^cancel$/i], ['Delete', /^(?:delete|remove)$/i], ['Edit', /^(?:edit|change)$/i], ['Add to cart', /^(?:add to (?:the )?cart|add .*cart)$/i], ['Search', /^(?:search|find)$/i], ['Dark mode', /dark/i], ['Add to favourites', /favou?rites/i]]) if (at(x) >= 0) ok(l + ' button ' + x, rx.test(en(x)), labels[l][at(x)] + '  =>  ' + en(x)); }

// questions (tests/world/ask.txt): every one becomes one plain English question
const bare = s => String(s).toLowerCase().replace(/[\u201c\u201d"']/g, '').replace(/\b(?:the|a|an) /g, '').replace(/[?.!]+$/, '').replace(/\s+/g, ' ').trim();
for (const x of fs.readFileSync(path.join(__dirname, 'world', 'ask.txt'), 'utf8').split('\n')) { if (!x.trim() || x[0] === '#') continue; const [l, q, want] = x.split(' | ').map(y => y.trim()); if (only.length && !only.includes(l)) continue; const book = path.join(ext, 'data/words', l + '.txt'); if (!gbxHasBook(l) && fs.existsSync(book)) gbxTakeBook(l, fs.readFileSync(book, 'utf8'));
  const b = gbxBridge(q, {lang: l}), got = b ? b.text : 'not read'; ok(l + ' question', b && b.asks && (want.includes('\u2026') ? new RegExp('^' + bare(want).split('\u2026').map(y => y.trim()).join(' ?\\S.*? ?') + '$').test(bare(got)) : bare(got) === bare(want)), q + '  =>  ' + got + '  instead of  ' + want);
  if (gbxBridgeLangs.includes(l)) ok(l + ' question, language', gbxOrderLang(q, ['en']) === l || (/^(?:no|da)$/.test(l) && /^(?:no|da)$/.test(gbxOrderLang(q, ['en']))), q + ' read as ' + gbxOrderLang(q, ['en'])); }

// conditions, yes/no questions and lists with a restriction (tests/world/logic.txt)
for (const x of fs.readFileSync(path.join(__dirname, 'world', 'logic.txt'), 'utf8').split('\n')) { if (!x.trim() || x[0] === '#') continue; const [l, q, want] = x.split(' | ').map(y => y.trim()); if (only.length && !only.includes(l)) continue;
  const b = gbxBridge(q, {lang: l}), got = b ? b.text : 'not read'; ok(l + ' condition or list', bare(got) === bare(want), q + '  =>  ' + got + '  instead of  ' + want); }

// English is left alone, and so is a name
ok('English stays', !gbxBridge('Delete the contact Maria Silva', {langs: ['en', 'de']}));
if (!only.length) { ok('Danish or Norwegian by the page', gbxOrderLang('F\u00f8j Peter Novak til favoritter', ['en', 'da']) === 'da'); ok('names of people are not translated', /Maria Silva/.test(gbxToEnglish('Maria Silva', 'de')) && /Anna Keller/.test(gbxToEnglish('Anna Keller', 'fi'))); }
console.log(bad.length ? bad.map(x => 'FAIL ' + x).join('\n') + '\n' + bad.length + ' of ' + (good + bad.length) + ' failed' : 'all ' + good + ' passed'); process.exitCode = bad.length ? 1 : 0;
