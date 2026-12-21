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

### Version 1.3.0 (21 December 2026)

Version 1.2.0 was run on four public SurveyJS demo surveys and finished none of them. The causes were in
the page reader and the acting step, not in the model, which is unchanged. What changed:

* Error detection matches class words. Before, the letters "err" inside `sjs-theme-overrides` made every
  SurveyJS page look like an error page, and a thank-you page was reported as an error stop.
* Date, time, month, week and number fields get a value in the form the field demands; a date asked for
  in a plain box follows its `dd/mm/yyyy` hint.
* A survey that keeps one address for all its pages no longer trips the "same action four times" stop
  on its fourth "Next": the memory of past actions is kept per page of questions.
* Guards around the model's choice (shown in the log as "Guard: …"): a required question is answered
  before a forward button is pressed; a field tried twice is left alone; an open drop-down list gets a choice.
* Drop-downs built from ARIA combobox and listbox parts, star ratings drawn as pictures, and a table with
  a whole star scale in each cell are read and answered.
* Inputs in a hidden step of a form are no longer offered.
* A field asking for an identity or payment number is never typed into; the run stops there if the page demands it.

| test (21 December 2026, Windows 11) | result |
|---|---|
| `tests/run_js.py generated --n 40` | 40 / 40 completed with every answer right (628 answers, 29 attention checks); features identical to `agent.py` on 15,443 / 15,443 controls |
| `tests/run_extension.py --n 6` | 6 / 6 completed with every answer right (88 answers); three hand-written pages finished; the three monitoring checks PASS |
| `tests/run_widgets.py` on `test_widgets.html` | 13 / 13 checks PASS |
| `node tests/mobrog_verification.cjs` | PASS |
| Ten SurveyJS demo forms through the extension panel (NPS, Leicester cough, restaurant feedback, patient feedback, pain assessment, 360-degree review, conference registration, issue report, hotel booking, COVID-19 screening) | nine reached the completion page; the COVID-19 form stopped as designed at its required "Social Security number" field. With 1.2.0 the four that were tried all failed. |

Completion here means the form accepted the answers and showed its thank-you page. It does not mean every
answer was sensible: text for questions outside the twelve known kinds was often wrong ("Check amount" and
"State" received the postal code), the tag box "extras" on the hotel form was left empty, and nobody
graded these answers. JotForm was not re-run on 1.3.0.

