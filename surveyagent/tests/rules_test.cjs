// Instructions are split into the right rules. No browser:  node tests/rules_test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'extension', 'core', 'rules.js'), 'utf8'), ctx);
const parse = t => ctx.gbxParseRules(t);
const one = t => { const r = parse(t); assert.equal(r.length, 1, t + ' -> ' + JSON.stringify(r)); return r[0]; };
const is = (t, type, q, v) => { const r = one(t);
  assert.equal(r.type, type, t + ' -> ' + r.text);
  if (q) assert.ok(r.q.includes(q), t + ': q ' + JSON.stringify(r.q));
  if (v) assert.ok(r.v.includes(v), t + ': v ' + JSON.stringify(r.v));
  return r; };

is('For gender, choose Mann', 'answer', 'gender', 'mann');
is('For gender, choose Mann', 'answer', 'kj\u00f8nn', 'male');          // widened to Norwegian and to English
is('If the question asks about gender, choose "Kvinne"', 'answer', 'gender', 'kvinne');
is('When asked how old you are, answer 25', 'answer', 'alder', '25');
is('My age is 25.', 'answer', 'age', '25');
is('Type 0150 in the postcode field', 'answer', 'postnummer', '0150');
is('Answer "Vet ikke" for questions about income', 'answer', 'income', 'vet ikke');
is('If the question contains "Tell us what we should fix", write "Shorter pages, please."', 'answer', 'tell us what we should fix', 'shorter pages, please.');
assert.equal(one('My city is Oslo').say, 'Oslo');                        // typed as written, not lower-cased
is('Always choose Neutral', 'prefer', null, 'neutral');
is('Never click Avbryt', 'avoid', 'avbryt');
is("Don't choose \"Prefer not to say\"", 'avoid', 'prefer not to say');
is('Skip questions about income', 'skip', 'inntekt');
is('Leave the phone field empty', 'skip', 'telefon');
is('Click "Godta alle"', 'click', 'godta alle');
is('Press the Neste button', 'click', 'neste');
is('Stop if the page says "payment"', 'stop', 'payment');
is('Stop when the page mentions credit card', 'stop', 'credit card');
assert.equal(one('Go to example.com/survey').url, 'https://example.com/survey');
assert.equal(one('Open http://localhost:8000/s/1').url, 'http://localhost:8000/s/1');
assert.equal(one('Wait 2 seconds').ms, 2000);
assert.equal(one('scroll down').dir, 'down');
assert.equal(one('reload the page').type, 'reload');
assert.equal(one('go back').type, 'back');

// what is not understood is said so and switched off, never guessed
const u = one('Be nice to the survey');
assert.equal(u.type, 'unknown'); assert.equal(u.on, false);

// one text, several rules: lines, sentences and "then"
const many = parse('Go to example.com/s. Click "Godta alle", then wait 1 second\n- For gender choose Mann; my age is 25\n2) Never click Avbryt');
assert.equal(many.map(r => r.type).join(), ['nav', 'click', 'wait', 'answer', 'answer', 'avoid'].join());
assert.equal(many.map(r => r.id).join(), 'r1,r2,r3,r4,r5,r6');
assert.ok(many.every(r => r.text && r.src));
assert.equal(parse('').length, 0);
console.log('PASS: instructions are split into rules (' + (25 + many.length) + ' checks).');
