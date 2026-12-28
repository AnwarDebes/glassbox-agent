# Training

Nothing here is needed to use the agent: the results are in `extension/`. Python 3.11, numpy and a C compiler are enough; no GPU.

| Step | Makes |
|---|---|
| `python train/get_texts.py`, `get_more.py`, `get_names.py` | fetches open texts into `data/` (Chromium, Android, MASSIVE, Wikidata and others, see THIRD_PARTY.md) |
| `python train/make_world.py` | `core/world_words.js`: 232 ideas (search, delete, first name ...) in 68 languages, from Chromium's translations and `world_words.txt` |
| `python train/make_bridge.py` | `core/bridge_words.js`: the hand-written word table `bridge_words.txt` for ten languages, and how people ask in 35 (`question_words.txt`) |
| `node train/make_lexicon.cjs` | `data/words/*.txt`: a word book for each of 70 languages, counted out of the texts |
| `python train/make_alike.py` | `data/alike.txt`: words of nearly the same meaning, from Open English WordNet |
| `node train/gen_data.cjs`, then `python train/train_agent.py` | `core/agent_model.js`: what kind of step a sentence is, which control carries a name |
| `node train/gen_goals.cjs`, `python train/train_plan.py`, `python train/train_long.py` | `core/plan_model.js`, `core/goal_model.js`, `core/long_model.js`: the planners |
| `node train/gen_cv.cjs`, `gen_talk.cjs`, `gen_fields.cjs`, `gen_apply.cjs`, then `python train/train_small.py` | the small readers for CVs, talk, form fields and applications |
| `node train/m2w_cands.cjs`, then `python train/train_rank.py` | `core/rank_model.js`: which control comes next, from recorded tasks of people (Mind2Web). `--test` measures it on websites it has not seen, `node train/rank/measure.cjs LIST FOLDER` measures a finished list. Needs a processor with AVX-512 |

`tm.py` is the Tsetlin Machine in numpy, `tm_fast.c` the same in C; both give the same clauses. `tm_fast.c` is compiled by itself into `data/` when a compiler is found.

The lists that ship were trained with a stronger setting than the scripts' default: automata were trained against the strongest wrong class, their clauses were pooled, the useful ones chosen, and the votes fitted together.
