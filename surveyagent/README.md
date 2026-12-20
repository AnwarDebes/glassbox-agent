# Tsetlin survey agent

A browser agent whose every action is chosen by a Tsetlin Machine. It opens a
survey in Chrome, answers the questions as a given persona, and submits it.

**Status: prototype.** Trained on surveys from the generator in this folder
(`surveys.py`) and checked on one hand-written survey. It has not been
measured on surveys from other tools. Use it on surveys you own or are testing.

The trained models are in `models/` (trained on 20 December 2026). To retrain
them, use the commands under Training (about ten minutes on six cores).

## Results

Measured on 20 December 2026 on a 6-core Linux workspace with Google Chrome
159 (headless), after training on 480 teacher surveys plus 324 surveys where
the agent drove and the teacher labelled (228,421 examples).

| | page layouts held out of training | layouts seen in training, new surveys |
|---|---|---|
| surveys completed | 100 / 100 | 100 / 100 |
| completed with every answer as the persona should answer | 100 / 100 | 100 / 100 |
| attention checks passed | 88 / 88 | 90 / 90 |

One survey at a time takes about 1.5 s of agent time (about 22 actions); with
starting Chrome, a run from the interface takes about 4 s. Training the kept
policy (200 clauses per class, T 150, s 4) and its five rivals takes 65 s.

These surveys all come from `surveys.py`, so the numbers say the agent has
learned this generator, including layouts it did not train on. They do not say
how it does elsewhere.

### Hand-written tasks

Three pages written by hand, with other markup, wording and button labels,
run through the interface with two respondents (a positive 34-year-old man,
a negative 58-year-old retired woman). The same person wrote the agent and
these pages, and the first round of runs was used to fix the agent, so this is
a weaker check than a survey from someone else.

| task | respondent 1 | respondent 2 |
|---|---|---|
| `external_test.html`: shop feedback, 3 steps, one-page app | completed, 9 / 10 right | completed, 9 / 10 right |
| `test_onepage.html`: cafe visit, one long table form | completed, 10 / 10 right | completed, 9 / 10 right |
| `test_signup.html`: panel sign-up, 2 steps, ARIA radio chips | completed, 11 / 11 right | completed, 11 / 11 right |

The misses: for "Tell us what we should fix." the agent writes a reason for
its rating instead of a suggestion (the text model matches whole words and
knows "fixing" but not "fix"); and on the cafe form the negative respondent
chose "Poor" where "Awful" was the lowest option. After "awful" was added to
the word list, a rerun of that form with a negative respondent got 10 / 10.

What the first round of these runs found and what was changed: the agent
ticked and un-ticked one checkbox until it gave up when a multi-select had
five or fewer options and no required mark (the generator now varies both);
it ticked an optional newsletter box (opt-in boxes are now left alone); it
typed a job title into "Postcode" (wording added).

## How it works

1. **Eyes** (`EXTRACT_JS` in `agent.py`): a script in the page lists every
   control (radio buttons, checkboxes, dropdown options, text boxes, sliders,
   buttons, links, ARIA widgets) with its label, state and question text.
2. **Features** (`featurize`): each control becomes a set of named Boolean
   features, such as `k:radio`, `g_first_unans` (it belongs to the first
   unanswered question), `pm_match` (the option fits the persona),
   `attn_match` (the question text tells the respondent to pick this option),
   `sent_top` (the most positive option of a scale), `w:next` (a label word).
3. **Policy** (`models/policy.npz`): a two-class Tsetlin Machine (`gbx/tm.py`)
   scores every control; the harness carries out the top-scored one. Then the
   page is read again. Every decision can be printed as the clauses that fired.
4. **Text** (`models/text.npz`): a second Tsetlin Machine reads the question
   and decides what kind of text a box wants (age, postal code, city, name,
   e-mail, household count, birth year, country, job, a reason, an
   improvement, a comment). The text itself comes from the persona; open
   answers come from a small bank of sentences per kind and attitude. The
   Tsetlin Machine does not generate language.
5. **Hands** (`act`): Playwright clicks, selects, types or moves the slider.

The persona matching, the attention-check detector and the sentiment lexicon
are hand-written rules in the featurizer. The Tsetlin Machine learns how to
combine them into actions; it does not learn them.

## Training

