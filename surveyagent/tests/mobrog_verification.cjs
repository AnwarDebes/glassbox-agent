// Read-only replay of the text visible at 1% in the MOBROG-referred survey.
// No browser, session data, respondent, event handlers or network requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const body = {
  innerText: ['Fremdrift: 1%', 'Bekreft at du er et menneske', 'TRYKK OG HOLD',
    'Trykk og hold i 5 sekunder for å bekrefte at du er et menneske (og ikke en bot)'].join('\n'),
  querySelectorAll: () => []
};
const context = vm.createContext({
  document: {body, querySelectorAll: () => []},
  location: {pathname: '/'},
  gbxFeaturize: () => assert.fail('Verification must stop the run before scoring')
});
for (const file of ['page.js', 'step.js']) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'extension', 'core', file), 'utf8');
  vm.runInContext(source, context, {filename: file});
}
const frame = context.gbxFrameState();
assert.equal(frame.count, 0);
assert.equal(frame.stop.reason, 'verification');
for (const dry of [true, false]) {
  const result = context.gbxStep({}, {}, {dry});
  assert.equal(result.done, true);
  assert.equal(result.reason, 'verification');
  assert.equal(result.entry, undefined);
}
console.log('PASS: MOBROG survey text at 1% stopped frame inspection, preview and run before scoring.');
