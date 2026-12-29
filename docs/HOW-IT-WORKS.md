# How it works

```
your words ─► front door ─► mission ─► look ─► weigh ─► act ─► look again ─► done, or the next step
              (what kind      (parts of  (controls,  (which one     (real mouse     (what changed?
               of request)     the order) rows, forms) explains most?) and keyboard)   any complaint?)
```

Everything is plain JavaScript without a build step. The engine runs in the extension's service worker; the panel only shows it. Nothing in it calls a server or a model of another company.

## Reading an order

`core/door.js` decides whether a sentence is a small browser command ("close this tab"), work through a long list, or a task on pages. `core/plain.js` turns everyday speech into
a plain order by patterns that can be read ("Tom has a new number: 555" becomes "Change Tom's number to 555"). `core/deed.js` then gives every word a part:

| Order | Change | Anna's | phone number | to | 555 0142 |
|---|---|---|---|---|---|
| part | the act | whose | the thing | | what it becomes |

Languages other than English are brought into English on the computer. For nine languages (German, Dutch, Norwegian, Swedish, Danish, French, Spanish, Italian, Portuguese) `core/tongue.js` reads the
sentence by its grammar: the verb and what belongs to it, split verbs, polite forms, what is only told and what is asked for. What it does not understand, and the other languages, go word by word
through `core/bridge.js`, with hand-made tables for ten languages and word books for 70 (`data/words`), counted out of open texts that exist in both languages. Names, numbers and quoted text are left alone, and what is typed into the page stays in your words. Pages in other languages are read the same way.

## Which page is meant

An order can be meant for the page that is open, for another website, or for the web. `web.js` decides it, in this order:

1. The order names a website or an address: go there.
2. It wants something done ("add", "tick", "rename", "turn off"): the open page. Nobody wants a web search for that.
3. It is about something of one's own ("What was my vitamin D value?"): the open page, and never a search engine. No search engine knows it, and it is none of its business.
4. It is the weather, a sum, a measure or an exchange rate: there are skills for these.
5. The open page is a shop, a tool or an account, or its words fit the order: the open page.
6. A plain fact about something that has a name: the exact value in Wikidata, the open database behind Wikipedia, when the question is in English and names one of about 90 kinds of facts (height, founder, capital, age ...). "The longest river in Norway" goes to the ranked list. Everything else: the article in Wikipedia, in the language of the question.
7. Otherwise a short look round on the open page, only through links that speak of it, and then a web search. A search engine that wants to see a human is left for the next one.

While it looks round, the agent does not follow links to other websites, and it does not wait for the last advertisement to load: a page is there when its own words are there.

## Reading a page

`core/scan.js` and `core/eyes.js` list the controls with their names, the rows and cards of every list with their cells, the box in front, the menu a control stands in, and the text. `core/form.js` reads forms with labels, choices and
complaints. This takes 5 to 40 milliseconds on small pages, a tenth of a second on a shop or a mailbox, and about a second on the longest articles of Wikipedia.

The agent reads a page the way it is laid out, because the layout says most of what a sentence leaves open:

* A table is read crosswise. "How many children visited Harbour Park in 2023?" is the row 2023 under the heading "Harbour Park", column "Children", also when the headings stand in two rows.
* A name that stands over a part of the page limits the question to that part. "What are the amenities in Harbour Park?" is what stands under "Amenities" in the box "Harbour Park", and never the list of the box beside it.
* A date in a long list of days is the entry that holds this day; a list with a face drawn over it is one field; a strip about cookies or a notice at the edge is not "the window in front".
* What an order needs may stand behind a tab, in a closed list, or in the menu at the side. The agent knows from the page which of them carries the name, and opens that one first.

Many pages show the buttons of a row only while the mouse is on it. The agent reads the page's own style rules (`.row:hover .actions { display: flex }`), so it knows these buttons before they are in sight, and points at the row before it presses one. When a page makes them by script, it
points at the row once and looks what comes. Menus that need two of these steps (the box shows a small button, the button shows its entries) are opened one after the other.

## Buttons without words

