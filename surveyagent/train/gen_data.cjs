// Training data for the two agent models, generated, not collected:   node train/gen_data.cjs
//   intent  sentences built from phrase templates, labelled with the kind of step they ask for;
//           the test sentences come from templates and words the training set never uses
//   ground  made-up pages (lists of controls) with an instruction each, labelled by the teacher in core/ground.js
// The features come from the extension's own code (core/intent.js, core/ground.js), so training and the
// browser cannot drift apart. Writes data/agent_intent.json and data/agent_ground.json for train_agent.py.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const HERE = path.join(__dirname, '..');
const ctx = vm.createContext({});
for (const f of ['ground.js', 'intent.js']) vm.runInContext(fs.readFileSync(path.join(HERE, 'extension', 'core', f), 'utf8'), ctx, {filename: f});
const rng = seed => { let a = seed >>> 0; const r = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)); r.pick = a => a[Math.floor(r() * a.length)]; r.p = x => r() < x;
  r.some = (a, n) => { const c = [...a]; for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c.slice(0, n); };
  return r; };

// ------------------------------------------------------------------ intent
const W = {
  T: ['Login', 'Log in', 'Sign in', 'Sign up', 'Submit', 'Cancel', 'Save', 'Delete', 'Edit', 'Next', 'Back', 'Search', 'Add to cart', 'Buy now',
    'Checkout', 'Continue', 'Accept all', 'Close', 'Download', 'Send', 'Subscribe', 'Read more', 'Contact us', 'Settings', 'Profile', 'Help',
    'Apply', 'Reset', 'Share', 'Menu', 'Home', 'Products', 'Pricing', 'About', 'Blog', 'Cart', 'Orders', 'Account', 'Open', 'Find', 'Clear',
    'Select all', 'Refresh', 'Newsletter', 'Remember me', 'Username', 'Email', 'Password', 'Message', 'Country', 'First name', 'Phone', 'Comments'],
  Tte: ['Register', 'Confirm', 'Remove', 'Update', 'Previous', 'Filter', 'Add to basket', 'Pay now', 'Proceed', 'Reject all', 'Dismiss', 'Export',
    'Upload', 'Follow', 'Learn more', 'Support', 'Preferences', 'Dashboard', 'Reports', 'Messages', 'Careers', 'Wishlist', 'Invoices', 'Last name',
    'Address', 'Company', 'Subject', 'Terms', 'Express shipping', 'Coupon code', 'Language', 'Quantity'],
  V: ['hello', 'Alice', 'Oslo', 'blue mug', 'red lamp', '42', 'Norway', 'test', 'Ada Lovelace', 'good morning', 'Large', 'Standard', 'yes', 'no',
    'ada@example.com', '0150', 'Express', 'Monday', 'two tickets', 'Mann', 'Kvinne', 'Vet ikke', 'neutral', '25', 'Sales', 'English'],
  Vte: ['Bob', 'Bergen', 'green chair', '7', 'Sweden', 'hi there', 'Medium', 'Premium', 'bob@example.org', '9000', 'Friday', 'Grace Hopper', 'Support', 'maybe'],
  U: ['example.com', 'https://news.example.org/today', 'wikipedia.org', 'localhost:8000/shop', 'https://github.com/login', 'vg.no', 'http://127.0.0.1:5000/form.html', 'docs.python.org/3'],
  Ute: ['example.net/pricing', 'https://shop.example.io/cart', 'nrk.no', 'http://localhost:3000', 'www.example.co.uk/help'],
  Q: ['weather in Oslo', 'cheap flights', 'tsetlin machine', 'best pizza near me', 'python tutorial', 'train times', 'used bikes', 'news today'],
  Qte: ['hotel prices', 'how to tie a tie', 'football results', 'electric cars', 'banana bread recipe'],
  K: ['email', 'password', 'phone number', 'name', 'address', 'username', 'age', 'city', 'gender', 'postcode', 'income', 'country'],
  Kte: ['first name', 'birthday', 'company', 'last name', 'pin', 'job title'],
  S: ['github.com', 'example.com', 'shop.example.org', 'mail.example.net'], Ste: ['bank.example.no', 'forum.example.io'],
  X: ['Thank you', 'Order confirmed', 'payment', 'Welcome back', 'Results', 'Item 12', 'Sold out', 'Error', 'Loading finished'],
  Xte: ['Success', 'Your cart is empty', 'credit card', 'Page 2', 'Done'],
  KEY: ['enter', 'escape', 'tab', 'space', 'backspace', 'page down', 'page up', 'arrow down', 'esc', 'return', 'arrow up', 'delete'],
  ORD: ['first', 'second', 'third', 'last'], REL: ['next', 'previous', 'first', 'last'],
};
const INTENTS = {
  open: [['(go to|open|navigate to|visit|load|open up|take me to) {U}', '(go|navigate) to the (page|site|website|address) {U}', 'open {U} in a new tab', 'g\u00e5 til {U}', '\u00e5pne {U}', 'open the (page|site) {U}'],
         ['browse to {U}', 'head over to {U}', 'bring up {U}', 'open {U} in another tab', 'load the site {U}', 'visit the website {U}']],
  newtab: [['open a new tab', 'new tab', 'open a new tab (with|at|for) {U}', 'create a new tab', 'start a new tab', '\u00e5pne en ny fane', 'open a blank tab', 'open a new empty tab'],
           ['make a new tab', 'open another tab', 'add a new tab with {U}', 'start a blank tab']],
  newwindow: [['open a new window', 'new window', 'open a new window (with|at) {U}', 'open a new browser window', 'create a new window'], ['start a new window', 'make a new window with {U}', 'open another window']],
  search: [['search for {Q}', 'search the web for {Q}', 'google {Q}', 'look up {Q}', 'search google for {Q}', 'do a web search for {Q}', 'find information about {Q}', 's\u00f8k etter {Q}', 'search for {QQ}', 'search the internet for {Q}'],
           ['search online for {Q}', 'run a search for {Q}', 'look up {Q} on google', 'find info on {Q}', 'google {QQ}']],
  back: [['go back', 'back', 'go back (one page|to the previous page)', 'navigate back', 'return to the previous page', 'g\u00e5 tilbake'], ['go to the previous page', 'go back a page', 'head back']],
  forward: [['go forward', 'forward', 'go forward one page', 'navigate forward', 'g\u00e5 fremover'], ['move forward one page', 'go forward again', 'go forward a page']],
  reload: [['reload', 'reload the page', 'refresh', 'refresh the page', 'reload this tab', 'reload the tab'], ['refresh this page', 'reload the current page', 'refresh the tab']],
  closetab: [['close (this|the|the current) tab', 'close tab', 'close the tab (with|titled|about) {T}', 'close the {T} tab', 'lukk fanen', 'close this page', 'close the (last|first|next|previous) tab'],
             ['close the tab called {T}', 'close the tab showing {T}', 'close the current page', 'close that tab', 'close tab {N}']],
  switchtab: [['switch to the tab (with|titled|about|called) {T}', 'switch to the {T} tab', 'go to the tab (with|titled) {T}', '(switch to|go to|focus) the {REL} tab', 'switch to tab {N}', 'focus the tab {T}', 'bytt til fanen {T}', 'switch back to the {T} tab', 'switch to the tab {QT}'],
              ['jump to the tab named {T}', 'change to the {T} tab', 'move to the {REL} tab', 'go to tab {N}', 'switch over to the tab about {T}']],
  closeothers: [['close [all ][the ]other tabs', 'close every other tab', 'close all tabs except this one', 'close all the other tabs'], ['close all the tabs but this one', 'close everything except this tab', 'close the remaining tabs except this one']],
  duptab: [['duplicate (this|the) tab', 'duplicate tab', 'clone this tab', 'open a copy of this tab'], ['make a copy of this tab', 'duplicate the current tab']],
  pintab: [['pin (this|the) tab', 'pin tab'], ['pin the current tab']], unpintab: [['unpin (this|the) tab', 'unpin tab'], ['unpin the current tab']],
  mutetab: [['mute (this|the) tab', 'mute tab', 'silence this tab'], ['mute the current tab']], unmutetab: [['unmute (this|the) tab', 'unmute tab'], ['unmute the current tab']],
  listtabs: [['list (the|my|all) [open ]tabs', 'what tabs are open', 'show [me ](the|my|all) [open ]tabs', 'which tabs (are|do i have) open', 'list all tabs and windows'], ['tell me which tabs are open', 'show every open tab', 'what tabs do i have open']],
  click: [['(click|press|tap|hit) [on ][the ]{T}', '(click|press|tap) [on ][the ]{T} (button|link|tab)', 'click [the ]{ORD} {T} (button|link)', '(click|press) {T} next to {T2}', 'follow the {T} link',
           'open the {T} (menu|link|tab|page|section|dropdown)', 'klikk p\u00e5 {T}', 'trykk p\u00e5 {T}', 'click the {ORD} (link|button)', '(click|press|tap) [on ]{QT}', 'click [on ]the {QT} (button|link)', 'log out', 'sign out', 'logout', 'log me out', 'sign me out', '(log|sign) out', 'logg ut', 'go to the {T} (page|section)', 'click the button {QT}'],
          ['push the {T} button', 'tap on the {T} link', 'hit the {T} link', 'click on the {T} button next to {T2}', 'activate {T}', 'press the {ORD} {T} button', 'click the link called {T}', 'open the {T} screen']],
  hover: [['hover over [the ]{T}', 'hover [on ]{T}', 'move the mouse over {T}', 'mouse over {T}', 'point at {T}', 'hover over the {T} (menu|button|link)'], ['move the pointer to {T}', 'hold the mouse over {T}', 'hover over {QT}']],
  clear: [['clear [the ]{T} (field|box)', 'clear {T}', 'empty the {T} field', 'erase the {T} field', 'delete the text in {T}', 't\u00f8m {T}'], ['wipe the {T} box', 'remove the text from {T}', 'clear the {QT} field']],
  check: [['(check|tick) [the ]{T} [(checkbox|box)]', '(enable|turn on) [the ]{T}', 'mark {T}', 'kryss av for {T}', '(check|tick) {QT}'], ['switch on {T}', 'tick the {T} checkbox', 'enable the {QT} switch']],
  uncheck: [['(uncheck|untick) [the ]{T} [(checkbox|box)]', '(disable|turn off) [the ]{T}', 'unmark {T}', 'deselect {T}', '(uncheck|untick) {QT}'], ['switch off {T}', 'untick the {T} checkbox', 'disable the {QT} switch']],
  type: [['(type|write|enter|input) {V} (into|in|in the|into the) {T} [(field|box)]', '(type|write|enter) {V}', 'fill [in ][the ]{T} [field ]with {V}', 'set [the ]{T} [field ]to {V}', 'put {V} (in|into) {T}', 'in {T}, type {V}',
          'type {V} (into|in) {T} and press enter', 'type my {K} into {T}', 'enter my {K} in the {T} field', 'skriv {V} i {T}', 'fyll inn {T} med {V}', 'type {QV} into {QT}', 'enter {QV} in the {T} field', 'type {V} and press enter', 'write {QV} in {T}'],
         ['write {V} in the {T} box', 'input {V} into {T}', 'enter {V} and hit enter', 'fill out {T} with {V}', 'paste {V} into {T}', 'type my {K}', 'put {QV} into the {QT} box', 'change {T} to {V}']],
  select: [['(select|choose|pick) {V} (from|in) [the ]{T} [(dropdown|list|menu)]', '(select|choose|pick) {V}', '(select|choose) the option {V}', 'velg {V} i {T}', 'velg {V}', '(select|choose) {QV} (from|in) {QT}', 'pick {QV}'],
           ['pick {V} from the {T} drop-down', 'select {V} under {T}', 'choose option {V}', 'pick the option {QV}']],
  press: [['press [the ]{KEY} [key]', 'hit {KEY}', 'press {KEY}', 'trykk {KEY}', 'hit the {KEY} key'], ['tap {KEY}', 'push the {KEY} key', 'press the {KEY} button on the keyboard']],
  scroll: [['scroll (down|up)', 'scroll to the (top|bottom)', 'scroll (down|up) {N} times', 'scroll to [the ]{T}', 'scroll until you see {T}', 'scroll [down ]to the (bottom|end) of the page', 'scroll {T} into view', 'scroll', 'scroll down to {QT}', 'scroll the page down'],
           ['scroll back to the top', 'scroll down a bit', 'scroll all the way down', 'scroll up to {T}', 'scroll down {N} pages']],
  wait: [['wait {N} (seconds|second|s|ms|minutes)', 'wait for {N} seconds', 'pause [for ]{N} seconds', 'sleep {N} seconds', 'vent {N} sekunder', 'wait a (second|moment)', 'wait {N}'], ['hold on {N} seconds', 'wait {N} sec', 'pause {N} s', 'wait for {N} minutes']],
  waitfor: [['wait (for|until) {X} (appears|is visible|shows up)', 'wait until the page (says|shows|contains) {X}', 'wait for the text {X}', 'wait for {X} to (appear|load)', 'wait for {QX}', 'wait until {QX} appears'],
            ['wait till {X} shows up', 'wait until you see {X}', 'wait for the message {QX}', 'wait until the page displays {X}']],
  read: [['(read|extract|get|copy|grab) the [page ](title|url|address|links|headings|text|table)', 'read the [whole ]page', '(read|extract|get) [the ]{T}', 'what is the (title|url)', 'read the selected text', 'get all [the ]links (on|from) (the|this) page',
          'extract the text of {T}', 'read the value of {T}', 'les siden', 'tell me the {T}', 'read {QT}', 'copy the text of {QT}'],
         ['grab all headings', 'copy the page text', "what's the page title", 'give me the links on this page', 'fetch the {T}', 'scrape the table', 'extract everything on the page', 'get the value of {QT}']],
  find: [['find {X} on (the|this) page', '(locate|highlight) {X}', 'look for {X} on the page', 'search (the|this) page for {X}', 'find the text {X}', 'find {QX} on the page', 'highlight {QX}'], ['find the word {X}', 'highlight {X} on this page', 'locate {X} in the page', 'look for {QX}']],
  screenshot: [['take a screenshot', 'screenshot', '(capture|grab|snap) (a|the) screenshot', 'screenshot (the|this) page', 'take a (picture|snapshot) of (the|this) page', 'ta et skjermbilde'], ['make a screenshot of this tab', 'save a screenshot', 'take a screenshot of the page']],
  fill: [['fill (in|out) (the|this) form', 'answer (the|this) survey', 'fill (in|out) (the|this) (survey|questionnaire)', 'complete (the|this) (form|survey|questionnaire)', 'answer (the|all) questions [on this page]', 'answer this page', 'fyll ut skjemaet', 'svar p\u00e5 unders\u00f8kelsen'],
         ['fill the form', 'answer the questionnaire', 'complete all the questions', 'do the survey', 'fill in everything on this form']],
  submit: [['submit (the|this) form', 'submit', 'send the form', 'submit (the|my) answers', 'submit it', 'send inn skjemaet'], ['submit the page', 'send in the form', 'submit my answers now']],
  login: [['log in', 'login', 'sign in', 'log me in', 'sign me in', 'log in (to|on) (this site|this page|{S})', 'sign in with my (account|saved login|password)', 'log in with my saved (login|credentials)', 'logg inn'],
          ['log into this site', 'sign in to {S}', 'log in using my saved password', 'sign me in here']],
  remember: [['remember [that ]my {K} is {V}', 'my {K} is {V}', 'remember my {K} for {S} is {V}', '(save|store|note) [that ]my {K} is {V}', 'my {K} (for|on) {S} is {V}', 'remember that my {K} is {V} (for|on) {S}', 'husk at min {K} er {V}', 'my {K} is {QV}'],
             ['keep in mind that my {K} is {V}', 'note my {K} is {V}', 'my {K} at {S} is {V}', 'remember: my {K} is {V}']],
  forget: [['forget my {K}', 'forget (the|my) {K} (for|on) {S}', 'forget everything[ about me]', '(delete|remove|erase) my {K} from memory', 'forget all you know about me', 'glem {K}'], ['erase my {K}', 'drop my {K} for {S}', 'forget all my details', 'remove my {K}']],
  bookmark: [['bookmark (this|the) page', 'bookmark this', 'add (this page|this) to [my ]bookmarks', 'save [this page ]as a bookmark', 'bookmark (this|the) (site|tab)'], ['add a bookmark for this page', 'bookmark the current page']],
  zoomin: [['zoom in', 'zoom in (a bit|more|once)', 'make (the page|the text|it) (bigger|larger)', 'increase the zoom'], ['zoom in on the page', 'make everything bigger']],
  zoomout: [['zoom out', 'zoom out (a bit|more|once)', 'make (the page|the text|it) smaller', 'decrease the zoom'], ['zoom out of the page', 'make everything smaller']],
  zoomreset: [['reset [the ]zoom', 'zoom [back ]to {N} percent', 'normal zoom', 'restore the default zoom'], ['set the zoom back to normal', 'reset the page zoom']],
  download: [['download {U}', 'download the {T} (file|link)', 'download {T}', 'save the {T} file', 'last ned {T}', 'download {QT}'], ['download the file {T}', 'download the file at {U}', 'download the {QT} document']],
  stopif: [['stop (if|when) [the page ](says|shows|contains|mentions) {X}', 'stop (if|when) you see {X}', 'abort if the page says {X}', 'halt when the page mentions {X}', 'stop if the page says {QX}'], ['stop as soon as the page shows {X}', 'stop once you see {X}', 'quit if the page contains {QX}']],
  never: [['never (click|press|use|choose|select) [on ][the ]{T}', "(do not|don't) (click|press|use|touch) [the ]{T}", 'avoid [clicking ][the ]{T}', 'never tick {T}', 'never click {QT}'], ['do not ever click {T}', 'dont press {T}', 'avoid using the {T} button', 'never touch {QT}']],
  skip: [['skip [the ]questions about {K}', 'skip [the ]{K} (question|field)', 'leave [the ]{K} [field ](empty|blank|unanswered)', 'ignore [the ]questions about {K}', 'skip {K}'], ['leave {K} blank', 'ignore the {K} question', 'skip any questions about {K}']],
  answer: [['(for|on) {K}[,] (answer|choose|select|pick) {V}', '(if|when) the question (asks about|is about|contains|mentions) {K}[,] (answer|choose|say|type) {V}', 'when asked (about|for) {K}[,] (answer|say|type) {V}',
            'answer {V} (for|when asked about) {K}', 'always answer {V} for {K}', 'for questions about {K} (answer|choose) {V}', 'if the question contains {QX}, write {QV}'],
           ['for the {K} question, pick {V}', 'whenever the question mentions {K}, answer {V}', 'if asked about {K} say {V}', 'answer {V} to questions about {K}']],
  prefer: [['always (choose|select|pick|answer) {V}', 'prefer {V}', 'always choose the option {V}', 'whenever possible choose {V}', 'always pick {QV}'], ['always pick the answer {V}', 'prefer to answer {V}', 'always select {QV}']],
  unknown: [['hello', 'thanks', 'be nice to the survey', 'what is the weather like', 'you are great', 'how are you', 'do something', 'make it work', 'asdf', 'the {T}', '{T}', 'i like {Q}', 'why', 'is this working', 'do it faster', 'be careful',
             'good job', 'hmm', '{Q}', 'ok', 'yes please', 'i am not sure', '{V}', 'that was wrong', 'try harder', 'think about {Q}', 'you know what to do'],
            ['nice work', 'what do you think about {Q}', 'this is interesting', 'ok cool', 'make me a sandwich', 'sing a song', 'be quick', '{K}']],
};
function expand(t, R, te) {
  let s = t;
  for (let n = 0; n < 6 && /[(\[]/.test(s); n++)
    s = s.replace(/\(([^()\[\]]*)\)/g, (m, a) => R.pick(a.split('|'))).replace(/\[([^()\[\]]*)\]/g, (m, a) => R.p(0.5) ? a : '');
  const w = k => R.pick(te && R.p(0.7) && W[k + 'te'] ? W[k + 'te'] : W[k]);
  const style = x => R.p(0.25) ? x.toLowerCase() : x;
  s = s.replace(/\{(\w+)\}/g, (m, k) => k === 'N' ? String(R.int(1, 12)) : k === 'T2' ? style(w('T')) : k[0] === 'Q' && k.length === 2 ? '"' + w(k[1]) + '"'
    : k === 'KEY' || k === 'ORD' || k === 'REL' ? R.pick(W[k]) : k === 'T' || k === 'V' ? style(w(k)) : w(k));
  if (R.p(0.12)) s = R.pick(['please ', 'now ', 'then ', 'can you ', 'could you ', 'i want you to ']) + s;
  if (R.p(0.3)) s = s[0].toUpperCase() + s.slice(1);
  if (R.p(0.2)) s += '.';
  return s.replace(/\s+/g, ' ').trim();
}
function intentData() {
  const classes = Object.keys(INTENTS), out = {train: [], test: []}, bad = {};
  for (const [split, n, te, seed] of [['train', 300, 0, 11], ['test', 60, 1, 97]]) {
    const R = rng(seed);
    classes.forEach((c, y) => { const seen = new Set();
      for (let i = 0; i < n * 4 && seen.size < n; i++) { const s = expand(R.pick(INTENTS[c][te]), R, te); if (seen.has(s)) continue; seen.add(s);
        if (c !== 'unknown' && !ctx.gbxIntentDetails(c, s)) (bad[c] = bad[c] || []).push(s);
        out[split].push({s, y, f: ctx.gbxIntentFeatures(s)}); } });
  }
  for (const c in bad) console.log('  details not read for', c + ':', bad[c].length, JSON.stringify(bad[c].slice(0, 3)));
  return {classes, ...out};
}

// ------------------------------------------------------------------ ground
const P = {
  nav: ['Home', 'Products', 'Pricing', 'About', 'Blog', 'Contact', 'Cart', 'Orders', 'Account', 'Help', 'Login', 'Sign up', 'Careers', 'Docs', 'Support', 'News', 'Sign in', 'Subscribe'],
  btn: ['Save', 'Cancel', 'Delete', 'Edit', 'Next', 'Back', 'Search', 'Continue', 'Download', 'Share', 'Apply', 'Reset', 'Close', 'Upload', 'Refresh', 'Export', 'Print', 'Save draft', 'Save and continue', 'Log in with Google', 'Sign up for free'],
  submit: ['Submit', 'Send', 'Sign in', 'Log in', 'Register', 'Create account', 'Send message', 'Place order', 'Subscribe', 'Continue'],
  field: ['Name', 'First name', 'Last name', 'Email', 'Email address', 'Password', 'Confirm password', 'Username', 'Phone', 'Address', 'City', 'Zip code', 'Message', 'Comments', 'Company', 'Subject', 'Coupon code', 'Search', 'Date of birth', 'Quantity'],
  sel: [['Country', ['Norway', 'Sweden', 'Denmark', 'Germany', 'Spain']], ['Language', ['English', 'Norsk', 'Deutsch']], ['Size', ['Small', 'Medium', 'Large']], ['Color', ['Red', 'Blue', 'Green', 'Black']],
        ['Sort by', ['Newest', 'Price low to high', 'Price high to low']], ['Month', ['January', 'February', 'March', 'April']], ['Category', ['Books', 'Music', 'Games', 'Tools']]],
  chk: ['Remember me', 'Subscribe to newsletter', 'I agree to the terms', 'Gift wrap', 'Express shipping', 'Keep me signed in', 'Send me offers', 'Dark mode'],
  radio: [['Shipping', ['Standard', 'Express', 'Pickup']], ['Payment', ['Card', 'PayPal', 'Invoice']], ['Plan', ['Free', 'Pro', 'Team']], ['Topic', ['Sales', 'Support', 'Other']], ['Gender', ['Female', 'Male', 'Other']]],
  item: ['Blue Mug', 'Red Lamp', 'Green Chair', 'Old report', 'Winter jacket', 'Desk plant', 'Notebook', 'Travel bag', 'Coffee beans', 'Wall clock', 'Invoice 104', 'Draft post'],
  row: ['Add to cart', 'Delete', 'Edit', 'View', 'Remove', 'Buy now', 'Details', 'Read more', 'Open'],
  foot: ['Privacy', 'Terms', 'Cookies', 'Sitemap', 'Contact', 'About', 'Careers', 'Press', 'Help'],
  dlg: ['Accept all', 'Reject all', 'OK', 'Cancel', 'Close', 'Got it', 'Manage settings', 'Yes', 'No', 'Save'],
};
const PT = {...P,
  nav: ['Start', 'Shop', 'Plans', 'Company', 'Journal', 'Reach us', 'Basket', 'Purchases', 'Profile', 'FAQ', 'Sign in', 'Join', 'Jobs', 'Guides'],
  btn: ['Store', 'Abort', 'Remove', 'Modify', 'Forward', 'Return', 'Find', 'Proceed', 'Fetch', 'Send link', 'Confirm', 'Undo', 'Dismiss', 'Attach', 'Reload', 'Store draft', 'Store and proceed', 'Join with Apple'],
  submit: ['Confirm', 'Send request', 'Enter', 'Join now', 'Book now', 'Pay now', 'Sign me up'],
  field: ['Full name', 'Given name', 'Surname', 'E-mail', 'Passphrase', 'User name', 'Mobile', 'Street', 'Town', 'Postal code', 'Note', 'Feedback', 'Employer', 'Topic', 'Voucher', 'Query', 'Birthday', 'Amount'],
  item: ['Silver Spoon', 'Yellow Tent', 'Paper map', 'Q3 budget', 'Rain coat', 'Bike lock', 'Sketchbook', 'Tea pot', 'Order 7781', 'Meeting notes'],
  row: ['Add to basket', 'Erase', 'Change', 'Show', 'Discard', 'Order now', 'More info', 'Preview'],
  chk: ['Stay logged in', 'Get the newsletter', 'I accept the conditions', 'Add insurance', 'Priority delivery', 'Email me updates'],
  foot: ['Legal', 'Conditions', 'Imprint', 'Site index', 'Reach us', 'Company', 'Jobs', 'Media'], dlg: ['Allow all', 'Deny all', 'Fine', 'Abort', 'Dismiss', 'Understood', 'Yes', 'No'],
};
const ITYPE = l => /mail/i.test(l) ? 'email' : /pass/i.test(l) ? 'password' : /phone|mobile/i.test(l) ? 'tel' : /quantity|amount/i.test(l) ? 'number' : /search|query/i.test(l) ? 'search' : 'text';
function buildPage(R, V, hard) {
  const c = [], add = o => { c.push({kind: 'button', label: '', alts: [], ctx: '', region: 'main', inView: true, disabled: false, checked: false, value: '', options: null, submit: false, focused: false, dlg: false, itype: '', ...o}); };
  const nav = R.some(V.nav, R.int(0, 7)), region = R.p(0.5) ? 'nav' : 'header';
  let shared = '';
  nav.forEach(l => add({kind: 'link', label: l, region, alts: [l.toLowerCase().replace(/\s+/g, '-')]}));
  if (R.p(0.4)) { add({kind: 'text', itype: 'search', label: R.p(0.5) ? 'Search' : '', alts: ['Search...', 'q'], region: 'header'}); if (R.p(0.6)) add({label: R.p(0.5) ? 'Search' : '', alts: ['search-button'], region: 'header'}); }
  const kinds = R.some(['form', 'list', 'article', 'buttons'], R.int(1, hard ? 3 : 2));
  for (const kind of kinds) {
    if (kind === 'form') {
      for (const l of R.some(V.field, R.int(2, 7))) { const bare = R.p(0.2), it = ITYPE(l);
        add({kind: it === 'password' ? 'password' : /message|comment|note|feedback/i.test(l) ? 'textarea' : 'text', itype: it, label: bare ? '' : l, alts: bare ? [l, l.toLowerCase().replace(/\s+/g, '_')] : [l.toLowerCase().replace(/\s+/g, '_')],
             region: 'form', value: R.p(0.2) ? 'x' : ''}); }
      for (const [l, o] of R.some(V.sel, R.int(0, 2))) add({kind: 'select', label: l, options: ['Choose...', ...o], region: 'form', alts: [l.toLowerCase()]});
      for (const l of R.some(V.chk, R.int(0, 3))) add({kind: 'checkbox', label: l, checked: R.p(0.3), region: 'form'});
      for (const [q, o] of R.some(V.radio, R.int(0, 2))) o.forEach(l => add({kind: 'radio', label: l, ctx: q + ' ' + o.join(' '), region: 'form'}));
      const twin = nav.length && R.p(0.3) ? R.pick(nav) : '';   // the form's button says the same as a menu link
      if (twin) shared = twin;
      add({label: twin || R.pick(V.submit), submit: true, region: 'form'});
      if (R.p(0.5)) add({label: R.pick(['Cancel', 'Reset', 'Back', 'Clear']), region: 'form'});
      if (R.p(0.15)) add({label: R.pick(V.btn), disabled: true, region: 'form'});
    } else if (kind === 'list') {
      const items = R.some(V.item, R.int(2, hard ? 9 : 6)), acts = R.some(V.row, R.int(1, 3));
      for (const it of items) { if (R.p(0.6)) add({kind: 'link', label: it, ctx: it}); acts.forEach(a => add({label: a, ctx: it + ' ' + R.int(5, 400) + ' kr'})); }
    } else if (kind === 'article') {
      for (const it of R.some(V.item, R.int(2, 5))) add({kind: 'link', label: R.pick(['Read more', 'Continue reading', 'Details']), ctx: it});
      if (R.p(0.6)) { add({kind: R.pick(['link', 'button']), label: 'Previous'}); add({kind: R.pick(['link', 'button']), label: 'Next'}); }
    } else for (const l of R.some(V.btn, R.int(2, 6))) add({kind: R.p(0.2) ? 'link' : R.p(0.1) ? 'tab' : 'button', label: R.p(0.1) ? '' : l, alts: [l.toLowerCase().replace(/\s+/g, '-') + '-btn']});
  }
  if (nav.length && R.p(hard ? 0.5 : 0.3)) add({label: R.pick(nav)});                    // the same words on a link and on a button
  const foot = R.some(V.foot, R.int(0, 5)).concat(nav.length && R.p(0.4) ? [R.pick(nav)] : []);
  foot.forEach(l => add({kind: 'link', label: l, region: 'footer'}));
  const cut = Math.floor(c.length * (0.55 + R() * 0.45));
  c.forEach((x, i) => { x.inView = i < cut; });
  let dialog = false;
  if (R.p(hard ? 0.3 : 0.15)) { dialog = true; R.some(V.dlg, R.int(2, 3)).forEach(l => add({label: l, region: 'dialog', dlg: true, inView: true})); if (R.p(0.3) && c.length > 4) add({label: c[R.int(0, c.length - 4)].label || 'OK', region: 'dialog', dlg: true}); }
  const texts = c.filter(x => ['text', 'textarea', 'password'].includes(x.kind));
  if (texts.length && R.p(0.2)) R.pick(texts).focused = true;
  return {cands: c, dialog, shared};
}
function makeStep(R, page) {
  const c = page.cands, live = c.filter(x => !x.disabled), x = R.pick(R.p(0.95) && live.length ? live : c), t = {text: '', role: '', ord: 0, near: ''};
  const name = x.label || x.alts[0] || '', ws = name.split(/\s+/);
  const sameL = c.filter(y => y.label === x.label && y.label);
  const say = () => { t.text = R.p(0.7) || ws.length < 2 ? name : R.p(0.5) ? ws.slice(1).join(' ') : R.pick(ws.filter(w => w.length > 2).concat([name])); if (R.p(0.2)) t.text = t.text.toLowerCase(); };
  const role = k => ({button: 'button', link: 'link', tab: 'tab', checkbox: 'checkbox', radio: R.p(0.5) ? 'radio' : 'option', text: 'field', password: 'field', textarea: 'field', select: 'select'})[k] || '';
  if (page.shared && R.p(0.6)) {  // "click Sign in" after typing means the form's button; on an untouched page it means the first one
    const f = c.find(y => ['text', 'password', 'textarea'].includes(y.kind)); if (f) f.value = R.p(0.7) ? 'x' : '';
    return {a: 'click', target: {text: page.shared, role: '', ord: 0, near: ''}}; }
  if (R.p(0.08)) return {a: R.pick(['click', 'type', 'select', 'check']), target: {text: R.pick(['Zebra crossing', 'Quantum', 'Purple rain', 'Nothing here']), role: '', ord: 0, near: ''}, value: 'x'};
  const step = {a: 'click', target: t};
  if (['text', 'password', 'textarea'].includes(x.kind)) {
    step.a = R.p(0.85) ? 'type' : 'clear'; step.value = R.pick(W.V);
    if (R.p(0.3)) step.vk = ctx.gbxSemKey(name) || '';
    if (step.a === 'type' && R.p(step.vk ? 0.5 : 0.1)) return {...step, target: null};
    say();
  } else if (x.kind === 'select') { step.a = R.p(0.8) ? 'select' : 'type'; step.value = R.pick(x.options.slice(1)); if (R.p(0.3) && step.a === 'select') return {...step, target: null}; say(); }
  else if (x.kind === 'radio') { if (R.p(0.6)) { step.a = 'select'; step.value = x.label; if (R.p(0.5)) t.text = x.ctx.split(' ')[0]; return {...step, target: t.text ? t : null}; } step.a = R.pick(['click', 'check']); say(); }
  else if (x.kind === 'checkbox') { step.a = R.pick(['check', 'uncheck', 'click']); say(); }
  else { step.a = R.p(0.86) ? 'click' : R.pick(['hover', 'scrollto']);
    if (R.p(0.06)) { t.role = role(x.kind); const pool = c.filter(y => y.kind === x.kind && !y.disabled); t.ord = R.p(0.3) ? -1 : Math.min(5, pool.indexOf(x) + 1) || 1; return step; }
    say(); }
  if (R.p(0.3)) t.role = role(x.kind);
  if (sameL.length > 1 && t.text.toLowerCase() === x.label.toLowerCase()) {
    if (x.ctx && R.p(0.6)) t.near = x.ctx.replace(/\s*\d+ kr$/, '');
    else if (R.p(0.6)) { const i = sameL.indexOf(x); t.ord = i === sameL.length - 1 && R.p(0.4) ? -1 : i < 5 ? i + 1 : 0; }
  }
  return step;
}
function groundData() {
  const feats = new Map(), id = n => { if (!feats.has(n)) feats.set(n, feats.size); return feats.get(n); }, out = {};
  let none = 0, pages = 0;
  for (const [split, n, V, seed, hard] of [['train', 9000, P, 5, false], ['test', 1500, PT, 77, true]]) {
    const R = rng(seed), rows = [], y = [], g = [];
    for (let p = 0; p < n; p++) { const page = buildPage(R, V, hard); if (page.cands.length < 2) continue;
      const step = makeStep(R, page), truth = ctx.gbxGroundTeacher(step, page.cands, page), F = ctx.gbxGroundFeatures(step, page.cands, page);
      pages++; if (truth < 0) none++;
      F.forEach((f, i) => { rows.push(f.map(id)); y.push(i === truth ? 1 : 0); g.push(p); }); }
    out[split] = {rows, y, g};
  }
  console.log('  ground pages', pages, 'of which without a target', none);
  return {features: [...feats.keys()], ...out};
}

fs.mkdirSync(path.join(HERE, 'data'), {recursive: true});
const I = intentData(); fs.writeFileSync(path.join(HERE, 'data', 'agent_intent.json'), JSON.stringify(I));
console.log('intent:', I.classes.length, 'classes,', I.train.length, 'training and', I.test.length, 'held-out sentences');
const G = groundData(); fs.writeFileSync(path.join(HERE, 'data', 'agent_ground.json'), JSON.stringify(G));
console.log('ground:', G.features.length, 'features,', G.train.y.length, 'training and', G.test.y.length, 'held-out controls');
