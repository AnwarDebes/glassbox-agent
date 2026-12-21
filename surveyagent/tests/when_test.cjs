// Times in plain words, and years of them:  node tests/when_test.cjs
process.env.TZ = 'Europe/Oslo';
require('../extension/core/when.js');
const now = new Date(2026, 11, 21, 14, 5).getTime();  // a Monday
let bad = 0; const check = (name, ok, got) => { if (!ok) bad++; if (!ok) console.log('FAIL  ' + name + '\n      ' + JSON.stringify(got)); };
const iso = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
// [what is written, the time in words, what is left to do, the first moment]
const YES = [
  ['Every weekday at 8, find new developer jobs in Oslo and apply', 'Every weekday at 08:00', 'Find new developer jobs in Oslo and apply', '2026-12-22 08:00'],
  ['open nrk.no and summarize every morning', 'Every day at 08:00', 'Open nrk.no and summarize', '2026-12-22 08:00'],
  ['every monday and thursday at 9:30 check my order', 'Every Monday and Thursday at 09:30', 'Check my order', '2026-12-24 09:30'],
  ['find the latest video from MrBeast every day at 6pm', 'Every day at 18:00', 'Find the latest video from MrBeast', '2026-12-21 18:00'],
  ['every 30 minutes read the page title', 'Every 30 minutes', 'Read the page title', '2026-12-21 14:35'],
  ['Every hour, open vg.no', 'Every hour', 'Open vg.no', '2026-12-21 15:05'],
  ['every other day at 7 open yr.no', 'Every other day at 07:00', 'Open yr.no', '2026-12-23 07:00'],
  ['in 2 hours open nrk.no', 'Today at 16:05', 'Open nrk.no', '2026-12-21 16:05'],
  ['open nrk.no in 20 minutes', 'Today at 14:25', 'Open nrk.no', '2026-12-21 14:25'],
  ['tomorrow at 8 open nrk.no', 'Tomorrow at 08:00', 'Open nrk.no', '2026-12-22 08:00'],
  ['open nrk.no tomorrow at 07:45', 'Tomorrow at 07:45', 'Open nrk.no', '2026-12-22 07:45'],
  ['on friday at 15:00 search for concert tickets', 'Friday at 15:00', 'Search for concert tickets', '2026-12-25 15:00'],
  ['next monday at 10 open finn.no', '28 December at 10:00', 'Open finn.no', '2026-12-28 10:00'],
  ['on 24 December at 10 open nrk.no', 'Thursday at 10:00', 'Open nrk.no', '2026-12-24 10:00'],
  ['on January 5 open skatteetaten.no', '5 January 2027 at 08:00', 'Open skatteetaten.no', '2027-01-05 08:00'],
  ['at 15:30 play lofi music', 'Today at 15:30', 'Play lofi music', '2026-12-21 15:30'],
  ['play lofi music at 13:30', 'Tomorrow at 13:30', 'Play lofi music', '2026-12-22 13:30'],
  ['twice a day check nrk.no', 'Every day at 08:00 and 18:00', 'Check nrk.no', '2026-12-21 18:00'],
  ['every month on the 1st open vipps.no', 'On day 1 of every month at 08:00', 'Open vipps.no', '2027-01-01 08:00'],
  ['on the 31st of every month at 12 collect the prices', 'On day 31 of every month at 12:00', 'Collect the prices', '2026-12-31 12:00'],
  ['every week search for new cabins', 'Every Monday at 14:05', 'Search for new cabins', '2026-12-28 14:05'],
  ['every weekend at 11 open ut.no', 'Every weekend day at 11:00', 'Open ut.no', '2026-12-26 11:00'],
  ['every day at 8 and 16 read the news on nrk.no', 'Every day at 08:00 and 16:00', 'Read the news on nrk.no', '2026-12-21 16:00'],
  ['hver dag kl 8 \u00e5pne nrk.no', 'Every day at 08:00', '\u00c5pne nrk.no', '2026-12-22 08:00'],
  ['hver hverdag kl. 07:30 finn nye jobber i Trondheim', 'Every weekday at 07:30', 'Finn nye jobber i Trondheim', '2026-12-22 07:30'],
  ['hver mandag og onsdag kl 9 s\u00f8k p\u00e5 finn.no etter sofa', 'Every Monday and Wednesday at 09:00', 'S\u00f8k p\u00e5 finn.no etter sofa', '2026-12-23 09:00'],
  ['\u00e5pne yr.no hver morgen', 'Every day at 08:00', '\u00c5pne yr.no', '2026-12-22 08:00'],
  ['om 2 timer \u00e5pne nrk.no', 'Today at 16:05', '\u00c5pne nrk.no', '2026-12-21 16:05'],
  ['\u00e5pne nrk.no i morgen kl 8', 'Tomorrow at 08:00', '\u00c5pne nrk.no', '2026-12-22 08:00'],
  ['p\u00e5 fredag kl 15 \u00e5pne ntnu.no', 'Friday at 15:00', '\u00c5pne ntnu.no', '2026-12-25 15:00'],
  ['hvert 15. minutt les sidens tittel', 'Every 15 minutes', 'Les sidens tittel', '2026-12-21 14:20'],
  ['annenhver uke kl 10 \u00e5pne altinn.no', 'Every other week at 10:00', '\u00c5pne altinn.no', '2027-01-04 10:00'],
  ['daily open nrk.no', 'Every day at 08:00', 'Open nrk.no', '2026-12-22 08:00'],
  ['every evening at 21 pause the video', 'Every day at 21:00', 'Pause the video', '2026-12-21 21:00'],
  ['every 1 minute open a.no', 'Every 5 minutes', 'Open a.no', '2026-12-21 14:10'],
];
for (const [text, say, rest, next] of YES) { const w = gbxWhen(text, now); check(text, w && w.say === say && w.rest === rest && iso(w.next) === next, w && [w.say, w.rest, iso(w.next)]); }
// and what is not a time at all
const NO = ['what is the weather tomorrow in Trondheim', 'what is the weather in Trondheim tomorrow', 'Search for "every day carry" on finn.no', 'Find the latest video from MrBeast', 'go through every product and read the price', 'click every checkbox',
  'open the first result', 'for each product on every page read the price', 'find a sofa under 5000 kr', 'search for flights on friday', 'who won the match today', 'read the news from today', 'find a hotel at Bergen', 'Click the second button', 'play every breath you take',
  'hva er v\u00e6ret i morgen', 'finn en sofa til 5000', 'open nrk.no', 'collect all prices from all pages', 'Type 12.30 into Amount', 'compare prices of airpods pro 3 on elkjop.no and power.no', 'My age is 31', 'wait 5 seconds'];