Many buttons only show a small picture. `core/icon.js` looks at the picture itself: it draws it into a square of 24 by 24 dots, turns it into 1,174 yes-or-no facts (which lines go where, is it closed, is it symmetric, how often do the lines
cross), and lets 8,857 clauses vote on 133 words such as *bin, pencil, bell, basket, heart, more*. The clauses were found by a Tsetlin Machine in 88,891 pictures of 82 open icon sets. On 19 sets it had never seen, the first word is right for 77 of 100 pictures;
when it is sure enough to act on it, for 91 of 100. One picture takes half a millisecond. A picture that shows only while the mouse is on a row is read as well.

## The page explains the order

The search for the right control turns the question round. It does not ask "which button fits the sentence?" but "how much of the sentence does this control explain, together with the row, the box and the page
it stands in?". A button "Delete" in the row "Groupon, 50 % off" explains both words of "delete the Groupon mail"; the same button in another row explains one.

* An act that changes something is allowed only when the words for the thing itself are explained. Otherwise the agent looks for a way to it: open, search, next page, menu.
* Each kind of word has places where it is usually kept (a password under Security, a colour under Appearance), a table that can be read in `core/deed.js`.
* What was right on the way is remembered for the rest of the order, so "change its price" knows what "it" is.
* A page is often shown for one place, person or month at a time. When the order names another one ("... at the North gate"), that list is switched first, and until then nothing in the rows is touched.
* A column of a board, a head over a list or a chosen tab is a place: "archive all the done cards" means the cards under "Done". Who works on a card is read from the small pictures on it, what is late from its date and its column.
* A box with a veil behind it comes first. Nothing under it is touched before it is answered or closed.
* A question changes nothing. While the agent looks for an answer it presses no "Send", "Post", "Pay" or "Vote", and what somebody else has written is never taken for the answer to a question about you.
* A small cross beside a name belongs to that name in that row: "take Bo off the evening shift" leaves Bo's other shifts alone. A label goes off a mail without the mail going with it.
* A second vote comes from a learned list, below.

The code is `core/deed.js` (weighing), `explore.js` (going step by step, coming back from dead ends) and `mission.js` (orders with several parts, questions, purchases, letters).

## Orders that name things by how they look

"Click the smallest circle", "drag the card to the top", "press + until it says 5" say nothing about what a button is for. They are read by a small reader of their own (`core/literal.js`), which has to understand every
part of the sentence, else the order goes to the search above. `core/point.js` then finds the thing by kind, number, colour, size and place, also in drawn pictures, and `handwork.js` does the work.

Some more readers of this sort stand beside it, each for one kind of sentence, and each steps back when a word is left over that it cannot explain:

| File | Reads |
|---|---|
| `core/pull.js`, `toolwork.js` | which words of a sentence go into which field of a calculator, a search form or a tracker, with units and currencies brought to what the form wants; how many of what from a menu |
| `core/moment.js` | "when the price drops below 40", "as soon as it is enabled", "if ..., otherwise ...". The page is watched, and the button is pressed in the same tick in which the condition comes true. If it takes longer, it becomes a plan that looks every hour |
| `core/letters.js` | what is to happen with whose letter: "Anna wants to see the mail from Tom" |
| `core/timegrid.js` | a free time in a calendar drawn as a grid |
| `core/grid.js`, `gridwork.js` | cells, rows and columns of sheets and tables, sorting, page tabs, calendars, long lists |
| `core/pairs.js`, `pairwork.js` | which value goes into which field: "Enter House as the provider's last name". The labels of the form say where the value ends and the name of the field begins. Also orders that name only the choice ("make it private", "the latest version") |
| `core/tree.js`, `treework.js` | folders and outlines, opened branch by branch until the thing is in sight |
| `core/sift.js`, `siftwork.js` | "show only the overdue ones", "filter by status Paid", with the filters the page has |
| `core/shape.js` | the form an answer is wanted in: a number only, a date as DD.MM.YYYY, a list, JSON with these keys |
| `core/shell.js` | commands for a terminal on a page |
| `core/idioms.js` | what people say that means a plain order: "put me down as maybe", "bring it back", "thumbs up for Anna", "20 a month instead of 15" |
| `core/shop.js`, `core/shop_words.js`, `shopwork.js` | baskets: how many, which size, "no onion", the address, the time, a tip, the way of paying, "the same as last time". In nine languages by their own words |
| `core/reply.js`, `postwork.js` | answers, quotes, votes and drafts in a forum or under a post, letter by letter and under the right post |
| `core/message.js`, `letterwork.js` | a new message told in one sentence: to whom, about what, and every word behind the colon as its text |
| `core/agenda.js`, `agendawork.js` | appointments: day, start and end, guests, reminder, "every second Tuesday", "from now on", on any calendar form |
| `core/journey.js`, `journeywork.js` | bookings over several pages: "two adults on Wednesday at 20:30, seats D8 and D9, no snacks" |
| `core/spots.js`, `spotwork.js` | plans of seats, tables, berths: free or taken from the look and the key of the plan, "two next to each other near the window" |
| `core/payment.js` | payments: how much, to whom, from which account, when, with which reference |
| `core/media.js`, `mediawork.js` | the player on a page: "louder", "jump to 2:30", "play this next" |
| `askwork.js` | questions with a place of their own: "When is the last showing on Monday?", "Did my salary arrive?", "Do I have a visit in January?" |
| `quizwork.js`, `core/person.js` | forms that ask questions, answered from plain talk: "no medicine, I am allergic to peanuts, I do not smoke", and "I am Eva Holm, eva@post.example" |