A scripted teacher that knows each generated survey's answer key completes
surveys in the browser, and every step becomes a training example (the
teacher's control is the positive, other controls on the page the negatives).
Then the trained agent drives while the teacher labels the states it reaches,
and the model is retrained on both sets. `train` fits several configurations
in parallel and keeps the one that most often ranks the teacher's control
first on held-out surveys. `tm_fast.c` is the epoch loop in C (compiled on
first use; without a C compiler the numpy trainer in `gbx/tm.py` is used).

```
python agent.py collect --n 480            # teacher runs
python agent.py train
python agent.py collect --dagger --n 320   # agent drives, teacher labels
python agent.py train
python agent.py eval --split held --n 100 --detail
```

## Chrome extension

`extension/` is the agent as a Chrome extension (Manifest V3). It opens as a side panel next to the page,
like other assistant extensions, and works on the tab you are looking at. Everything runs inside the
browser: no Python, no server, nothing is sent anywhere.

Install (once): open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked** and
choose the `extension` folder. Pin the icon; clicking it opens the panel.

In the panel:

* **Control** chooses how much it does alone. *Automatic* runs on its own; *Ask me before each action* shows
  every proposed action, outlines it on the page, and waits for **Approve** or **Stop here**.
* **Ask me before it submits** (on by default) pauses even in automatic mode before a button that hands in
  the answers (submit, send, finish, complete, done). Untick it for a fully automatic run.
* While it works, a badge at the top of the page says so ("Tsetlin agent is working · action 7", or "waiting
  for approval", or how it ended), so anyone looking at the page can see that an agent is acting.
* **Show a pointer on the page** (on by default): a drawn pointer glides to each control just before the
  agent uses it, labelled "click", "type" or "set". It is a picture for the person watching. It sends no
  mouse events, so the page cannot tell it is there.
* **Save report of this run** downloads a page listing every action with the time, the question, the answer
  and the clause that chose it, plus the respondent and how the run ended.
* **Answer this page** runs until the survey is finished.
* **One step** does a single action; **What next?** shows the next action without doing it.
* **Stop** halts a run.
* **Respondent** sets who is answering (saved between sessions).
* Each action is listed with the question, the answer and the clause that chose it.

How it is built:

| file | what it does |
|---|---|
| `core/page.js` | reads the page: finds the controls, groups options into questions, finds labels. Shared with `agent.py` |
| `core/features.js` | turns each control into named facts. A port of `featurize()` in `agent.py` |
| `core/tm.js` | Tsetlin Machine inference over the exported clauses |
| `core/model.js` | the trained clauses, written by `python export_model.py` |
| `core/step.js` | one step: read, score, act |
| `core/overlay.js` | the badge and the pointer shown on the page while the agent works |
| `sidepanel.*`, `background.js` | the panel and its loop |

The page reader handles: named radio and checkbox groups; options that share no name (grouped by table
row, ARIA radiogroup or common container); rating grids, with the column header as the answer and the row
header as the question; inputs hidden behind a graphic (it acts on the real input); ARIA radio, checkbox
and switch widgets; star ratings; dropdowns; text boxes; sliders; surveys inside an iframe. It leaves out
site navigation, headers, footers, search boxes, and anything outside the form that holds the questions.

After retraining, run `python export_model.py` to refresh `core/model.js`.

### Tests of the extension (20 December 2026, Windows 11)

| test | result |
|---|---|
| `tests/run_js.py generated --n 60`: the in-browser core on graded generated surveys | 60 / 60 completed with every answer right (964 answers, 45 attention checks) |
| same run, features compared with `agent.py` control by control | 23,822 / 23,822 identical |
| `tests/run_extension.py --n 12`: the extension loaded in Chromium and driven through its panel | 12 / 12 completed with every answer right (189 answers) |
| the three hand-written pages, through the panel | all completed |
| JotForm "Customer Service Satisfaction Survey" template preview (rating grids, star rating, scale, text) | completed, 21 or 22 actions, reached "Thank You!"; it failed outright before the new page reader |
| SurveyJS NPS demo | completed in 6 actions; no longer types into the site's search box or clicks site menus |

Not tested: the side panel opened by hand in Google Chrome (the automated test opens the panel page in a
tab of Playwright's Chromium, because Chrome does not allow loading an extension from the command line).

## Use

```
python agent.py demo --seed 5                  # watch one generated survey in Chrome (Python side)
python agent.py serve                          # only the test survey server
python agent.py run --url URL --headed         # any survey address, without the extension
```

A persona file overrides any of: `age`, `gender`, `country`, `employment`
(`full`, `part`, `self`, `student`, `retired`, `unemployed`), `education`
(`primary`, `high`, `bachelor`, `master`, `phd`), `children`, `car`,
`household`, `interests`, `devices`, `disposition` (`pos`, `neu`, `neg`),
`zip`, `city`, `name`, `email`.

Set `GBX_CHANNEL=` (empty) to use Playwright's own Chromium instead of Google
Chrome.

## Limits

* English only.
* No ranking or drag-and-drop questions, date pickers, file uploads, CAPTCHAs
  or logins.
* Cookie banners and pop-ups are not handled.
* On a question the persona rules do not cover, the choice is whatever the
  learned clauses favour, which may be arbitrary.
