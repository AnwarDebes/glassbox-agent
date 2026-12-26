// A day is written the way the field shows it, whatever the language of the hint: node tests/dates_test.cjs [-v]
// Also: which words name the day, the month and the year in forms that ask for a date in three boxes, and what a form is answered with in ten languages.
const path = require('path'), C = path.join(__dirname, '..', 'extension', 'core'), V = process.argv.includes('-v');
for (const f of ['world_words', 'world', 'reldays', 'money', 'wants', 'things', 'brief', 'tm', 'learn', 'rank', 'fit', 'paperwords', 'cv', 'field_model', 'fields', 'places', 'answers']) require(path.join(C, f + '.js'));
let bad = 0, n = 0; const t = (what, got, want) => { n++; if (got !== want) { bad++; console.log('NO', what, '->', JSON.stringify(got), 'instead of', JSON.stringify(want)); } else if (V) console.log('ok', what, '->', JSON.stringify(got)); };

// 3 May 2027 in the pattern or like the example the field shows
const DAYS = `TT.MM.JJJJ | 03.05.2027
jj/mm/aaaa | 03/05/2027
gg/mm/aaaa | 03/05/2027
dd-mm-jjjj | 03-05-2027
åååå-mm-dd | 2027-05-03
pp.kk.vvvv | 03.05.2027
p.k.vvvv | 3.5.2027
rrrr-mm-dd | 2027-05-03
gg.aa.yyyy | 03.05.2027
дд.мм.гггг | 03.05.2027
ηη/μμ/εεεε | 03/05/2027
éééé.hh.nn. | 2027.05.03.
zz/ll/aaaa | 03/05/2027
年/月/日 | 2027/05/03
年月日 | 2027年5月3日
MM/DD/YYYY | 05/03/2027
mm/dd/yy | 05/03/27
MMM d, yyyy | May 3, 2027
d MMMM yyyy | 3 May 2027
DDMMYYYY | 03052027
TTMMJJJJ | 03052027
JJ/MM/AA | 03/05/27
DD MM YYYY | 03 05 2027
e.g. 31.12.2026 | 03.05.2027
12/31/2026 | 05/03/2027
2026-12-31 | 2027-05-03
MM.JJJJ | 05.2027
mm/aaaa | 05/2027
Format: TT.MM.JJJJ (required) | 03.05.2027
aaaa-mm-dd | 2027-05-03
yyyy. mm. dd. | 2027. 05. 03.
1.1.1990 | 3.5.2027
2026.12.31. | 2027.05.03.`.split('\n').map(l => l.split(' | '));
for (const [pattern, want] of DAYS) t('3 May 2027 as ' + pattern, gbxDayLike('2027-05-03', pattern), want);
// no pattern stands in these
for (const s of ['Birth date', 'Your address in the USA', 'a b c', 'Week 12/2026', 'call 555-12-1234', 'A.B. Smith']) t('no pattern in "' + s + '"', gbxDayLike('2027-05-03', s), '');

// a form in another language is answered in that language
const YES = {en: 'Yes', no: 'Ja', sv: 'Ja', da: 'Ja', de: 'Ja', nl: 'Ja', fr: 'Oui', es: 'Sí', it: 'Sì', pt: 'Sim'};
for (const l of Object.keys(YES)) t('yes in ' + l, gbxPaperIn(l).short.yes, YES[l]);
for (const l of Object.keys(YES)) { const d = gbxPaperIn(l).day('2027-05-03'); t('a written day in ' + l + ' names day and year', /(?<!\d)3(?!\d)/.test(d) && /2027/.test(d) && /\p{L}{3}/u.test(d), true); }

console.log(bad ? bad + ' of ' + n + ' wrong' : 'all ' + n + ' passed'); process.exit(bad ? 1 : 0);