## Skills

For work that always follows the same pattern there are skills: one file reads the sentence, one does the work, and every number, name and day is compared with the form before the last button. A skill that is not meant steps back, and the general
way of working above takes over. [SKILLS.md](SKILLS.md) shows how to write one.

| Files | For example |
|---|---|
| `core/stay.js`, `staywork.js` | "Book the Boathouse from 3 to 6 July for two adults and one child", "we would like to be there from the 24th to the 28th" |
| `core/week*.js`, `weekwork.js` | timetables, meal plans, shifts: "swap Tuesday's and Thursday's dinner", "what comes after lunch on Monday?" |
| `core/ledger*.js`, `ledgerwork.js` | shared costs: "Jonas paid 75 euros for the tram, we share it equally", "who owes me most?" |
| `core/people.js`, `core/absence.js` and their work files | accounts with several people: "Mila is ill on Thursday", "put Oskar's name down for chess" |
| `core/desk.js`, `deskwork.js` | offices and services: "the lamp in front of Mill Lane 14 is broken", "extend my parking permit" |
| `core/entry.js`, `entrywork.js` | writing things down and putting them right: "log a 5k in 27:30", "yesterday's run was 8.6 km, not 8.2" |
| `core/bulk.js`, `pickwork.js` | several things at once: "delete everything from yesterday except First snow" |
| `core/share.js`, `sharework.js` | links for others: "switch that link off", "it should stop working in a week" |
| `core/filter.js`, `filterwork.js` | "only cabins for at most 110 a night, the best rated ones on top" |
| `core/stock.js`, `stockwork.js` | shopping lists, pantries, packing lists: "we need 10 carrots, not 6", "if there are still eggs in the pantry, take them off the shopping list, otherwise make it 12" |
| `core/saveto.js`, `savework.js` | lists of one's own: "save it for our weekend for two" |
| `weatherwork.js` | "Will it rain in Bergen on Thursday?" is read on the open page, or on yr.no |
| `reckonwork.js` | "What is 12 % of 250?", "5 miles in kilometres", "100 euros in dollars": sums and measures without any website, money with the rates of the European Central Bank |
| `tonguework.js` | "Show this article in Norwegian", with the list of languages the website has |
| `core/quest*.js`, `questwork.js` | questions: which kind of answer is wanted, where it may stand, and what must never be pressed on the way |

## Three books

How people talk and what websites call things is knowledge, not something that can be calculated. It stands in three text files that anybody can read and add to:

* **How people say it** (`data/cases.txt`): 6,063 sentences beside the plain orders that are meant. "We have run out of butter" stands beside "Mark the butter as used up" and "Add butter to the shopping list". A new sentence is laid beside the examples word by
  word, with gaps for names, days and sums. When several readings fit, the page decides: only what can be done there is meant.
* **What people look up** (`data/facts.txt`): 376 facts, how they are asked for and how a page says them. "By what time do we have to be out?" is answered by "Leave by 10:00".
* **What people do** (`data/acts.txt`): 416 acts, what people say, what the button may be called, what confirms it, and which buttons look alike but do something else.

`node train/make_cases.cjs`, `make_facts.cjs` and `make_acts.cjs` put them into the extension.

## Conditions, exceptions and yes-or-no questions