Not tested: the side panel opened by hand in Google Chrome (the automated test opens the panel page in a
tab of Playwright's Chromium, because Chrome does not allow loading an extension from the command line).

### Version 1.4.0 (21 December 2026)

Fixes for the findings of the 1.3.0 test, and instructions that the agent carries out as rules.

**Instructions.** The side panel has an Instructions box. What is written there is split into sentences and each
sentence becomes one rule, shown under the box with the clause it was read as. A rule can be switched off. A
sentence that is not understood is marked as such and is not used; nothing is guessed. `core/rules.js` does the
splitting without any model; `core/step.js` applies the rules inside the page.

| Write | Rule |
|---|---|
| `For gender, choose Mann` / `My age is 25` / `Type 0150 in the postcode field` | IF question has … THEN answer … |
| `Always choose Vet ikke` | IF an option says … THEN choose it |
| `Never click Avbryt` | NEVER use what says … |
| `Skip questions about income` | IF question has … THEN leave it unanswered |
| `Click "Godta alle"` | IF a button says … THEN click it, once per page |
| `Stop if the page says payment` | IF page says … THEN stop |
| `Go to example.com/survey` / `Go back` / `Reload` / `Scroll down` / `Wait 2 seconds` | done once, in order, when a run starts |

A rule decides over the Tsetlin Machine for the question it names, and the log marks those actions with
`YOUR RULE`. Rules stay inside the same limits as the model: a human-verification page ends the run before
any rule is read, identity and payment fields are never typed into, and the approval before submitting still applies.

**Fixes.**

* Welcome pages: `Neste`, `>>`, and buttons that are only an icon are used to go on. An icon button is named
  from its picture or its markup; a page whose only button has no name at all uses that button.
* Profile answers: Norwegian gender and age questions follow the respondent (`Mann`/`Kvinne`, `alder`,
  `hvor gammel`). Before a forward button is pressed, a gender or age that contradicts the profile is corrected.
* Free text: a question that asks what to fix or improve gets an improvement suggestion.
* Stale state: the header follows the page the tab is on. An approval question is withdrawn when the page under
  it changes, and the run stops if the tab leaves for a page the agent cannot read. A page that is still
  loading is waited for before the run is called unconfirmed.
* Log: a new run no longer clears the log. Runs, page changes and every stop reason are listed, kept when the
  panel is reopened, and included in the report, until "Clear log" is pressed.
* Norwegian completion messages ("Takk for at du deltok") are recognised.

Tests added: `python tests/run_regression.py` (17 checks on the pages in `tests/pages/`),
`python tests/run_panel.py` (11 checks through the loaded extension) and `node tests/rules_test.cjs`.
On 21 December 2026 these passed, together with the earlier ones: generated surveys 40/40 with every answer
right and feature parity 15443/15443 (`run_js.py generated`), 12/12 through the panel (`run_extension.py`),
and the widget and verification tests. Not re-run on 1.4.0: the public SurveyJS and JotForm pages, and no
live third-party survey was used.

### Version 2.0.0 (21 December 2026): a general browser agent

The extension is now "Tsetlin Agent". It carries out instructions written in plain words in the browser, in one
tab or several at once; the survey answerer of the sections above is one of its skills (`Fill in the form`,
`Answer the survey`). `docs/AGENT.md` is the guide to this version. In short:

* **Instructions become steps.** A Tsetlin Machine classifies each sentence into one of 45 kinds of step (open,
  click, type, select, switch tab, read, log in, remember, ...) and a grammar reads the details. The plan is shown,
  with the clause behind each step, before anything runs. What is not understood is marked and skipped.
* **Steps find their control.** A second Tsetlin Machine ranks every control on the page for the step, from
  facts such as "its name is exactly the words asked for" or "it is next to what was named".
* **Tasks.** Several can run at once, each in its own tab. A card per task shows progress, every action with
  its rule, what was read, and any approval it is waiting for. Paces: Fast (default), Human (pointer, letter-by-letter
  typing, pauses, for watching) and Step.
* **Browser awareness.** Tabs and windows can be opened, switched to by name, closed, duplicated, pinned and
  listed; links that open new tabs are followed; the Browser view shows all tabs and what the agent sees on a page.
* **Permissions.** Seven kinds of action, each Allow / Ask me / Never, with the presets "Ask before every
  action", "Ask for sensitive actions" (default) and "Bypass permissions".
* **Memory.** Facts about the person (including logins, bound to their site) and standing rules are lines in
  the Memory tab. Deleting a line is all it takes for the agent not to know it: the models hold nothing personal.
  Secrets are never written to logs, reports or kept instructions.
* **Always.** A secret is only typed on the site it was saved for, and a page that asks for human verification is
  handed back to the person, in every permission mode.

New code: `extension/engine.js`, `extension/core/{intent,ground,scan,act}.js`, `train/` (data generator and
trainer for both models and the neural baseline), `bench/` (test site, 45 tasks, runner). The side panel was
rewritten. `tm_fast.c` gained on-demand negation and a literal budget that is a real cap, and can be built as a
program where the compiler cannot build a library the Python can load.

Measured on 21 December 2026 (details and caveats in `docs/BENCHMARK.md`):

| | Tsetlin agent | Neural baseline |
|---|---|---|
| 45 tasks on the local test site, through the loaded extension | 45 | 45 |
| Held-out sentences, right kind of step (model and grammar) | 94.2% | 98.1% |
| Held-out sentences, intent model alone | 90.5% | 97.9% |
| Held-out pages, right control | 98.6% | 98.7% |

The 45 tasks were also the development set, so that row says both are good enough for that site, not which is
better. On phrasings unlike its training templates the Tsetlin intent model is still behind the network.

Version 2.1.0 (same day) added a "frames" view to both models: which kinds of step the grammar can read from the sentence. It raised the Tsetlin reader from 84.5% to the figure above. Composites of several Tsetlin Machines, a Coalesced Tsetlin Machine and a stand-in for convolution were measured and did not help; see section 3 of `docs/BENCHMARK.md`.

Tests: `python tests/run_agent.py` (24 checks through the loaded extension: the survey skill, permissions and
approvals, secrets, three tasks at once, the paces, the human-verification hand-over, the panel),
`node tests/intent_test.cjs` (60 instructions), and the earlier `run_js.py`, `run_regression.py`,
`run_widgets.py` and `mobrog_verification.cjs`. All passed on 21 December 2026. `tests/run_extension.py`,
`tests/run_panel.py` and `tests/rules_test.cjs` tested the old panel and were replaced by the first two.
Not done: no live website was used, MiniWoB++ was not run, and the public SurveyJS and JotForm pages were not re-run.

To rebuild the models: `node train/gen_data.cjs`, then `python train/train_agent.py` (about four minutes).

### Version 3.0.0 (21 December 2026): goals, a Tsetlin planner, a simpler panel

You give a goal and the agent keeps going until it is reached. A Tsetlin Machine planner chooses every next action from the
facts of the situation (`extension/core/planner.js`, trained by `train/plan_world.cjs` and `train/train_plan.py`). Everyday
requests are recognised by fixed patterns (`core/goals.js`); page skills are in `core/skills.js`. The panel was reduced to one
box, one card per task, and four tabs. The agent offers the closest names instead of guessing, waits for pages that change without
loading, answers cookie questions as you chose, and checks that each click landed. See `docs/AGENT.md`; the planner is measured
in `docs/BENCHMARK.md`, and `tests/run_live.py` tries everyday requests on real sites.

### Version 3.1.0 (21 December 2026): a Tsetlin Machine that recognises goals

Requests that no pattern knows ("i am in the mood for some jazz", "book me a flight to london") go to a goal model
(`extension/core/goalmodel.js`, trained by `train/gen_goals.cjs` and `train/train_plan.py`). It acts only when it is sure.
A search engine that refuses is left for another source, and the page that opens is checked to be the one chosen. On 30
hand-written sentences the Tsetlin Machine named the right goal in 90%, the small network in 83% (caveats in `docs/BENCHMARK.md`).

### Version 4.0.0 (21 December 2026): chains of thousands of actions

A second Tsetlin planner (`extension/core/longplan.js`, carried out by `extension/long.js`) leads long work: every item on every page,
comparing shops, reading several sources, collecting lists, repeating steps. Progress is saved and can be continued after a crash.
A later step can use what an earlier one found. Trained by `train/long_world.cjs` and `train/train_long.py`; the endurance run is
`bench/run_long.py`, its result is in `docs/BENCHMARK.md`.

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
* No ranking or drag-and-drop questions, calendar pop-ups, file uploads, CAPTCHAs
  or logins. Date, time, month, week and number fields of the browser itself, and
  drop-downs built from ARIA combobox and listbox parts, are handled from version 1.3.0.
* A field that asks for an identity or payment number (social security number, passport,
  card number and the like) is never typed into. If the page demands it, the run stops
  and says so.
* Cookie banners and pop-ups are not handled.
* Text answers come from a fixed bank; a question outside the twelve known kinds gets
  the nearest kind, which can be wrong ("Check amount" received the postal code).
* On a question the persona rules do not cover, the choice is whatever the
  learned clauses favour, which may be arbitrary.
