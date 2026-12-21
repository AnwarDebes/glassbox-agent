# Benchmark: Tsetlin agent against a small neural network agent

Run on 2026-12-21 with `python bench/run_bench.py` (chromium, Windows 11). Written by that script; do not edit by hand.

Both agents are the same extension: same engine, same page reader, same yes/no features, same training examples.
The only difference is the model that decides. The Tsetlin agent uses two Tsetlin Machines (clause lists);
the neural agent uses two networks with one hidden layer (48 and 32 units). The benchmark is small on purpose: it
shows whether a rule-based learner gives up accuracy for being readable, not how either does on the open web.

## 1. Tasks in a real browser

45 tasks on the local test site in `bench/site` (a shop with a login, forms, a table, tabs and a cookie banner).
Each task is an instruction written by hand, run through the loaded extension with permissions bypassed and the
fast pace, and checked against what the site recorded. A task counts only if the end state is exactly right.

| Group | Tasks | Tsetlin agent | Neural agent |
|---|---|---|---|
| Click and navigate | 14 | 14 | 14 |
| Type | 5 | 5 | 5 |
| Forms | 6 | 6 | 6 |
| Log in | 5 | 5 | 5 |
| Tabs and history | 6 | 6 | 6 |
| Read, wait, scroll, keys | 7 | 7 | 7 |
| Standing rules | 2 | 2 | 2 |
| **All** | **45** | **45 (100.0%)** | **45 (100.0%)** |

Median time per task: 184 ms (Tsetlin), 319 ms (neural), page loads included. The neural agent's time
includes loading its weights (about 0.7 MB) into each page; per decision the network is the faster of the two (table below).

## 2. Held-out accuracy of the models

Measured by `train/train_agent.py` on generated data the models did not train on: sentences from phrase templates
and words kept out of training, and pages built from a different vocabulary with more look-alike controls.

| | Tsetlin Machine | Neural network |
|---|---|---|
| Intent: kind of step, 46 classes, 2219 held-out sentences | 75.3% | 89.8% |
| The same sentences through the whole reader (model, then grammar): right kind of step | 84.5% | 95.0% |
| … of the rest: said “not understood” / did a wrong kind of step | 241 / 161 | 100 / 69 |
| Grounding: right control on 1500 held-out pages | 98.6% | 98.7% |
| Size, intent | 6046 clauses, 6456 literals | 106942 weights |
| Size, grounding | 375 clauses, 2197 literals | 2658 weights |
| Training time, intent / grounding | 159.4 s / 13.8 s | 8.4 s / 1.6 s |
| One intent decision in the browser | 0.136 ms | 0.016 ms |
| Ranking a page of 40 controls | 0.786 ms | 0.052 ms |
| Can show why it decided | yes: the clause that fired | no |

## 3. How to read this

* The intent model alone is clearly weaker than the network on unseen phrasings: its clauses are short votes on
  single words and word pairs, and it has less to go on when the words change. Feature dropout during training
  (30% of a sentence's features removed, for both learners) narrows the gap but does not close it.
* Both models imitate the same teacher (the hand-written choice rule in `core/ground.js`) and the same sentence
  templates, so neither can be better than that teacher on its own data. The comparison is about which learner
  copies it more faithfully, at what size, and whether its decisions can be inspected.
* The 45 tasks were also the development set: when a task failed, the cause was fixed in what both agents share
  (the engine, the grammar, the training generator), never for one model. So the task table shows that both
  models are good enough for this site, and little about which is better. The held-out table is the fairer view.
* The test site was written for this benchmark. It is not MiniWoB++ or any public suite, and no result here
  says anything about live websites.
* One run, no repeats: differences of one or two tasks are within what a rerun could change.
