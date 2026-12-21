// Sentences for the goal model: which goal does a request name?   node train/gen_goals.cjs  ->  data/agent_goal.json
// Training sentences come from phrase templates. The test sentences below were written by hand, say things in ways the
// templates do not, and are used only to measure.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const HERE = path.join(__dirname, '..'), ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(HERE, 'extension', 'core', 'goalmodel.js'), 'utf8'), ctx);
let a = 21; const R = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = l => l[Math.floor(R() * l.length)];
const W = {
  who: ['mrbeast', 'pewdiepie', 'nasa', 'linus tech tips', 'veritasium', 'ksi', 'my favourite youtuber', 'the bbc', 'mkbhd', 'kurzgesagt', 'ryan', 'dude perfect'],
  tune: ['jazz', 'despacito', 'some music', 'lofi beats', 'taylor swift', 'the new drake song', 'classical piano', 'a podcast', 'rain sounds', 'queen', 'abba', 'a funny video', 'cat videos', 'a trailer'],
  fact: ['the capital of norway', 'the height of everest', 'the population of oslo', 'who won the world cup', 'how old the king is', 'when easter is', 'the weather tomorrow', 'why the sky is blue', 'how far it is to the moon', 'what a tsetlin machine is', 'the price of gold', 'who wrote hamlet', 'the time in tokyo'],
  thing: ['a flight to london', 'a hotel in paris', 'a table for two', 'a used car', 'running shoes', 'a new phone', 'a birthday present', 'concert tickets', 'a dentist nearby', 'a cheap laptop', 'a train to bergen', 'a job in oslo', 'an apartment', 'a recipe for pancakes', 'pizza'],
};
const T = {
  latest: ['what did {who} upload {recent}', 'has {who} posted {something} {recent}', 'show me what {who} made {recent}', 'i want {whos} {newest} upload', '{newest} thing from {who}', 'see what is new from {who}', '{whos} {newest} video', 'put on the {newest} one by {who}', 'did {who} release anything {recent}', 'the most recent {who} episode', 'catch me up on {who}', 'anything new from {who}', 'hva la {who} ut {recentno}', '{newest} clip by {who} please'],
  play: ['i want to hear {tune}', 'i feel like listening to {tune}', 'put {tune} on', 'can i hear {tune}', 'start {tune}', 'let me listen to {tune}', 'turn on {tune}', 'give me {tune} to listen to', 'i would love to watch {tune}', 'stream {tune}', 'jeg vil høre {tune}', 'sett på {tune}', 'let us watch {tune}', 'need {tune} in the background'],
  answer: ['tell me {fact}', 'do you know {fact}', 'i wonder {fact}', 'can you tell me {fact}', 'find out {fact}', 'i need to know {fact}', 'explain {fact}', 'check {fact}', 'i am curious about {fact}', 'any idea {fact}', 'fortell meg {fact}', 'lurer på {fact}', 'give me a fact about {fact}', 'learn {fact}'],
  lookup: ['book me {thing}', 'help me get {thing}', 'i need {thing}', 'reserve {thing}', 'i am looking for {thing}', 'get me {thing}', 'compare prices for {thing}', 'where can i get {thing}', 'order {thing}', 'i want to buy {thing}', 'jeg trenger {thing}', 'plan {thing}', 'arrange {thing}', 'show offers for {thing}', 'bestill {thing}'],
  none: ['hello there', 'thank you', 'you are great', 'be nice', 'ok', 'that was wrong', 'try harder', 'how are you', 'good job', 'do it faster', 'be careful', 'hmm', 'why', 'stop it', 'never mind', 'yes please', 'i am not sure', 'what', 'asdf', 'this is boring', 'i like you', 'make it work', 'do something', 'you know what to do', 'nice', 'again', 'no', 'good morning', 'lol', 'what is wrong with you', 'be nice to the survey', 'sing for me', 'tell me a joke', 'i am tired', 'you are slow'],
};
const X = {recent: ['lately', 'today', 'this week', 'recently', 'last', 'yesterday'], recentno: ['sist', 'nylig', 'i dag'], newest: ['newest', 'latest', 'last', 'most recent'], something: ['something', 'anything', 'a video', 'something new']};
const fill = s => s.replace(/\{(\w+)\}/g, (m, k) => k === 'whos' ? pick(W.who) + (R() < 0.7 ? "'s" : 's') : pick(W[k] || X[k]));
const CLASSES = Object.keys(T), train = [], seen = new Set();
CLASSES.forEach((c, y) => { for (let i = 0; i < 1500; i++) { let s = fill(pick(T[c])); if (R() < 0.1) s = 'please ' + s; if (seen.has(s)) continue; seen.add(s); train.push({y, f: ctx.gbxGoalFeatures(s)}); }
  if (c === 'none') for (let k = 0; k < 8; k++) T.none.forEach(s => train.push({y, f: ctx.gbxGoalFeatures(s)})); });
