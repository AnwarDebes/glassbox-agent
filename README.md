# Glassbox Agent

A Chrome extension that does tasks in your browser. You write what you want in your own words; it finds the
website, reads the page, clicks, types, fills in forms, and checks the result.

It has no language model, no server and no account. Its decisions come from rules that can be read, many of them
learned by Tsetlin Machines. One decision takes milliseconds. A task on a small page ends in about a second, on a big website in a few seconds, because the website itself has to load.

![The panel beside a page](docs/panel.png)

## Get it

1. Download the zip file from [Releases](https://github.com/AnwarDebes/glassbox-agent/releases/latest) and unpack it.
2. Open `chrome://extensions` and switch on **Developer mode** (top right).
3. Press **Load unpacked** and choose the unpacked folder.
4. Click the icon in the toolbar, or press `Alt+Shift+G`.

It needs Chrome 120 or newer. Edge, Brave and other browsers built on Chromium load it the same way.

## What you can ask for

| | For example |
|---|---|
| Do something on the page | `Add the blue lamp to my cart and go to checkout`, `Turn off all email notifications`, `Rename the group Q3 Review to Q4` |
| Many at once | `Archive every invoice that is not paid`, `Accept everyone except Kofi`, `Add all lamps under $29 to the cart` |
| Only if | `If the kettle is in stock, add it, otherwise add the red mug`, `Click Stop when the timer reaches 10` |
| One of several | `Open the newest invoice`, `Delete the oldest message`, `Reply to the last mail from Anna` |
| Shops and bookings | `Add two tacos, no onion, and a large lemonade`, `Make it three lemonades`, `Two adults for Night Ferry on Wednesday at 20:30, seats D8 and D9`, `The same pizza as last time` |
| Boards, forums, calendars | `Move the posters card to Done and take Ines off it`, `Reply to Anna: that worked, thanks`, `Dentist every second Tuesday at 8, remind me an hour before` |
| Find out | `What does the green lamp cost?`, `Which park had the most visitors in March?`, `¿Cuántas tareas quedan?`, `Wie viel kostet die blaue Lampe?` |
| Look up | `How high is Galdhøpiggen and in which municipality is it?`, `What is the weather in Oslo tomorrow?`, `Convert 100 dollars to Norwegian kroner`, `Show this article in Norwegian` |
| Fill in | `Order a large pizza with bacon for Aiko Tan, phone 555 0142, delivery at 19:30. Tell them to ring the bell twice`, `Fill in the form`, `Fill in the health form: no medicine, I am allergic to peanuts, I do not smoke`, `Create a contact Tom Hale, 555 0199`, `Put lunch with Anna in my calendar tomorrow at noon` |
| Tables, folders, boxes | `Put 42 into B7`, `Open minutes.docx in Documents/2025`, `Move the Weather box below Useful links` |
| Search and choose | `Find a flight from Lima to Quito on 3 May for two`, `Show only hotels with free breakfast under 100 euros`, `Find the cheapest kettle` |
| Get in | `Log in`, `Make an account here`. Codes and links are fetched from your mailbox if you allow it |
| Surveys, one after another | `Continue`, `Keep going until it is finished`, `Keep doing surveys: when one is finished, go to the next one and close the old tab` |
| Go through a list | `Open every lamp, note the price and tell me which one is the cheapest`, `For each ticket, open it, set the priority to Low and save`, `Click Next. Read the title. Repeat 500 times` |
| Later and again | `Every morning at 8, read me the headlines`, `Tell me when this page changes` |

The page you have open comes first. A question about your own things never goes to a search engine. For plain facts it asks Wikidata and Wikipedia, for anything else it searches the web.
It asks for a website only when it cannot tell which one you mean. It works on pages in many languages and understands
orders in them too: 29 were tested with orders, 33 with questions. [The guide](docs/GUIDE.md) shows more.

## You set the limits

Every safety rule is a switch, and you can turn each one off.

* **Ask me first**: nothing happens on a page until you say yes.
* **Careful** (default): it works on its own and asks before it sends, buys, deletes or makes an account.
* **No limits**: it asks nothing at all. It sends, pays, deletes, makes accounts, signs in and accepts terms by itself,
  with everything it finds in its memory. Mistakes are then yours, so use it where a mistake does not hurt.

Between them you can set every kind of act to yes, ask or never, say from which amount on it has to ask, how much it may send in one day,
and which websites it must keep away from. What you say with an order counts in every mode: "but do not send it", "ask me before you pay", in 36 languages.
A website's own check for humans is not solved or got round in any mode: it takes another way, or tells you.

## Memory you can read

What it knows about you is a list in the panel. Forget a line, and it is gone from everything the agent does from
then on. The same holds for what it has learned:

* **Teach it.** Press **Teach**, do the task once yourself, and it can do it alone the next time, with other names and dates.
* **It learns from its own work.** A task that went well is kept as a short list of steps. You can read them, change one, or forget them all.

## How well it works

Measured on public benchmarks that others made, without changing them. The full story, with everything that did not work, is in
[BENCHMARKS.md](docs/BENCHMARKS.md).

| | |
|---|---|
| [MiniWoB++](https://github.com/Farama-Foundation/miniwob-plusplus), 125 kinds of small tasks, five of each | 98.4 % |
| [WebArena-Infinity](https://github.com/web-arena-x/webarena-infinity), 13 whole web apps, easy and medium tasks | 91.5 % |
| the same, hard tasks (260 of 1,100): several acts, or a condition that has to be looked up first | 17.3 % |
| 30 orders on real websites, after the repairs | 30 of 30 |
| Websites it had never met, orders in roundabout everyday words, first try | 13 % |

The lower lines are as important as the first. On work of a kind it knows it is quick and dependable. Long work with conditions is weak. On a new website a plain sentence works much better than a roundabout one, and when it does not find what you mean, it says so.

## How it works

1. **Read the order.** Every word gets a part: the act, the thing, where it is, what it should become. An order in another language is
   turned into English with word lists counted from open texts, while names and what you want typed stay as you wrote them.
2. **Read the page.** All controls, rows, tables, forms and boxes, with the names a person would give them.
3. **Let the page explain the order.** Every control is weighed by how many words of the order it accounts for, by itself or
   through the row, the box and the page it stands in. An act is allowed only when the thing you named is really there; otherwise the agent
   opens what may lead to it, step by step. A learned list of 10,377 rules adds what thousands of recorded browser tasks say about which control comes next.
4. **Act and look.** Real mouse and keyboard input, then a look at what changed. "Done" needs a sign on the page. When there is none, it says so
   under "Please check".

Tsetlin Machines are used where something is learned: which control comes next, which field of a form is which, what kind of request a sentence is, what
to do next in long work, and what you like. Each is a list of clauses such as *the name fits the last word of the order, and it is a button, and it
is not in the menu*. Switch on **Show the rule behind each choice** and the panel shows the one that decided. [HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) goes further.
To teach it something new, see [SKILLS.md](docs/SKILLS.md).

## Privacy

What it knows and what it did stays in your browser. Nothing is sent to the author, there are no statistics, and the agent only visits the websites your task needs.
See [PRIVACY.md](PRIVACY.md).

## Good to know

* It does what the words say, not what they imply. A plain sentence works best.
* An order with a condition it cannot check ("tag the oldest member who has not paid") is not guessed at: it changes nothing and says so. Long work with several such conditions is still its weak side.
* It is new, and it makes mistakes. Read what it did, above all when money or other people are involved.
* Chrome shows a bar that says the browser is being debugged while the agent uses the real mouse and keyboard. That is normal. **Cancel** in that bar stops the task.
* Some websites do not allow automatic use. Whether you may use it there is between you and the website.

## Build it, test it, train it

There is no build step: `extension/` is the extension. Tests need Python 3.11, Node 20 and `pip install playwright numpy` followed by `playwright install chromium`.

```
node tests/intent_test.cjs            # and the other *_test.cjs files
python tests/run_daily.py             # everyday orders on small pages
python tests/run_nolimits.py          # No limits: nothing may ask
python tests/run_web.py --yes         # orders on real websites
python bench/run_public.py --help     # the public benchmarks
python train/train_rank.py            # the rules for "which control comes next"
```

[tests/README.md](tests/README.md) and [train/README.md](train/README.md) list the rest.

## Licence

[MIT](LICENSE), © 2026 Anwar Debes. Parts and word lists by others are named in [THIRD_PARTY.md](THIRD_PARTY.md). To cite it, see [CITATION.cff](CITATION.cff).