for (const text of NO) { const w = gbxWhen(text, now); check('not a time: ' + text, !w, w && [w.say, w.rest]); }
// ten years of "every day at 02:30" and "every weekday at 08:00": one run a day, always at that hour, also when the clocks change
for (const [when, hour, perYear] of [[{kind: 'days', days: [0, 1, 2, 3, 4, 5, 6], times: ['02:30']}, 2, 365], [{kind: 'days', days: [1, 2, 3, 4, 5], times: ['08:00']}, 8, 261], [{kind: 'step', n: 2, from: now, times: ['08:00']}, 8, 183], [{kind: 'month', day: 31, times: ['08:00']}, 8, 12]]) {
  let t = now, n = 0, odd = 0, seen = new Set(); const until = new Date(2036, 11, 21, 14, 5).getTime();
  while ((t = gbxNext(when, t)) && t < until) { n++; const d = new Date(t), day = d.toDateString(); if (seen.has(day)) odd++; seen.add(day); if (d.getHours() !== hour && !(hour === 2 && d.getHours() === 3)) odd++; }
  check('ten years: ' + gbxWhenSay(when), odd === 0 && Math.abs(n / 10 - perYear) < 1.5, {n, odd});
}
console.log(bad ? bad + ' failed' : `${YES.length} times and ${NO.length} sentences without one are read right, and ten years of runs fall where they should`);
process.exit(bad ? 1 : 0);