"If the kettle is in stock", "every invoice that is not paid", "is Anna online?" are the same thing: a claim about something. `core/truth.js` reads the claim (what it is about, what is said about it, whether it is denied) and judges it by the page. There are
three answers: yes, no, and "the page does not say". Yes and no always come with the words that prove them.

* States have opposites: a page that says "Overdue" answers "is it paid?" with no.
* In a list each row is judged by what it says itself. The act goes to exactly those rows, and rows that do not say it are left alone and named at the end.
* When the answer is not known, nothing is done. Both halves of "if ..., otherwise ..." are never done.
* To find out, the agent may open a row or a page, but it presses nothing that changes something.

When nothing on the website fits, the order is said once more in the words the website itself uses ("bin the draft" becomes "delete the draft"), with a list of related words from WordNet (`core/alike.js`). A word that
only comes near is never enough for something that deletes, sends or pays.

## Where Tsetlin Machines decide

A Tsetlin Machine learns clauses, "this and that and not the other", and lets them vote. What it has learned can be read, checked and deleted, and scoring it costs a few additions.

| File | Decides | Learned from |
|---|---|---|
| `core/rank_model.js` | which control comes next for an order | recorded tasks of people on public websites (Mind2Web, WebChain) |
| `core/agent_model.js` | what kind of step a sentence is; which control carries a name | generated sentences and pages |
| `core/field_model.js` | what a field of a form asks for | generated and public form labels |
| `core/plan_model.js`, `core/long_model.js` | the next move towards a goal, and in long work | a small made-up web, labelled by a teacher program |
| `core/goal_model.js`, `core/talk_model.js`, `core/apply_model.js`, `core/cv_model.js` | what kind of goal, small talk, the next move in an application, the parts of a CV | generated and public texts |
| `core/learn.js` | what you like, from your yes and no | you, on your computer |

For the largest of them, the list that ranks controls, the clauses were found by Tsetlin automata and by growing rules one condition at a time; the votes were then fitted together, so that a sum of votes
is a probability. Everything else in the agent is written by hand: patterns, tables and checks. There is no neural network in the extension. One is kept in `bench/` for comparison.

**Show the reason for each action** (Controls, How it works) prints the clause that decided.

## Acting

**A press only ever reaches the thing it was meant for.** Between the look and the press a page may draw its list anew, or show another thing in the same place. So the agent stands guard at the spot (`core/act.js`): the press gets through only when it lands on the
control that was chosen, in a row that still says the same. Otherwise the page never hears of it, and the agent looks again. Rows are found again by their name, not by their place.

**"Done" is what can be seen afterwards.** A part of the page counts as opened when something has come up under its name. A box counts as moved when it stands where it was asked to stand. A choice counts as made when the field shows it; a list that ignores
script is opened again with the mouse. A form is handed in only after everything the order says about it has gone in.

**The last button can stay with the person.** "Do not send it", "leave the payment to me" and "ask me before you delete anything" are read before the rest of the order (`core/plain.js`, `core/holdwords.js` for the other
languages) and taken out of it. What is left is worked on as usual, and the rule waits where every press has to pass: a button that sends, books, buys or pays is then not pressed, or it is asked about first. It does not depend on the limits.

**The page can be the form for what was asked.** "Ask for a large berth for two adults" on a page called "Ask for a berth" fills in that form: the choice goes into the list, the adults into the counter with its two small buttons, and what the
order does not say comes from Memory. The value goes in with the words of the order, also when it was read in another language.

Clicks and keys go through Chrome's own input (`chrome.debugger`), because many websites ignore events made by a script. After each act the agent waits until the page is quiet, not a fixed time, then
compares: new text, a message, a box that closed, a row that went away, a number that changed. A form that complains is corrected and sent again. A payment, a message or a deletion that was pressed once is not pressed
again by itself, even when the page stays silent; you get a "Please check" instead.

## Getting in

When a page wants a login, `getin.js` uses, in this order: a login saved in Memory for that website, a login through another service you are signed in to, and, if you allow accounts, a new account with a strong password that is
saved in Memory. Codes and links are read from the mailbox that is open in your browser.

## Learned ways

A way is a list of steps in the words of the page: *press "New contact", type the first name into "First name", press "Save"*. `core/shown.js` records it while you show a task, `ways.js` while the agent works. The next time, the parts of the
order that differ are exchanged, and each step is checked against the page before it is taken. If one does not fit, the agent goes back to finding its own way.
