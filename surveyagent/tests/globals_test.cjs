// All files of the worker share one scope: no name may be given twice, and what a page gets must not clash either.   node tests/globals_test.cjs
const fs = require('fs'), path = require('path'), vm = require('vm'), X = path.join(__dirname, '..', 'extension');
const files = [...fs.readFileSync(path.join(X, 'background.js'), 'utf8').matchAll(/'([\w/.-]+\.js)'/g)].map(m => m[1]), core = /const CORE = \[([^\]]+)\]/.exec(fs.readFileSync(path.join(X, 'engine.js'), 'utf8')), page = core ? [...core[1].matchAll(/'([\w/.-]+\.js)'/g)].map(m => m[1]) : [];
const names = f => { const s = fs.readFileSync(path.join(X, f), 'utf8'), out = new Set(); for (const m of s.matchAll(/globalThis\.(\w+)\s*=(?!=)/g)) out.add(m[1]); for (const m of s.matchAll(/^(?:async )?(?:function\*?|const|let|var|class)\s+(\w+)/gm)) out.add(m[1]); for (const m of s.matchAll(/^(?:const|let|var)\s+\{([^}]+)\}/gm)) for (const n of m[1].split(',')) out.add(n.split(':').pop().trim()); return [...out]; };
// set on purpose in more than one file: the state that is kept over a restart
const KNOWN = new Set(['gbxHears', 'GBX_BRAIN', '__gbxScanEls', 'gbxParseTask', 'gbxParseStep']);
// (the last two: core/door.js stands in front of core/intent.js)
let bad = 0;
for (const [what, list] of [['worker', files], ['page', page]]) { const at = new Map(); for (const f of list) { if (!fs.existsSync(path.join(X, f))) { console.log('missing file', f); bad++; continue; } try { new vm.Script(fs.readFileSync(path.join(X, f), 'utf8'), {filename: f}); } catch (e) { console.log('syntax', f, e.message); bad++; } for (const n of names(f)) { if (KNOWN.has(n)) continue; if (at.has(n) && at.get(n) !== f) { console.log(what + ': ' + n + ' in ' + at.get(n) + ' and ' + f); bad++; } else at.set(n, f); } } console.log(what, list.length, 'files', at.size, 'names'); }
console.log(bad ? 'FAIL ' + bad : 'PASS'); process.exit(bad ? 1 : 0);
