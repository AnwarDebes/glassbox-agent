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

Median time per task: 235 ms (Tsetlin), 432 ms (neural), page loads included. The neural agent's time
includes loading its weights (about 0.7 MB) into each page; per decision the network is the faster of the two (table below).

## 2. Held-out accuracy of the models

Measured by `train/train_agent.py` on generated data the models did not train on: sentences from phrase templates
and words kept out of training, and pages built from a different vocabulary with more look-alike controls.

| | Tsetlin Machine | Neural network |
|---|---|---|
| Intent: kind of step, 46 classes, 2219 held-out sentences | 90.5% | 97.9% |
| The same sentences through the whole reader (model, then grammar): right kind of step | 94.2% | 98.1% |
| … of the rest: said “not understood” / did a wrong kind of step | 47 / 128 | 47 / 43 |
| Grounding: right control on 1500 held-out pages | 98.6% | 98.7% |
| Size, intent | 4507 clauses, 5183 literals | 109102 weights |
| Size, grounding | 375 clauses, 2197 literals | 2658 weights |
| Training time, intent / grounding | 46.6 s / 13.8 s | 8.3 s / 1.5 s |
| One intent decision in the browser | 0.182 ms | 0.023 ms |
| Ranking a page of 40 controls | 0.894 ms | 0.066 ms |
| Can show why it decided | yes: the clause that fired | no |

## 3. What was tried to close the gap in understanding

Measured on the held-out sentences, intent model alone, 21 December 2026 (single runs, about one point of noise):

| Change | Tsetlin | Network |
|---|---|---|
| Words, word pairs and first words only (version 2.0.0) | 77.8% | 89.3% |
| **Adding a frames view: which kinds of step the grammar can read from the sentence (kept)** | **91.3%** | **96.4%** |
| Composite of specialist machines, one per view (words, pairs, frames), votes scaled and added | 89.5% | |
| Composite of four machines with different specificity and threshold, all views | 91.4% (best single member 92.1%) | |
| Coalesced Tsetlin Machine, 1500 shared clauses with signed weights per class | 78.5%, eight minutes to train | |
| Skip pairs (a stand-in for convolution windows over the words) | no measurable change | |
| Word pieces (character trigrams) | 76.5% | 86.0% |

Only the frames view helped, and it helped both learners. The mixtures and the coalesced machine did not beat one
ordinary Tsetlin Machine that sees every view, so they are not in the extension; the coalesced trainer is kept in
`tm_fast.c` and `train/train_agent.py` (`Coalesced`) for further work. The Tsetlin settings were chosen by looking at
these same held-out sentences and the network's were not tuned, so the Tsetlin numbers are, if anything, optimistic.

## 4. How to read this

* The intent model alone is still behind the network on unseen phrasings: its clauses are short votes on single
  facts, and it has less to go on when the words change. The frames view and feature dropout (30% of a sentence's
  features removed in training, for both learners) narrow the gap; they do not close it.
* Both models imitate the same teacher (the hand-written choice rule in `core/ground.js`) and the same sentence
  templates, so neither can be better than that teacher on its own data. The comparison is about which learner
  copies it more faithfully, at what size, and whether its decisions can be inspected.
* The 45 tasks were also the development set: when a task failed, the cause was fixed in what both agents share
  (the engine, the grammar, the training generator), never for one model. So the task table shows that both
  models are good enough for this site, and little about which is better. The held-out table is the fairer view.
* The test site was written for this benchmark. It is not MiniWoB++ or any public suite, and no result here
  says anything about live websites.
* One run, no repeats: differences of one or two tasks are within what a rerun could change.
