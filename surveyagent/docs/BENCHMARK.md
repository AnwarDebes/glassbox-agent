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

Median time per task: 621 ms (Tsetlin), 721 ms (neural), page loads included. The neural agent's time
includes loading its weights (about 0.7 MB) into each page; per decision the network is the faster of the two (table below).

## Reaching goals: the planner

The planner (`extension/core/planner.js`) turns a goal into actions. After every action the situation is written as
yes/no facts and the model picks one of 19 next actions. Both models learned from the same situations, labelled by a
hand-written teacher, in a small made-up web (`train/plan_world.cjs`) where pages load slowly, fail, lack the thing looked
for, or show a cookie or robot question. 15769 situations were kept out of training.

| | Tsetlin Machine | Neural network | The teacher |
|---|---|---|---|
| Right next action in unseen situations | 99.78% | 99.91% | 100% |
| Goals reached, nothing goes wrong (2000 goals) | 96.5% | 96.4% | 96.4% |
| Goals reached, some trouble (2000 goals) | 80.9% | 80.7% | 80.7% |
| Goals reached, a lot of trouble (2000 goals) | 68.2% | 68.2% | 68.2% |
| Ran in circles, a lot of trouble | 0.0% | 0.0% | 0.0% |
| Size | 2626 clauses | 3091 weights | |
| Can show why it chose an action | yes: the clause that fired | no | |

This is the kind of decision a Tsetlin Machine is well suited to: few facts, clear conditions, and a rule to read for every
choice. The network is as accurate, so the gain is that the choices can be read, not that they are better. Not every goal can be reached: some of the
made-up sites have no such channel or never load, and there stopping is right. The teacher sets the ceiling for both.

## Long chains

Work that goes on for thousands of actions is led by a second planner (`extension/core/longplan.js`). One request, “for each product on
all pages, open it and read the price”, was run in the real browser on a local catalogue of 2500 products (`bench/run_long.py`).
62 product pages failed at first, 10 were gone for good, others were slow or showed a pop-up, one list page failed twice, and the
panel was closed part of the way through, as in a crash, and told to continue.

| | Tsetlin agent |
|---|---|
| Actions on pages / decisions by the planner | 5285 / 5590 |
| Time | 8.3 minutes |
| Products noted, of 2490 that exist | 2490 |
| Missing / noted twice / wrong price | 0 / 0 / 0 |
| Left out because they were gone | 10 of 10 |
| Panel closed and work continued after | 1004 notes |

The neural network was not run through this one. In the made-up world both models were:

| | Tsetlin Machine | Neural network | The teacher |
|---|---|---|---|
| Right next action in 502 unseen situations | 99.2% | 99.6% | 100% |
| 1000 short chains finished (longest 113 actions) | 100.0% | 100.0% | 100.0% |
| 60 long chains finished (longest 4979 actions) | 100.0% | 100.0% | 100.0% |

In a chain of thousands a wrong choice now and then is certain, so a choice that cannot be carried out is refused and the teacher's
rule is used for that one step; the log says when. The chain holds because of both: the model and the check around it.

## Recognising the goal

A request that no fixed pattern and no instruction fits goes to the goal model: newest video, play, find out, get something,
or no goal. Trained on phrase templates; measured on 30 sentences written by hand (`train/gen_goals.cjs`). Both models
see the same features. The agent acts only when the model is sure enough, and otherwise says it did not understand.

| | Tsetlin Machine | Neural network |
|---|---|---|
| Right goal | 90.0% | 83.3% |
| Sure enough to act, of 24 requests with a goal | 21, 20 of them right | 18, 18 of them right |

What made the difference was the kind of input. On raw words and word pairs alone, an earlier set of 40 sentences gave 60% for the
Tsetlin Machine and 82.5% for the network. With facts added (“asks for something new”, “names music”, “wants to know”) the Tsetlin
Machine reached 95% on those same 40, which had by then guided the choice of facts and settings, and the figures above on the new ones.
With 30 sentences, one sentence is 3 points, and four Tsetlin settings were tried against one for the network: read this as
“at least level”, not as a proven lead.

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
| One intent decision in the browser | 0.075 ms | 0.012 ms |
| Ranking a page of 40 controls | 0.446 ms | 0.067 ms |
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
