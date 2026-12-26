// Instructions are understood as the right steps, by the shipped intent model. No browser:  node tests/intent_test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({});
for (const f of ['tm.js', 'agent_model.js', 'ground.js', 'longplan.js', 'goals.js', 'intent.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'extension', 'core', f), 'utf8'), ctx, {filename: f});
const one = s => JSON.parse(JSON.stringify(ctx.gbxParseStep(s)));
let n = 0, bad = 0;
const is = (s, type, want = {}) => { const r = one(s); n++;
  try { assert.equal(r.type, type);
    for (const k in want) assert.deepEqual(k.includes('.') ? k.split('.').reduce((o, p) => o && o[p], r) : r[k], want[k], k); }
  catch (e) { bad++; console.log('FAIL', JSON.stringify(s), '->', r.type, JSON.stringify({...r, rule: undefined, src: undefined}).slice(0, 230)); } };

is('Open example.com', 'open', {url: 'https://example.com'});
{ const r = one('go to https://news.example.org/today in a new tab'); n++;  // either reading opens it in a new tab
  if (!((r.type === 'open' && r.newtab) || r.type === 'newtab') || r.url !== 'https://news.example.org/today') { bad++; console.log('FAIL new tab', r.type); } }
is('Open a new tab', 'newtab');
is('Search for tsetlin machine', 'search', {q: 'tsetlin machine'});
is('go back', 'back'); is('Reload the page', 'reload'); is('go forward', 'forward');
is('Close this tab', 'closetab'); is('Switch to the tab Nordlys Shop', 'switchtab', {which: 'Nordlys Shop'});
is('switch to the next tab', 'switchtab', {rel: 'next'}); is('Close all other tabs', 'closeothers'); is('Duplicate this tab', 'duptab');
is('List the open tabs', 'listtabs');
is('Click the Contact link', 'click', {'target.text': 'Contact', 'target.role': 'link'});
is('click "Sign in"', 'click', {'target.text': 'Sign in'});
is('Click the second Add to cart button', 'click', {'target.text': 'Add to cart', 'target.ord': 2, 'target.role': 'button'});
is('Press the Details link next to Red Lamp', 'click', {'target.text': 'Details', 'target.near': 'Red Lamp'});
is('Go to the Products page', 'click', {'target.text': 'Products'});
is('Log out', 'click', {'target.text': 'Log out'});
is('Hover over Account', 'hover', {'target.text': 'Account'});
is('Type "red lamp" into the search box and press Enter', 'type', {value: 'red lamp', 'target.text': 'search', enter: true});
is('Type ada@example.com into Your email', 'type', {value: 'ada@example.com', 'target.text': 'Your email'});
is('Type my password into Password', 'type', {ref: 'password', 'target.text': 'Password'});
is('Fill Name with Bob', 'type', {value: 'Bob', 'target.text': 'Name'});
is('set Country to Sweden', 'type', {value: 'Sweden', 'target.text': 'Country'});
is('Select Norway from Country', 'select', {value: 'Norway', 'target.text': 'Country'});
is('Choose Support', 'select', {value: 'Support'});
is('Tick "I agree to the terms"', 'check', {'target.text': 'I agree to the terms'});
is('Untick Remember me', 'uncheck', {'target.text': 'Remember me'});
is('Clear the Name field', 'clear', {'target.text': 'Name'});
is('Press Escape', 'press', {key: 'Escape'}); is('hit enter', 'press', {key: 'Enter'});
is('Scroll to the bottom', 'scroll', {dir: 'bottom'}); is('Scroll to "Contact support"', 'scroll', {a: 'scrollto'});
is('Wait 2 seconds', 'wait', {ms: 2000}); is('wait until the page says Travel Bag', 'waitfor', {phrase: 'Travel Bag'});
is('Read the page title', 'read', {what: 'title'}); is('Read the headings', 'read', {what: 'headings'}); is('Read the table', 'read', {what: 'table'});
is('Find "Wall Clock" on the page', 'find', {phrase: 'Wall Clock'}); is('Take a screenshot', 'screenshot');
is('Fill in the form', 'fill'); is('Answer the survey', 'fill'); is('Submit the form', 'submit'); is('Log in', 'login'); is('sign in', 'login');
is('Remember my email is ada@example.com', 'remember', {key: 'email', value: 'ada@example.com', secret: false});
is('My age is 25', 'remember', {key: 'age', value: '25'});
is('Remember my password for 127.0.0.1 is tsetlin-demo-1', 'remember', {key: 'password', site: '127.0.0.1', value: 'tsetlin-demo-1', secret: true});
is('Forget my password', 'forget', {key: 'password'}); is('Forget everything', 'forget', {all: true});
is('Bookmark this page', 'bookmark'); is('Zoom in', 'zoomin');
is('Never click Reset', 'never'); is('Stop if the page says Sold out', 'stopif'); is('Skip questions about income', 'skip');
is('For gender, choose Kvinne', 'answer'); is('Always choose Neutral', 'prefer');
is('find me mester beast channel', 'sitesearch', {site: 'www.youtube.com', q: 'mester beast channel'});
is('search youtube for mister beast', 'sitesearch', {q: 'mister beast'}); is('Search for lofi music on yotube', 'sitesearch', {q: 'lofi music'});
is('open youtube', 'open', {url: 'https://www.youtube.com/'}); is('Find me cheap flights', 'search', {q: 'cheap flights'});
is('click inside youtube', 'click', {'target.text': 'youtube'});
is('compare the price of airpods pro on elkjop, power and prisjakt', 'long', {goal: 'compare', q: 'airpods pro', hosts: ['site:elkjop', 'site:power', 'site:prisjakt']}); is('compare the price of a desk fan on ebay and amazon', 'long', {goal: 'compare', q: 'desk fan', hosts: ['www.ebay.com', 'www.amazon.com']});
is('find the cheapest sofa on finn', 'long', {goal: 'cheapest', q: 'sofa', hosts: ['site:finn']}); is('find the cheapest desk fan', 'long', {goal: 'cheapest', q: 'desk fan', hosts: []}); is('research tsetlin machines from 4 sources', 'long', {goal: 'research', max: 4});
is('go through the first 200 products', 'long', {goal: 'each', max: 200}); is('collect all titles from every page', 'long', {goal: 'collect'}); is('Repeat 1000 times', 'repeat', {times: 1000});
is('Be nice to the survey', 'unknown'); is('hello', 'unknown');
// a secret never stays in the text that is kept
assert.ok(!one('Remember my password for 127.0.0.1 is tsetlin-demo-1').src.includes('tsetlin-demo-1'));
// one text, several steps
const many = JSON.parse(JSON.stringify(ctx.gbxParseTask('Open example.com, then click "More information" and read the page title.\n- Type hello into Search and press Enter; wait 1 second')));
assert.equal(many.map(s => s.type).join(), 'open,click,read,type,wait', JSON.stringify(many.map(s => s.type)));
assert.ok(many.every(s => s.text && s.id));
const loop = JSON.parse(JSON.stringify(ctx.gbxParseTask('for each product on all pages, open it and read the price')));
assert.equal(loop.length, 1); assert.equal(loop[0].read, 'price');
console.log(bad ? `${bad} of ${n} FAILED` : `PASS: ${n} instructions understood, plus splitting and secret scrubbing.`);
process.exit(bad ? 1 : 0);
