// How orders are read before anybody looks at a page: node tests/say_test.cjs [part of a line] [-v] [-w]
//   say/hands.txt    orders for the hands           sentence | steps
//   say/grid.txt     sheets, tables, lists       sentence | clauses
//   say/forms.txt    how the answer is wanted      sentence | what is asked # the form
//   say/answers.txt  what a page answers           page | question | answer
//   say/filters.txt  "show only …"                sentence | things: values
//   say/trees.txt    folders and outlines          sentence | what to do
//   say/moments.txt  "do it when …"                 sentence | what # when
//   say/mails.txt    what to do with which mail     sentence | act by to
//   say/fields.txt   which words go into which field of a tool    tool | sentence | field=value ; …
//   say/counts.txt   how many of what               sentence | thing=number …
//   say/slots.txt    a free hour in a day           sentence | minutes from-to name
//   say/shell.txt    commands for a terminal        sentence | command
//   say/each.txt     for each of many               sentence | thing (how many): what to note; what to do
//   say/prompts.txt  what goes into a page's own question window     the question ~ what stood there | sentence | answer
//   say/words.txt    said again in the words of the website       words of the page | sentence | sentence
//   say/holds.txt    "... but do not send it"        sentence | what is left to do ({save}: nothing is saved either)
//   say/firsts.txt   "... but ask me before you send it"   sentence | what is left to do {the kinds of steps it asks before}
//   say/pairs.txt    a value and the name of its field   page | sentence | field = value ; ...
//   say/picks.txt    choices said in passing         page | sentence | field = choice ; ...
//   say/fills.txt    what a form is told             page | sentence | field = value ; ...
//   say/asks.txt     is this order the form that stands on the page?   page | sentence | yes or -
//   say/other.txt    everyday orders that are none of these: every reader above must leave them alone
// -w writes down what is read now (look at the difference before you keep it)
const fs = require('fs'), path = require('path'), C = path.join(__dirname, '../extension/core/'), D = path.join(__dirname, 'say/');
for (const f of ['world_words', 'world', 'reldays', 'wants', 'things', 'colors', 'money', 'deed', 'cutwords', 'bridge_words', 'bridge', 'letters', 'pull', 'moment', 'timegrid', 'shell', 'knack', 'alike', 'longplan', 'literal', 'grid', 'shape', 'tree', 'sift', 'readout', 'holdwords', 'plain', 'pairs']) { try { require(C + f + '.js'); } catch (e) { if (!/document|window/.test(e.message)) throw e; } }
const LANGS = {langs: ['en'], now: new Date('2026-03-06T10:00:00')}, plain = x => JSON.stringify(x).replace(/"/g, '');
const hm = m => m === null || m === undefined ? '-' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const PLATES = [['Caesar Salad', 'vegan gluten-free'], ['Garlic bread', 'vegan'], ['Spinach and goat cheese dip', 'dairy gluten-free'], ['Chicken wings', 'meat'], ['Tofu and Vegetable stone pot', 'vegan gluten-free'], ['Spicy Thai Peanut Chicken', 'meat peanuts'], ['Grilled Pork Tenderloin', 'meat gluten-free'], ['Cheese wheel', 'dairy'], ['Chocolate cake', 'dairy'], ['Ice cream sundae (large)', 'dairy peanuts'], ['Coffee', 'hot drink'], ['Blue mug', 'cup']].map(([title, w]) => ({title, words: title + ' ' + w}));
const MAILBOX = ['Inbox', 'Primary', 'Anna Lunch on Friday', 'Peter The report', 'Weekly Digest News of the week', 'Kelli See you', 'Report spam'];
const TOOLS = Object.fromEntries(fs.readFileSync(D + 'tools.txt', 'utf8').split('\n').filter(l => l.includes(' | ')).map(l => { const [name, about, ...f] = l.split(' | '); return [name, {about, fields: f.map((x, id) => { const [label, kind, opts] = x.trim().split(':'), typed = ['number', 'date'].includes(kind); return {label, kind: typed ? 'text' : kind || 'text', type: typed ? kind : '', place: '', id, options: opts ? opts.split('/') : undefined}; })}]; }));
const looks = {}, look = n => { if (!looks[n]) { const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'looks/', n + '.json'), 'utf8')), L = J.L || J; L.F = L.F || J.F; L.langs = L.langs || ['en']; L.lang = L.lang || 'en'; looks[n] = L; } return looks[n]; };
const cond = r => [r.cond.kind, r.cond.name, r.cond.op, r.cond.v, r.cond.unit, r.once && 'once', r.not && 'not', r.other && 'else ' + r.other, r.after && 'after ' + r.after].filter(x => x !== undefined && x !== '' && x !== false).join(' ');
const READ = {
  hands: s => { const r = gbxLiteral(s); return r ? r.map(({src, do: d, until, ...x}) => d + (Object.keys(x).length ? ' ' + plain(x) : '')).join('  ') : '-'; },
  grid: s => { const r = gbxGridOrder(s); return r ? r.map(({src, do: d, ...x}) => (d ? d + ' ' + plain(x) : 'then ' + x.text)).join('  ') : '-'; },
  forms: s => { const r = gbxShape(s); if (!r) return '-'; const {ask, ...x} = r; const keys = r.keys.length ? r.keys : r.parts || []; return ask + ' # ' + plain(Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== '' && v !== undefined && (v !== false || /^(?:comma|cur|pct)$/.test(k)) && !(Array.isArray(v) && !v.length)))) + (keys.length && !r.each ? ' # ' + gbxKeyAsks(ask, keys).map(k => k.ask).join(' / ') : ''); },
  answers: (page, s) => { const L = look(page), a = gbxAnswerFrom(gbxAsked(s, ['en']), L, {...LANGS})[0]; return a && a.value && a.sure >= 0.72 ? a.value : '-'; },
  filters: s => { const r = gbxSiftAsk(s); return r ? [r.things, r.by && 'by ' + r.by].filter(Boolean).join(' ') + ': ' + r.vals.map(plain).join(' ') : '-'; },
  trees: s => { const r = gbxTreeAsk(s); return r ? r.act + ' ' + r.name + (r.path && r.path.length ? ' in ' + r.path.join(' > ') : '') : '-'; },
  moments: s => { const r = gbxMoment(s); return r ? r.act + ' # ' + cond(r) : '-'; },
  mails: s => { const r = gbxLetters(s, {seen: MAILBOX}); return r ? [r.act, r.which, r.by, r.to && 'to ' + r.to, r.say && '\u201c' + r.say + '\u201d'].filter(Boolean).join(' ') : '-'; },
  fields: (tool, s) => { const T = TOOLS[tool], r = gbxPull(s, T.fields, {...LANGS, about: T.about}); return !r || r.left.length || r.rest.length > 1 ? '-' : r.set.map(x => x.f.label.split(' ')[0] + '=' + String(x.v).split(' \u2013 ')[0]).sort().join(' ; '); },
  counts: s => { const r = gbxCounts(s, PLATES); return !r ? '-' : (r.kind ? r.kind.n + ' of the ' + r.kind.word : r.set.map(x => PLATES[x.i].title.split(' ')[0] + (x.op === 'set' ? '=' : x.op === 'add' ? '+' : '-') + (x.all ? 'all' : x.n)).join(' ')) + (r.finish ? ' and order' : ''); },
  slots: s => { const r = gbxSlotAsk(s); return !r ? '-' : r.len + ' ' + (r.at !== null ? 'at ' + hm(r.at) : hm(r.from) + '-' + hm(r.to)) + ' ' + r.name; },
  shell: s => { const r = gbxShell(s); return !r ? '-' : r.map(x => x.cmd || x.do + ' ' + plain(x.file) + (x.all ? ' all' : '')).join(' ; '); },
  each: s => { const r = gbxEachDo(s); return !r ? '-' : r.thing + (r.max ? ' (' + r.max + ')' : '') + ': ' + [r.reads.join(', '), ...r.acts].filter(Boolean).join('; ') + (r.top ? ' # the ' + r.top.say : ''); },
  prompts: (q, s) => { const [ask, was = ''] = q.split(' ~ '), r = gbxPromptFor(s, ask, was); return r ? r.v : '-'; },
  holds: s => { const r = gbxHold(s); return r ? r.text + (r.hold.send === false ? ' {only save}' : r.hold.save ? ' {save}' : '') : '-'; },
  firsts: s => { const r = gbxAskFirst(s); return r ? r.text + ' {' + (r.spend ? 'more than ' + [r.spend, r.cur].filter(Boolean).join(' ') : r.cats.join(' ')) + '}' : '-'; },
  pairs: (page, s) => { const L = look(page), r = gbxPairs(s, L.F.fields.filter(f => !L.front || f.front), {...LANGS, page: [L.title, ...L.lines.slice(0, 1).map(l => l[0])]}); return r && r.set.length ? r.set.map(x => x.name + ' = ' + (x.iso || x.v)).join(' ; ') + (r.rest ? ' ; then ' + r.rest : '') : '-'; },
  picks: (page, s) => { const L = look(page), r = gbxPicksIn(s, L.F.fields.filter(f => !L.front || f.front), {...LANGS, page: []}); return r.length ? r.map(x => x.f.label + ' = ' + (x.v !== undefined ? x.v : gbxTopOf(x.f.options, x.words, x.top) || '(' + x.top.said + ')')).join(' ; ') : '-'; },
  fills: (page, s) => { const L = look(page), O = gbxOrders(s), r = gbxFill(O.length && O[0].more ? O[0].text + '. ' + O[0].more : s, L.F.fields.filter(f => !L.front || f.front), {...LANGS}); return r.length ? r.map(x => [L.F.fields.indexOf(x.f), x.f.label + ' = ' + (x.iso || [].concat(x.v).join('/'))]).sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' ; ') : '-'; },
  asks: (page, s) => { const L = look(page); return gbxFormFor(s, {title: L.title, heads: L.lines.map(l => l[0]).slice(0, 6), ends: L.F.buttons.filter(b => b.submit).map(b => b.text), fields: L.F.fields.length, rows: 0}) ? 'yes' : '-'; },
  words: (page, s) => gbxReword(s, page.split(', ').flatMap(x => x.toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter(Boolean)) || '-',
};
gbxTakeAlike(fs.readFileSync(path.join(__dirname, '../extension/data/alike.txt'), 'utf8'));
const args = process.argv.slice(2), show = args.includes('-v'), write = args.includes('-w'), only = args.filter(a => !/^-/.test(a)); let bad = 0, n = 0;
for (const [kind, read] of Object.entries(READ)) { const two = read.length > 1, out = []; for (const line of fs.readFileSync(D + kind + '.txt', 'utf8').replace(/\n$/, '').split('\n')) { const p = line.split(' | '); if (line.startsWith('#') || !line.trim()) { out.push(line); continue; } const [a, b, want] = two ? p : [p[0], undefined, p[1]], got = two ? read(a, b) : read(a); out.push((two ? [a, b, got] : [a, got]).join(' | ')); if (only.length && !only.some(o => line.includes(o))) continue; n++; if (got !== want) { bad++; console.log('NO  ' + kind + ': ' + (two ? b : a) + '\n      ' + got + '\n      wanted ' + want); } else if (show) console.log('ok  ' + kind + ': ' + (two ? b : a) + '\n      ' + got); } if (write) fs.writeFileSync(D + kind + '.txt', out.join('\n') + '\n'); }
for (const s of fs.readFileSync(D + 'other.txt', 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#'))) for (const k of ['hands', 'moments', 'mails', 'slots', 'shell', 'each', 'holds', 'firsts']) { if (only.length && !only.some(o => s.includes(o))) continue; n++; const got = READ[k](s); if (got !== '-') { bad++; console.log('NO  other: ' + s + '\n      taken by ' + k + ': ' + got); } }
// the player of the board of nine never loses against one who plays at random, and wins far more often than not
{ let won = 0, lost = 0, seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; for (let g = 0; g < 400; g++) { const m = Array(9).fill(''); for (let turn = g % 2; m.includes('') && !gbxBoardWon(m); turn++) { if (turn % 2) { const free = m.map((x, i) => x ? -1 : i).filter(i => i >= 0); m[free[Math.floor(rnd() * free.length)]] = 'o'; } else m[gbxBoardMove(m, 'x')] = 'x'; } const w = gbxBoardWon(m); if (w === 'x') won++; if (w === 'o') lost++; } n++; if (lost || won < 330) { bad++; console.log('NO  board: won ' + won + ', lost ' + lost + ' of 400'); } else if (show) console.log('ok  board: won ' + won + ' of 400, lost none'); }
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' passed'); process.exit(bad && !write ? 1 : 0);
