// A CV and a letter in each of the ten languages, from the same made-up person: nothing may stay in another language, every fact must be there,
// and nothing may be added.   node tests/papers_test.cjs [-v] [language …]
const fs = require('fs'), path = require('path'), CORE = path.join(__dirname, '..', 'extension', 'core');
for (const f of ['world_words', 'world', 'paper', 'paperwords', 'cv']) require(path.join(CORE, f + '.js'));
const args = process.argv.slice(2), shown = args.includes('-v'), only = args.filter(a => !a.startsWith('-'));
let bad = 0, n = 0; const t = (name, ok, got) => { n++; if (!ok) { bad++; console.log('NO  ' + name + (got !== undefined ? ': ' + JSON.stringify(got).slice(0, 300) : '')); } };

const facts = [
  {key: 'name', value: 'Maria Berg'}, {key: 'email', value: 'maria@example.com'}, {key: 'phone', value: '+31 20 555 01 23'}, {key: 'city', value: 'Utrecht'}, {key: 'driving licence', value: 'class B'},
  {key: 'notice period', value: '3 months'},
  {kind: 'work', data: {title: 'Electrician', company: 'Volta', place: 'Utrecht', from: '2021-03', points: ['Wired 40 houses']}}, {kind: 'work', data: {title: 'Apprentice', company: 'Lumen', from: '2018-08', to: '2021-02'}},
  {kind: 'education', data: {degree: 'Diploma', field: 'Electrical work', school: 'City College', from: '2016', to: '2018', grade: '8'}},
  {kind: 'skill', data: {name: 'KNX'}}, {kind: 'skill', data: {name: 'AutoCAD'}}, {kind: 'language', data: {name: 'Dutch', level: 'native'}}, {kind: 'language', data: {name: 'English', level: 'fluent'}}, {kind: 'language', data: {name: 'norsk', level: 'good'}},
].map((f, i) => ({id: 'f' + i, site: '', secret: false, key: '', value: '', ...f}));
// one advertisement in each language: it asks for KNX and AutoCAD, a driving licence and languages
const AD = {
  en: 'We are looking for an electrician for our team. You know KNX and AutoCAD, you have a driving licence and you speak English. What we offer you is a good place to work.',
  no: 'Vi søker en elektriker til teamet vårt. Du kan KNX og AutoCAD, har førerkort og snakker norsk og engelsk. Hos oss får du en god arbeidsplass.',
  sv: 'Vi söker en elektriker till vårt team. Du kan KNX och AutoCAD, har körkort och talar svenska och engelska. Hos oss får du en bra arbetsplats.',
  da: 'Vi søger en elektriker til vores team. Du kan KNX og AutoCAD, har kørekort og taler dansk og engelsk. Hvad vi tilbyder dig, er en god arbejdsplads.',
  de: 'Wir suchen eine Elektrikerin für unser Team. Sie kennen sich mit KNX und AutoCAD aus, haben einen Führerschein und sprechen Deutsch und Englisch.',
  nl: 'Wij zoeken een elektricien voor ons team. Je hebt ervaring met KNX en AutoCAD, je hebt een rijbewijs en je spreekt Nederlands en Engels.',
  fr: 'Nous cherchons une électricienne pour notre équipe. Vous connaissez KNX et AutoCAD, vous avez le permis de conduire et vous parlez français et anglais.',
  es: 'Buscamos una electricista para nuestro equipo. Usted conoce KNX y AutoCAD, tiene carné de conducir y habla español e inglés.',
  it: 'Cerchiamo un elettricista per il nostro team. Conosci KNX e AutoCAD, hai la patente e parli italiano e inglese.',
  pt: 'Procuramos uma eletricista para a nossa equipe. Você conhece KNX e AutoCAD, tem carteira de motorista e fala português e inglês.',
};
const WAIT = {en: '3 months', no: '3 måneder', sv: '3 månader', da: '3 måneder', de: '3 Monate', nl: '3 maanden', fr: '3 mois', es: '3 meses', it: '3 mesi', pt: '3 meses'};
const DUTCH = {en: 'Dutch', no: 'nederlandsk', sv: 'nederländska', da: 'nederlandsk', de: 'Niederländisch', nl: 'Nederlands', fr: 'néerlandais', es: 'neerlandés', it: 'olandese', pt: 'holandês'};
const p = gbxProfile(facts), date = new Date(2027, 0, 5), all = Object.keys(GBX_PAPER);
t('ten languages', all.length === 10, all);
// each of our own sentences, so that one can be looked for in a letter in another language
const fixed = L => { const P = GBX_PAPER[L]; return [P.near, P.glad, P.bye, P.several, P.soon, P.free]; };
for (const L of only.length ? only : all) {
  const job = {title: 'Elektra 2', company: 'Nordlys', contact: '', text: AD[L]}, letter = gbxLetter(p, job, {lang: L, date}).replace(/[\u00a0\u202f]/g, ' '), cv = gbxCvText(p, L), P = GBX_PAPER[L];
  if (shown) console.log('\n===== ' + P.name + '\n' + letter + '\n\n' + cv.slice(0, 900));
  t(L + ' the language of the advertisement', gbxLang(AD[L]) === L, gbxLang(AD[L]));
  t(L + ' written in the language that was found', gbxWriteIn(p, job, 'auto').lang === L, gbxWriteIn(p, job, 'auto'));
  for (const x of ['Elektra 2', 'Nordlys', 'Electrician', 'Volta', '2021', 'KNX', 'AutoCAD', 'B.', WAIT[L], DUTCH[L], 'Maria Berg', 'maria@example.com']) t(L + ' letter holds ' + x, letter.includes(x), letter);
  for (const x of ['Maria Berg', 'Electrician', 'Volta', 'Apprentice', 'Lumen', 'City College', 'Wired 40 houses', 'KNX', DUTCH[L][0].toUpperCase() + DUTCH[L].slice(1), P.levels[0], P.levels[1], P.now]) t(L + ' CV holds ' + x, cv.includes(x), cv);
  for (const h of [1, 2, 3, 4]) t(L + ' heading ' + P.head[h], cv.includes(P.head[h].toUpperCase()));
  for (const M of all) if (M !== L) for (const x of fixed(M)) if (!fixed(L).includes(x)) t(L + ' letter without ' + M + ' sentences', !letter.includes(x), x);
  t(L + ' nothing odd in the letter', !/undefined|null|NaN|\[object|\s{2,}(?=\S)|\s[.,]/.test(letter.replace(/\n+/g, '\n').replace(/ :/g, ':')), letter);
  t(L + ' without a name of the job or company', !/undefined|null|\s{2,}|\s\./.test(gbxLetter(p, {title: '', company: '', text: AD[L]}, {lang: L, date}).split('\n\n')[1]), gbxLetter(p, {title: '', company: '', text: AD[L]}, {lang: L, date}).split('\n\n')[1]);
  t(L + ' letters the PDF can hold', gbxPlainLetters(letter + cv));
  const d = gbxCvPaper(p, {lang: L, job}); t(L + ' CV on one page', d.pages.length === 1 && !d.lost, [d.pages.length, d.lost]);
  const s = {start_date: '2027-05-03'}, with_ = {...p, basics: {...p.basics, notice_period: '', ...s}}, l2 = gbxLetter(with_, job, {lang: L, date}); t(L + ' the day to start is written out', /2027/.test(l2) && !/2027-05/.test(l2), l2);
}
if (!only.length) {
  t('own lines in another language decide', gbxWriteIn({...p, summary: 'Ich bin eine erfahrene Elektrikerin und arbeite gern mit Menschen, auch auf der Baustelle.'}, {title: 'x', text: AD.fr}, 'auto').lang === 'de');
  t('and that is said', /in French, but your own lines in Memory are in German/.test(gbxWriteIn({...p, summary: 'Ich bin eine erfahrene Elektrikerin und arbeite gern mit Menschen, auch auf der Baustelle.'}, {title: 'x', text: AD.fr}, 'auto').note));
  t('the choice under Controls comes first', gbxWriteIn(p, {title: 'x', text: AD.fr}, 'pt').lang === 'pt');
  for (const [a, L, b, name] of [['English', 'de', 'Englisch', true], ['norsk', 'fr', 'norvégien', true], ['Deutsch', 'en', 'German', true], ['morsmål', 'es', 'lengua materna'], ['3 måneder', 'en', '3 months'], ['one month', 'de', '1 Monat'], ['two weeks from now', 'de', 'two weeks from now'], ['C1', 'fr', 'C1'], ['español', 'no', 'spansk', true]]) t(a + ' in ' + L, gbxSay(a, L, name) === b, gbxSay(a, L, name));
  t('French before a vowel', gbxPaperIn('fr').title('ingénieur') === 'Candidature au poste d’ingénieur' && gbxPaperIn('fr').title('comptable') === 'Candidature au poste de comptable');
  t('Spanish "and" before i', /KNX e Inventor/.test(gbxLetter({...p, skills: [{name: 'KNX'}, {name: 'Inventor'}]}, {title: 'x', company: 'y', text: 'KNX, Inventor'}, {lang: 'es', date})), gbxLetter({...p, skills: [{name: 'KNX'}, {name: 'Inventor'}]}, {title: 'x', company: 'y', text: 'KNX, Inventor'}, {lang: 'es', date}));
}
console.log(bad ? `${bad} of ${n} failed` : `all ${n} passed`); process.exit(bad ? 1 : 0);