const DEV = {
  latest: ['what has mrbeast been up to on his channel lately', 'i missed the last few days, what is the newest from veritasium', 'is there a new kurzgesagt out', 'whats the most recent upload of dude perfect', 'did nasa publish a video today', 'show the freshest video by linus', 'any new videos from ksi this week', 'mrbeast newest'],
  play: ['i am in the mood for some jazz', 'could you put some abba on', 'i want to dance to bruno mars', 'let me hear bohemian rhapsody', 'i need music for studying', 'sett på litt musikk', 'throw on some rock music', 'i would like to watch a documentary about whales'],
  answer: ['do you happen to know how tall the eiffel tower is', 'tell me something about vikings', 'i forgot when world war two ended', 'how many people live in bergen', 'whats the meaning of ambivalent', 'can you check how far mars is', 'i was wondering who invented the telephone', 'give me the definition of entropy'],
  lookup: ['book me a flight', 'i am hungry, get me a pizza', 'i need a plumber in trondheim', 'find somewhere to stay in rome', 'i want new headphones', 'help me rent a car in spain', 'get tickets for the cinema tonight', 'jeg trenger en ny sofa'],
  none: ['you did well', 'hey', 'that is not what i asked', 'can you hear me', 'you are so funny', 'whatever', 'stop being slow', 'i do not like this'],
};
// written after the word groups and the settings were fixed; only for the figures that are reported
const TEST = {
  latest: ['what is mrbeast doing these days, show me his most recent one', 'has the bbc released something yesterday', 'i want to see the last thing mkbhd uploaded', 'new stuff from dude perfect', 'got anything fresh from veritasium', 'which video did ryan post last'],
  play: ['some piano music would be nice', 'let me listen to a podcast about history', 'i want to sing along to abba', 'start a playlist for running', 'can we watch a film trailer', 'jeg har lyst til å høre jazz'],
  answer: ['how long does it take to boil an egg', 'i would like to know who painted the scream', 'explain to me what inflation is', 'when does the sun set in tromsø', 'remind me how many legs a spider has', 'hvor gammel er kongen'],
  lookup: ['i want to rent a bike in bergen', 'find me a good restaurant for tonight', 'my phone broke, i need a new one', 'order flowers for my mother', 'looking for cheap insurance', 'kjøpe billetter til konsert'],
  none: ['that is not good', 'who are you', 'you did it wrong again', 'haha', 'i am bored of you', 'see you later'],
};
const dev = CLASSES.flatMap((c, y) => DEV[c].map(s => ({y, s, f: ctx.gbxGoalFeatures(s)})));
const test = CLASSES.flatMap((c, y) => TEST[c].map(s => ({y, s, f: ctx.gbxGoalFeatures(s)})));
fs.writeFileSync(path.join(HERE, 'data', 'agent_goal.json'), JSON.stringify({classes: CLASSES, train, dev, test}));
console.log('goal sentences', train.length, 'hand-written test', test.length);
