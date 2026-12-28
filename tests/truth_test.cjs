// Conditions, yes/no questions and lists with a restriction: how they are read, and what a page says to them.
//   node tests/truth_test.cjs [part of a line] [-v] [-w]
//   say/ifs.txt      "if A, B, otherwise C"             sentence | condition -> act | else | claim
//   say/claims.txt   what a question asks for           question | claim
//   say/every.txt    "every … that …", "all but …"      sentence | kind; adjectives; conditions; claims; exceptions
//   say/judge.txt    what a page says to a question     look | question | yes / no / ?
// -w writes down what is read now (look at the difference before you keep it; judge.txt is never written)
const fs = require('fs'), path = require('path'), C = path.join(__dirname, '../extension/core/'), D = path.join(__dirname, 'say/'), LOOKS = path.join(__dirname, 'looks/');
for (const f of ['world_words', 'world', 'reldays', 'wants', 'things', 'colors', 'money', 'deed', 'plain', 'tally', 'truth']) require('vm').runInThisContext(fs.readFileSync(C + f + '.js', 'utf8'), {filename: f + '.js'});
const NOW = new Date('2026-03-06T10:00:00'), bare = c => { if (!c) return '-'; const {ask, said, ...z} = c; for (const k in z) if (z[k] === '' || z[k] === undefined || (z[k] === 0 && k !== 'v')) delete z[k]; return JSON.stringify(z).replace(/"/g, '').replace(/^\{|\}$/g, '') + (ask ? ' ? ' + ask : ''); };
const looks = {}, look = n => { if (!looks[n]) { const J = JSON.parse(fs.readFileSync(LOOKS + n + '.json', 'utf8')), L = J.L; L.F = L.F || J.F; L.langs = L.langs || ['en']; L.lang = L.lang || 'en'; looks[n] = L; } return looks[n]; };
const READ = {
  ifs: s => { const f = gbxIf(s); return f ? (f.before ? 'first ' + f.before + ' ; ' : '') + (f.not ? 'not ' : '') + f.cond + ' -> ' + f.act + (f.other ? ' ; else ' + f.other : '') + (f.after ? ' ; then ' + f.after : '') + ' # ' + bare(gbxClaim(f.cond)) : '-'; },
  claims: s => gbxIf(s) ? 'a condition' : bare(gbxClaim(s)),
  every: s => { const E = gbxEvery(gbxMeant(s).text); return E ? [E.kind, E.adj.join(', '), E.conds.map(c => (c.neg ? 'not ' : '') + c.rel + ' ' + c.v).join(', '), E.claims.map(c => c.said).join(', '), [...E.except, ...E.exceptC.map(c => 'those that ' + c.said)].map(x => 'but ' + x).join(', ')].filter(Boolean).join('; ') : '-'; },
};
const args = process.argv.slice(2), show = args.includes('-v'), write = args.includes('-w'), only = args.filter(a => !/^-/.test(a)); let bad = 0, n = 0;
for (const [kind, read] of Object.entries(READ)) {
  const out = [];
  for (const line of fs.readFileSync(D + kind + '.txt', 'utf8').replace(/\n$/, '').split('\n')) {
    const [s, want = ''] = line.split(' | '); if (line.startsWith('#') || !line.trim() || (only.length && !only.some(o => line.includes(o)))) { out.push(line); continue; }
    const got = read(s).replace(/ \| /g, ' / '); n++; out.push(s + ' | ' + got); if (got !== want) { bad++; console.log('NO  ' + s + '\n      wanted ' + want + '\n      read   ' + got); } else if (show) console.log('ok  ' + s + ' | ' + got);
  }
  if (write) fs.writeFileSync(D + kind + '.txt', out.join('\n') + '\n');
}
for (const line of fs.readFileSync(D + 'judge.txt', 'utf8').split('\n')) {
  const [name, q, want] = line.split(' | '); if (line.startsWith('#') || !want || (only.length && !only.some(o => line.includes(o)))) continue; n++;
  const c = gbxClaim(q), r = c ? gbxJudge(c, look(name), {langs: ['en'], lang: 'en', now: NOW}) : {is: null}, got = r.is === true ? 'yes' : r.is === false ? 'no' : '?'; if (got !== want.trim()) { bad++; console.log('NO  ' + line + '\n      the page says ' + got + ' ' + JSON.stringify(r.says || '')); } else if (show) console.log('ok  ' + line + '  <' + String(r.says || '').slice(0, 60) + '>');
}
// "if you have not already": as far as it is needed, and the phrase is no condition
for (const [s, want] of [['Follow Figma if you are not already following it', 'Follow Figma'], ['Turn on dark mode if it is not on already', 'Turn on dark mode'], ['Add the lamp to the cart if it is not there yet', 'Add the lamp to the cart'], ['Buy the lamp if it costs less than $20', 'Buy the lamp if it costs less than $20']]) { if (only.length && !only.some(o => s.includes(o))) continue; n++; const got = gbxAsNeeded(s).trim(); if (got !== want) { bad++; console.log('NO  ' + s + '\n      wanted ' + want + '\n      read   ' + got); } }
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' passed'); process.exit(bad && !write ? 1 : 0);
