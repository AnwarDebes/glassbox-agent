# Benchmarks

Measured on one laptop (Intel i7-1165G7, 32 GB, no graphics card in use) on 28 December 2026 with version 5.0.0, unless another version is named (5.0.1 changed how a page in another language and a phone number are found, nothing the benchmarks touch; the 30 real websites below were run with 5.0.1). No language model was asked at any point.
The short version: it is quick and dependable at work of a kind it knows, and weak at orders in roundabout language on websites it has never met.

## Whole tasks, benchmarks made by others

| Benchmark | What a task is | Tasks | Solved | Time for a solved task (median) |
|---|---|---|---|---|
| [MiniWoB++](https://github.com/Farama-Foundation/miniwob-plusplus), the 125 tasks of BrowserGym's board, seeds 0 to 4 | one small page: forms, lists, drawing, dragging, a mailbox, a terminal | 625 | **98.4 %** | 0.9 s |
| [WebArena-Infinity](https://github.com/web-arena-x/webarena-infinity), easy and medium | one of 13 whole web apps: mail, issues, payments, invoices, health records, design | 520 | **91.5 %** | 3.8 s |
| the same, hard: the first 20 tasks of each app, 260 of the 1,100 | several acts, or a condition that has to be looked up first | 260 | **17.3 %** | 6.4 s |

What others report, to give the numbers a place. They were measured by other people with other programs around the model, so read them as a rough scale, not as a race:

| | MiniWoB++ (125 tasks) | WebArena-Infinity |
|---|---|---|
| Glassbox Agent, rules only | 98.4 % | 91.5 % (easy and medium), 17.3 % (260 of the hard ones) |
| Large language models as agents | 56.6 to 74.9 % ([BrowserGym board](https://huggingface.co/spaces/ServiceNow/browsergym-leaderboard), read 24 December 2026) | 45.9 to 69.3 % over all levels, hard at best 54.2 % ([its page](https://web-arena-x.github.io/webarena-infinity/)) |

### How to read them

* **MiniWoB++ and the easy and medium tasks of WebArena-Infinity were used while building.** Their pages, and runs with other seeds, showed what was missing. So they say how much of such work the agent can do now, not how it does on work it
  has never met. A language model on those boards had not been tuned on them. The hard tasks were run for the first time on the day of the release, so they are the fairer measure. In that first run too many tasks were called finished that were not; the causes were repaired (three of the tasks were looked at for it), and then the 260 were run once.
* The agent gets the sentence of the benchmark and the open page, nothing else, and works under "No limits", because nobody is there to answer.
* A MiniWoB++ task counts when the page gives a reward above 0, as on BrowserGym's board. The time limit of ten seconds that the original has is off there and here. Where the sentence on the page holds a sample of a colour or a small picture instead of
  a word, that part stays visible, because it cannot be said in words.
* A WebArena-Infinity task counts when the check of the benchmark passes at the end. 9 of the 520 easy and medium tasks pass before anything was done; they are in the number, as in the benchmark's own rule. The clock of the pages is set to 6 March 2026, the week the apps were written for.
* Of the 44 easy and medium tasks it did not solve, none was called finished without a remark. Of the 215 hard tasks it did not solve, it said so in 130, ran out of time in 33, and called 52 finished although something was missing. So after long work with several conditions, look at what it did.
* A solved check is not the whole story. An agent can also do harm on the way: change another row, overwrite a text. The logs of the runs were read for this, and most rules that forbid an act come from there. See [How it works](HOW-IT-WORKS.md).

`python bench/run_public.py` repeats these runs.

## Websites nobody had shown it

Public benchmarks have fixed pages, and an agent that is built with them in sight gets better at them. So testers who had never seen the agent built websites of kinds it had never met, wrote down what people would ask there **before** they ran anything, and
then tried it.

| First contact, nothing repaired yet | Orders | Right |
|---|---|---|
| in the words people really use ("we have run out of butter", "can you make sure I am not disturbed tonight") | 791 | 100 (13 %) |
| the same kind of wish, said plainly ("add butter to the shopping list") | 280 | 51 (18 %) |

This is the weak side of an agent without a language model, and the number that matters most for what comes next. After each round what was missing was added as general rules, and the websites of the earlier rounds became tests (`tests/kinds/`, `tests/skills/`).

## Real websites

`python tests/run_web.py --yes` runs 30 orders on real websites: shops and forms that were made for practice, to-do lists, Wikipedia, GitHub, Hacker News, a university, the weather. The orders came up while the agent was shown to its author live. At first contact 10 of 36 came out right. Every
failure was traced to a general cause and repaired; the last run did **30 of 30**, half of them within 4.5 s, loading included.

## Which control comes next

[Mind2Web](https://osu-nlp-group.github.io/Mind2Web/) recorded what people did on real websites. The question for each step is: which of the hundreds of controls comes next? "Element accuracy" is the share of steps with the right answer, given the right steps before it.

| | New tasks | New websites | New kinds of website |
|---|---|---|---|
| 12,206 readable rules, trained on the training part only | **42.4 %** | **37.8 %** | **39.7 %** |
| DeBERTa, 86 million weights ([paper](https://arxiv.org/abs/2306.06070)) | 26.8 % | 21.6 % | 24.5 % |
| GPT-4 in 2023, 50 tasks each (same paper) | 41.6 % | 35.8 % | 37.1 % |
| Flan-T5-base, 250 million weights (same paper) | 43.6 % | 32.1 % | 33.9 % |
| Flan-T5-large, 780 million weights (same paper) | 53.4 % | 39.2 % | 39.7 % |
| Flan-T5-XL, 3 billion weights (same paper) | 55.1 % | 42.0 % | 42.1 % |

So a list of rules that a person can read is about where GPT-4 stood in 2023. On tasks from known websites the trained language models are ahead; on websites nobody has seen before, the rules are close to a model with 780 million weights. Choosing every step of
a whole recorded task right is rare for all of them (1 to 3 % here). A page takes the rules 4 to 7 milliseconds (median). The clauses were grown one condition at a time and their votes fitted by gradient descent; a list from Tsetlin automata alone came close with more clauses. The list is in
`bench/mind2web/rank_m2w.js`, and `node train/rank/measure.cjs` repeats the measurement when you have the data. In the agent this list is one vote among several: what the words of the order say about the page counts more.

The list that is shipped was then trained on all recordings. It has 10,377 rules over 257 facts and is `extension/core/rank_model.js`. No number is given for it, because it has seen the test parts.

## Its own tests

These were written together with the agent, so they show that things keep working, not how good it is on something new.

| Test | What | Result |
|---|---|---|
| `run_daily.py` | everyday orders on small pages | 601 of 601 |
| `run_kinds.py` | ten websites of the testers, after the repairs | 411 of 411 |
| `run_skills.py` | more of them, for the skills | 929 of 936 |
| `run_world.py` | one small app and the same eight orders in 29 languages | 232 of 232 |
| `run_many.py` | the same few wishes said in 74 ways | 74 of 74 |
| `run_town.py` | finding the website, signing in, making an account, codes by mail | 40 of 40 |
| `run_nolimits.py` | "No limits": never asks, never waits | 46 of 46 |
| `run_limits.py` | every limit, switched on and off | 100 of 100 |

## A Tsetlin Machine and a neural network in the same place

`bench/run_bench.py` swaps the clause lists for small neural networks with one hidden layer, trained on the same data, and leaves everything else as it is. Measured with version 4.0.0 on 21 December 2026:

| | Tsetlin Machine | Neural network |
|---|---|---|
| 45 tasks on a test shop in a real browser | 45 | 45 |
| What a sentence asks for, 46 kinds, 2,219 sentences kept out of training | 94.2 % | 98.1 % |
| The right control on 1,500 pages kept out of training | 98.6 % | 98.7 % |
| The right next step towards a goal, situations kept out of training | 99.78 % | 99.91 % |
| One decision about a sentence | 0.075 ms | 0.012 ms |
| Can show why | yes, the clause that decided | no |

The network is as accurate or a little better, and faster. What the clauses give is a reason for every choice that a person can read and check.

## Long work

`bench/run_long.py`: one sentence, "for each product on all pages, open it and read the price", on a catalogue of 2,500 products. 62 pages failed at first, 10 were gone for good, and the program was killed part of the way through. Version 4.0.0 noted all 2,490 products that exist, none twice and none with a
wrong price, in 5,285 actions and 8.3 minutes.

## Speed

| | |
|---|---|
| One look at a small page | 5 to 40 ms |
| One look at a news website, a video website | 80 ms, 370 ms |
| One look at the article "Oslo" in Wikipedia (13,500 elements, 2,000 controls) | about 1 s |
| Which of the controls fits the order | 1 to 10 ms |
| A whole everyday order on a small page, loading included (median of `run_daily.py`) | 0.8 s |
| A whole order on a real website, loading included (median of `run_web.py`) | 4.5 s |

## What it cannot do

* Read what only a picture shows, or work in programs that paint everything on one canvas.
* Fill gaps that need knowledge of the world: "the actor who plays the captain" is not found unless a page says it.
* Follow long texts with many conditions reliably. The hard tasks above show it.
* Understand everything people say in a roundabout way. A plain sentence works best.
* Write longer texts of its own. It fills templates for letters and messages.
