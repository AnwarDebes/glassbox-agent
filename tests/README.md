# Tests

Two kinds: `*_test.cjs` run in Node in a second, `run_*.py` load the real extension into Chromium and look at what the pages received, not at what the agent says.
All pages are made up and stay on your computer; the browser is started so that it reaches no other host. The two exceptions, `run_live.py` and `run_web.py`, do nothing without `--yes`.

```
pip install playwright && playwright install chromium
node tests/intent_test.cjs
python tests/run_daily.py
```

Most runners take a part of a name to run only those cases, and `-v` to show what the agent did.

| File | What it checks |
|---|---|
| `run_daily.py` | 601 everyday orders on small pages that show nothing of what they do: mail, feed, shop, tickets, settings, calendar, hotels, flights, calculators, sliders, boards, sheets, folders, a city's park pages, a dashboard with boxes, a price that moves, a German page. A check that starts with `==` wants exactly that answer |
| `run_kinds.py` | 411 orders for whole small websites that were built by people who had never seen the agent: a bank, a board, a calendar, a cinema, a clinic, food in Spanish and in English, a forum, a house, a player and more (`kinds/`) |
| `run_many.py` | the same few tasks said in 74 ways |
| `run_random.py` | random surveys: other looks, kinds of questions and wordings every time, on a server that refuses a page with an answer missing. Counts how many are complete and how many facts about the person were answered wrongly; `paid` lets a person answer what nobody has told |
| `run_card.py` | surveys that pay, answered by a person in the panel: one press for each choice, and it goes on by itself |
| `run_rounds.py` | 25 ways through surveys: page after page to the end, and from one survey to the next with each finished tab closed |
| `run_world.py` | one small app and the same eight orders in 29 languages, page and order in the same language |
| `run_town.py` | a town of practice websites: the task finds the right one by itself, compares shops, collects jobs from two boards, signs in, makes an account, takes the code from the mailbox |
| `run_several.py` | one of several: the cheapest, the oldest, the second, the one with the attachment |
| `run_show.py` | learning by being shown once, and from its own work |
| `run_nolimits.py` | with "No limits" nothing may ask, wait or stop |
| `run_limits.py` | every limit, on and off, and forms of every kind |
| `run_agent.py` | the panel, the questions, several tasks at once |
| `run_service.py` | working alone: plans, restarts, a worker that Chrome puts to sleep |
| `run_reading.py` | forms and advertisements written by somebody else |
| `run_live.py` | real websites, reading only. It leaves your computer, so it runs only when you start it with `--yes` |
| `run_web.py` | orders on real websites: shops and forms that were made for practice, Wikipedia, GitHub, the weather, a university (`web/orders.txt`). Only reading and practice pages. Facts change, so a line can need a new answer |
| `intent_test.cjs`, `talk_test.cjs`, `plain_test.cjs`, `when_test.cjs`, `address_test.cjs` | how sentences are understood |
| `canon_test.cjs` | what somebody has told about themselves is found again in other words, in other languages and with other choices, and questions that look alike but mean something else are left alone |
| `say_test.cjs` | the readers for handwork, sheets, letters, tools, amounts, moments, free times, terminals, folders, filters and the form of an answer, what saved pages answer, and sentences these readers must leave alone (`say/*.txt`) |
| `phrases_test.cjs` | what people say in a shop, in a forum, to a player, to a bank, and plain talk that means an order; shop orders in nine languages |
| `tally_test.cjs` | questions about whole lists |
| `truth_test.cjs` | conditions, exceptions and yes-or-no questions: how they are read, and what saved pages answer |
| `papers_test.cjs`, `dates_test.cjs` | a CV and a letter in ten languages, dates and short answers the way each form wants them |
| `bridge_test.cjs`, `world_test.cjs` | orders, questions (`world/ask.txt`), conditions (`world/logic.txt`), labels, money and dates in many languages |
| `ways_test.cjs`, `learn_test.cjs`, `limits_test.cjs`, `globals_test.cjs` | learned ways, learned taste, the table of limits, names that clash |

`rig.py` starts the browser. `TSETLIN_EXT=<folder>` tests another copy of the extension. `TSETLIN_HOST=www.example.org` serves the practice pages under a name of the open web: the agent then has to find out by itself that the open page is meant, as on a real website.
