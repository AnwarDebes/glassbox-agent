# Tsetlin Survey Agent: complete handover

> From version 2.0.0 the extension is a general browser agent, described in `AGENT.md`. This document covers the survey skill and its training, which are unchanged. The HTML and PDF copies of this file predate that note.

Written 20 December 2026. This document describes the whole project as it stands on that date: what it is,
how it is built, how it was trained, what was measured, how to run and change it, and what is not done.
Someone who has never seen the project should be able to pick it up from here.

---

## 1. What this is, in one page

The Tsetlin Survey Agent is a Chrome extension that answers the survey on the page you are looking at.
It reads the page, decides what to click or type, does it, and repeats until the survey is finished.

What makes it unusual is how it decides. Every action is chosen by a **Tsetlin Machine**: a small learning
model whose knowledge is a list of logical rules (AND-clauses over named yes/no facts). There is no neural
network and no language model. It runs on the CPU, inside the browser, in well under a second per survey,
and every decision can be shown as the rule that fired.

**Status: working prototype.** It answers its own practice surveys perfectly in the measurements below, and
it completed two real survey platforms it was not trained on (JotForm, SurveyJS). It has not been tried on
other platforms, and it has known weaknesses (section 12).

**Intended use.** Testing surveys you own or that exist for testing: checking that a survey can be
completed, that required questions and skip buttons work, and what a respondent of a given profile would
answer. It is not built for, and must not be used on, paid survey panels or other people's live research,
where it would submit invented answers as if they came from a person. It contains nothing for getting past
bot detection, CAPTCHAs or logins.

### The five facts to remember

1. The agent people use is the folder `glassbox/surveyagent/extension/` (load it in Chrome as an unpacked extension).
2. The Python files next to it are the training and measuring side. They are not needed to use the agent.
3. The Tsetlin Machine only combines facts into actions. The facts themselves come from hand-written rules.
4. Open-text answers are picked from a fixed bank of sentences. The agent does not write language.
5. The work is on the local Git branch `feat/tsetlin-survey-agent` in the `glassbox-studio` repository. The owner has decided it must **never be pushed** (section 14).

---

## 2. Glossary

| Term | Meaning here |
|---|---|
| Tsetlin Machine (TM) | A learning model made of clauses. Each clause is an AND of literals (a feature, or its negation). Clauses vote for or against a class with an integer weight. |
| Clause / rule | One AND-rule, for example `g_first_unans AND pm_match AND unchecked AND NOT attn_other`. |
| Feature / fact | A named yes/no statement about one control on the page, such as `k:radio` or `sent_top`. |
| Control / candidate | One thing on the page the agent could act on: a radio option, a checkbox, a dropdown option, a text box, a slider, a button, a link. |
| Group | The controls that belong to one question (the five options of a rating, the boxes of a multi-select). |
| Respondent / persona | The made-up person the agent answers as: age, gender, country, work, and so on, plus an attitude. |
| Attitude / disposition | `pos`, `neu` or `neg`. Decides answers to opinion questions. |
| Policy model | The Tsetlin Machine that scores every control and so chooses the next action. |
| Text model | A second, smaller Tsetlin Machine that decides what kind of text a text box wants. |
| Teacher / oracle | A scripted program that knows the right answers of a generated survey and is used to create training data. |
| Correction round (DAgger) | Training data collected while the trained agent drives and the teacher labels what should have been done. |
| Generator | `surveys.py`: produces practice surveys and grades the answers. |
| Core | The JavaScript in `extension/core/` that runs inside the page. |

---

## 3. How it works

### 3.1 The loop

```
1. read the page        page.js            what controls are there, and what do they say?
        |
2. facts per control    features.js        named yes/no facts about each control
        |
3. Tsetlin scores       tm.js, model.js    every control gets a score
        |
4. act on the top one   step.js            click, select, type or move the slider
        |
   back to 1, until nothing is left to answer
```

One pass through the loop is one action. A typical survey takes 15 to 25 actions.

### 3.2 Step 1: reading the page (`extension/core/page.js`)

`gbxObserve()` returns a list of controls. For each it records the kind, the label, the state (ticked,
filled), the group it belongs to, the question text, whether the question is required, and whether an error
message is showing. This is the part that has to cope with how different survey tools build their pages.
What it does, in order:

1. **Collect controls:** `input`, `textarea`, `select`, `button`, links, and ARIA widgets
   (`role=radio`, `checkbox`, `switch`, `button`). Hidden, disabled, file, password and search inputs are skipped.
2. **Find where to click.** Many survey tools hide the real radio button (opacity 0, zero size) and show a
   graphic instead. The reader keeps the real input, and acts on it directly, while remembering the visible
   label or box that stands in for it.
3. **Leave out the website around the survey:** anything inside `nav`, `header`, `footer`, `aside`, or with
   a navigation, banner, search, menu, toolbar or tab-list role; and text boxes that are search or filter boxes.
4. **Keep to the survey's form.** If one `<form>` holds at least 60% of the answer controls, controls
   outside it are dropped (buttons are kept if they sit just outside it).
5. **Group options into questions.** Radios and checkboxes that share a `name` are one group. When names
   are unique or missing (JotForm gives every grid cell its own name), the group is the smallest container
   that holds the option and at least one more of its kind and no other kind of question: in practice a
   table row, an ARIA radiogroup, or a list.
6. **Find labels.** For an option in a table with a header row, the label is the column header and the
   question is the row header. Otherwise: the ARIA label, the `<label>` element, the text of the table
   cell, or the text that follows the input.
7. **Find the question text.** It climbs from the group to the largest container that holds no other
   question and takes its visible text, leaving out the option labels themselves and hidden elements.
8. **Detect errors and required marks:** an error is a visible alert or error-classed element, or text such
   as "this question is required"; required is the `required` attribute, `aria-required`, `*` or "(required)".

The elements are kept in `window.__gbxEls` by id so the acting step can reach them.

### 3.3 Step 2: facts (`extension/core/features.js`, mirrored by `featurize()` in `agent.py`)

Each control becomes a set of named facts. There are 363 in the trained policy model: 67 structural facts,
150 label words and 146 question words. The structural ones, by family:

| Family | Facts | Meaning |
|---|---|---|
| Kind | `k:radio` `k:checkbox` `k:option` `k:text` `k:textarea` `k:number` `k:range` `k:button` `k:link`, `it:email` `it:number` `it:text` `it:range` | what sort of control it is |
| Own state | `checked` `unchecked` `filled` `empty` `acted1` `acted2p` | ticked or not; already acted on once, or twice and more |
| Question state | `g_answered` `g_unanswered` `g_first_unans` `g_required` `g_error` | is this question answered; is it the first unanswered one; required; showing an error |
| Page state | `p_all_answered` `p_incomplete` `p_error` `p_clean` | is everything on the page answered; is an error showing |
| Group shape | `g_size_1` `g_size_2` `g_size_3_5` `g_size_6p` `idx_first` `idx_last` `idx_mid` | how many options, and where this one sits |
| Fits the respondent | `pm_match` `pm_mismatch` `pm_unknown` `g_any_match` | does this option fit the persona (section 3.4) |
| Attention check | `g_attn` `attn_match` `attn_other` | the question tells the respondent which option to pick, and this is / is not it |
| Scale meaning | `sent_pos` `sent_neg` `sent_neu` `sent_ext` `sent_top` `sent_bottom` | where the label sits on an opinion scale; most positive / most negative of its group |
| Numbers | `l_num` `l_num_max` `l_num_min` `l_num_mid` | numeric scales such as 0 to 10, or "4 stars" |
| Special options | `none_opt` `placeholder` `consent_box` `plain_box` | "none of the above"; a dropdown's "please choose"; a consent tick box; another single tick box |
| Buttons | `b_fwd` `b_back` `b_quit` `b_other` `b_submit` `b_first` `b_last` `b_only` | forward, back, quit or other by its words; a submit-type button; position among buttons |
| Attitude | `d_pos` `d_neu` `d_neg` | the respondent's attitude |
| Words | `w:<word>` for label words, `q:<word>` for question words next to text boxes | the most common of each in training (150 and 146) |

### 3.4 The hand-written knowledge inside the facts

These are rules written by hand, not learned. They live in `features.js` and `agent.py` and must be kept
identical in both (section 9.3).

* **Fits the respondent (`pmatch`).** Gender words; the respondent's country, interests and devices by
  exact label; and, when the question mentions the topic, age and household size against number ranges
  ("25-34", "65 or older", "under 18"), yes/no for children and car, work situation and education by word lists.
* **Attention checks (`attn_index`).** If the question contains an instruction word (select, choose, pick,
  mark, click, tick) and the text of one of the options, that option is the instructed one. The longest
  matching label wins, so "Strongly agree" beats "Agree".
* **Scale words (`sentiment`).** Word lists for negative, positive, neutral and extreme labels give each
  option a place from -2 to +2. The top and bottom of each group are marked.
* **Button words.** Lists for forward (next, continue, submit, send, finish, start, create, …), back
  and quit (clear, reset, cancel, exit, …).
* **Consent.** A single tick box whose label mentions agree, consent, accept, terms or confirm must be
  ticked. Any other single optional tick box (a newsletter opt-in) counts as already answered and is left alone.
* **Answered or not.** A radio group is answered when one is ticked; a dropdown when a real option is
  selected; a multi-select when at least one is ticked and no option that fits the respondent is still
  unticked; a text box when it is not empty; a slider when it has left the midpoint.

### 3.5 Step 3: the Tsetlin Machine (`extension/core/tm.js`, `model.js`; training in `gbx/tm.py`, `tm_fast.c`)

The policy model has two classes, **act** and **leave**, with 200 clauses each (390 are non-empty after
training). Half the clauses of a class vote for it and half against. A clause fires on a control when every
literal it includes is true. A control's score is

> (votes of firing *act* clauses) minus (votes of firing *leave* clauses)

and the control with the highest score is the next action. Ties go to the earlier control on the page.

Example of a real clause, with its weight:

```
+267: g_first_unans AND pm_match AND unchecked AND NOT attn_other AND NOT b_last AND NOT checked ...
```

Read: act on an option that is in the first unanswered question, fits the respondent, is not ticked, and
is not a wrong answer to an attention check.

The text model has 12 classes, one per kind of text: `age`, `zip`, `city`, `name`, `email`, `count`
(household size), `year` (of birth), `country`, `job`, `reason`, `improve`, `comment`. It reads the question
words and the input type. The text typed is then taken from the respondent (`gbxTextFor` / `text_for`); for
the last three kinds it is one of three fixed sentences per attitude (`FREE_TEXT` in `surveys.py`).

### 3.6 Step 4: acting (`extension/core/step.js`)

* Radio or checkbox: `click()` on the real input (or on the ARIA element); if the state did not change, on its stand-in.
* Dropdown: set the selected option and fire `input` and `change`.
* Text box: set the value through the element's native setter (so frameworks such as React notice), fire `input`, `change`, blur.
* Slider: set 85%, 55% or 15% of the range for a positive, neutral or negative respondent.
* Button or link: `click()`.

The element is outlined in red for half a second so a person can follow.

### 3.7 When it stops

The page reader reports a stop reason, and the panel shows it. Only a recognised completion message is
shown as **Finished** (green); every other stop is shown as **Stopped** so that an empty or unreadable page
is never mistaken for success.

| Reason | When | Shown as |
|---|---|---|
| `completed` | No answer fields are left and the page shows a completion message ("your response has been recorded", "all done, thanks", a SurveyJS completion page) | Finished |
| `verification` | The page asks the visitor to prove they are human, in any frame. Checked before anything is scored; the agent does not attempt it | Human verification required |
| `closed` | The page says the survey is closed, expired, or that the visitor did not qualify | Stopped |
| `unsupported` | Only plain buttons under a question are left, which may be answer choices the reader cannot treat as a question | Stopped |
| `unconfirmed` | Nothing is left to answer but no completion message was recognised; or only buttons and links remain and the top choice is not a forward button | Stopped |
| `error` | The page could not be read, or reports an error with no answer fields | Stopped |
| `sensitive` | An empty field that the page demands asks for an identity or payment number | Stopped; the person fills it in |
| stuck | A button was used four times on the same page and the page stayed | Stopped; the message lists the questions still open |
| action failed | The last action threw an error | Stopped |
| limit | 400 actions | Stopped |

The person can also press Stop.

---

### 3.6 Guards around the model's choice (version 1.3.0)

The Tsetlin Machine still scores every control and its best-scoring control is normally the action.
Four hand-written guards in `extension/core/step.js` can narrow that choice. Each one that fires is
written into the log line and the run report as "Guard: …", so it is always visible when a rule, not
the model, decided.

| Guard | When it applies | What it does |
|---|---|---|
| 1. Give up on a field | A field was acted on twice on this page and is still unanswered | The field is left out of the choice, so the run moves on instead of repeating |
| 2. Answer before going on | The model picks a forward button while a question marked required or showing an error is open, or the same button was already pressed on this page and the page stayed | The model's best-scoring option inside the first such question is taken instead |
| 3. Open list | A script-built drop-down list is open with nothing chosen | The choice is made among the options of that list (the model's best-scoring one) |
| 4. Identity and payment numbers | A field's question, label or name asks for a social security number, passport, card number, bank account, password or similar | The field is never typed into. If it is empty and the page demands it, the run ends with reason `sensitive` |

Values for typed fields are also fitted to the field (`gbxTyped`): ISO dates for `date`, `month`, `week`,
`time` and `datetime-local` fields (today, or the birth year for a birth-date question), numbers kept
inside `min` and `max`, a date in a plain box written in the pattern of its hint (`dd/mm/yyyy`), the
respondent's e-mail in a box labelled as e-mail, and text cut to `maxlength`.

The guards and the fitting exist only in the extension. The Python side (`agent.py`) still acts on the
model's first choice; on the generated practice surveys the two behave the same.

---

## 4. The Chrome extension

### 4.1 Files (`glassbox/surveyagent/extension/`)

| File | Lines | Role |
|---|---|---|
| `manifest.json` | | Manifest V3. Permissions: `sidePanel`, `scripting`, `storage`, `tabs`, and access to all sites (needed to read and act on the page you choose). |
| `background.js` | 2 | Makes the toolbar icon open the side panel. |
| `sidepanel.html`, `.css` | | The panel. |
| `sidepanel.js` | 127 | The loop: finds the tab, loads the core into the page, calls one step at a time, shows the log, stores settings. |
| `core/page.js` | 179 | Reads the page (section 3.2). Also used by `agent.py`. |
| `core/features.js` | 148 | Facts (section 3.3). |
| `core/tm.js` | 28 | Scoring and the "which rule fired" explanation. |
| `core/model.js` | generated | The trained clauses, text kinds and sentence bank. Written by `export_model.py`. 76 KiB. |
| `core/step.js` | 64 | One step: read, score, act. |
| `icons/` | | Toolbar icons. |

### 4.2 Installing

1. Open `chrome://extensions`.
2. Switch on **Developer mode** (top right).
3. Press **Load unpacked** and choose the `extension` folder (or unzip `tsetlin-survey-agent-extension.zip` and choose that).
4. Pin the extension from the puzzle-piece menu. Clicking its icon opens the panel.

After changing any file in the folder, press the reload arrow on the extension's card in `chrome://extensions`.

### 4.3 Using the panel

| Control | What it does |
|---|---|
| **Answer this page** | Runs until the survey is finished or it stops for a reason in 3.7. Clears the log first. |
| **One step** | Does one action and waits. |
| **What next?** | Shows the action it would take and the rule behind it, and changes nothing. |
| **Stop** | Stops after the current action. |
| **Control** | *Automatic*: runs on its own. *Ask me before each action*: shows each proposed action, outlines it on the page with a dashed line, and waits for **Approve** or **Stop here**. |
| **Ask me before it submits** | On by default. Even in automatic mode, pauses before a button that hands in the answers (submit, send, finish, complete, done). Untick for a fully automatic run. |
| **Show a pointer on the page** | On by default. A drawn pointer glides to each control just before the agent uses it, labelled "click", "type" or "set". It is only a picture for the person watching: it sends no mouse events. |
| **Save report of this run** | Downloads an HTML page with every action (time, question, answer, clause), the respondent and how the run ended. |
| **Respondent** | Who is answering. Saved in the browser between sessions. |
| **Speed** | Pause between actions: slow, medium or none. |
| **Show the rule** | Shows or hides the clause under each action. |

Each log entry shows the action, the answer, the question, and the heaviest clause that voted for it.

### 4.4 How the panel reaches the page

The panel injects the five core files into every frame of the tab that does not have them, asks each frame
how many answer controls it holds (`gbxCount`), and works in the frame with the most. That is how a survey
inside an iframe is found. Each step is one `chrome.scripting.executeScript` call that runs `gbxStep` in
that frame and returns the log entry. After a button it waits for the tab to finish loading. The "already
acted" memory is kept in the panel and passed in at each step, so it survives page changes.

**Seeing what it does.** While a run is active the page itself carries a badge at the top ("Tsetlin agent is
working · action 7", "waiting for approval", and how it ended), added by `core/overlay.js`. It sits outside
`<body>` in a shadow root, so the page reader never sees it and it cannot be clicked. The panel always looks
first (a dry step) and then acts, which is how it can ask for approval and notice a submit button in advance.

The model runs in the browser. Answering a page can of course send the answers to the survey's own site.

---

## 5. The training side (Python)

Not needed to use the agent. Needed to retrain it or measure it.

### 5.1 Files (`glassbox/surveyagent/`)

| File | Lines | Role |
|---|---|---|
| `surveys.py` | 574 | Survey generator, test server, grading. |
| `agent.py` | 720 | Facts in Python, the teacher, data collection, training, evaluation, a Playwright runner. |
| `tm_fast.c` | 118 | One training epoch in C. Compiled on first use with `gcc`. |
| `../gbx/tm.py` | 217 | The Tsetlin Machine in numpy (from Glassbox Studio). Used for inference in Python and as the trainer when no C compiler is present. |
| `export_model.py` | 39 | Writes `extension/core/model.js` from `models/*.npz`. |
| `models/policy.npz`, `models/text.npz` | | The trained models (145 KB and 96 KB). |
| `tests/run_js.py` | 132 | Runs the in-browser core on graded surveys, checks fact parity with Python, runs any address. |
| `tests/run_extension.py` | 88 | Loads the extension in Chromium and drives it through its panel. |
| `external_test.html`, `test_onepage.html`, `test_signup.html` | | Three hand-written test pages. |
| `docs/` | | This document and the two-page overviews. |

Requirements: Python 3.12 or later, `numpy`, `playwright` (`pip install playwright`), Google Chrome. For
the fast trainer, `gcc`. For `tests/run_extension.py`, `python -m playwright install chromium`.

### 5.2 The survey generator (`surveys.py`)

A survey is built from a seed: a respondent, a theme, and pages of questions.

**Question types:** single choice about the respondent (age group, gender, country, work, education,
children, car, household size) as radios or a dropdown; opinion scales (agree 5 and 7 point, satisfaction,
likelihood, 0 to 10) in either direction; rating grids; multi-select (interests, devices) with a "none"
option and 2 to 7 options; attention checks; text boxes of the twelve kinds; a slider; a consent tick box;
an optional newsletter tick box.

**Themes** vary the HTML so the agent does not learn one layout: five ways to write an option (`for`
label, wrapping label, bare text, ARIA divs, hidden input with a styled label) times four ways to write a
question (fieldset, div, paragraph, card), three kinds of navigation button, button order, extra buttons
(clear, exit), four error classes, different button wordings, and the required mark present or absent.
Four option/question combinations are **held out** of training and used only for testing:
`aria/card`, `bare/fieldset`, `hidden/p`, `wrap/card`.

**Server.** `SurveyServer` serves the pages, validates required questions (showing errors), and records
answers. `Session.grade()` compares the answers with what the respondent should have answered.

### 5.3 How the models were trained

1. **Teacher runs.** The teacher completes 480 generated surveys in Chrome (training themes). At each step,
   the control the teacher acts on is a positive example; every button, every other option of the same
   question and six random other controls are negatives. In 6% of steps the teacher instead presses Next
   too early, Back or Clear, so the data includes error pages and recovery.
2. **First model.** Trained on those examples.
3. **Correction round.** The first model drives 324 more surveys while the teacher labels each state it
   reaches. This teaches recovery from the agent's own mistakes.
4. **Final model.** Trained on both sets: 228,421 examples.
5. **Model search.** Six configurations are trained in parallel; the one that most often ranks the
   teacher's control first on held-out surveys (those whose seed is divisible by 10) is kept.

| | Policy model | Text model |
|---|---|---|
| Classes | 2 (act, leave) | 12 text kinds |
| Clauses per class | 200 | 40 |
| Threshold T | 150 | 40 |
| Specificity s | 4 | 3 |
| Literal budget per clause | 24 | 12 |
| Epochs | 14 | 15 |
| Automaton states | 127 each side | 127 each side |
| Features | 363 | 131 |
| Examples | 228,421 | 2,538 |
| Validation score | 0.991 (teacher's control ranked first) | 1.000 (accuracy) |

Configurations searched for the policy (clauses, T, s): (160, 120, 4), (200, 150, 4), (300, 200, 4),
(200, 150, 8), (300, 250, 8), (400, 300, 6).

**Training speed.** With `tm_fast.c`, training all six candidates takes about 65 seconds on six cores. The
whole pipeline, including recording about 800 browser runs, takes about 11 minutes. The C trainer is fast
for two reasons: each clause keeps a short list of the literals it includes, so evaluating a clause looks
at a handful of literals; and the "forget with probability 1/s" step reads a pre-drawn pool of random bits,
so the feedback loops have no branches.

### 5.4 Retraining, step by step

Run from `glassbox/surveyagent/`. The numbers are the ones used for the current models.

```
python agent.py collect --n 480                    # teacher runs      -> data/teacher_*.jsonl
python agent.py train --epochs 12                  # first model       -> models/*.npz
python agent.py collect --dagger --n 324           # correction round  -> data/dagger_*.jsonl
python agent.py train --epochs 14                  # final model
python agent.py eval --split held --n 100 --detail # measure
python export_model.py                             # refresh extension/core/model.js
python tests/run_js.py generated --n 60            # check the in-browser core and fact parity
```

To use several cores for collection, start several collectors with different `--seed` and `--tag` values
(the server run used six at once: `--n 80 --seed 1000 --tag _0`, `--seed 2000 --tag _1`, and so on).
`train` reads every `data/*_policy.jsonl` and `data/*_text.jsonl`.

When to retrain: after changing the generator, or after changing a fact in a way that changes its value on
generated surveys. Changing only how the page is read (so that the same facts come out) does not need
retraining; that is how JotForm support was added.

Notes:

* On the Windows PC there is no usable `gcc`, so training there falls back to the much slower numpy
  trainer. Train on the Linux server.
* In a container, set nothing: `agent.py` already pins numpy to one thread per process. Without that,
  numpy starts one thread per host core and stalls on the CPU quota.
* `GBX_CHANNEL=` (empty) makes Playwright use its own Chromium instead of Google Chrome.

---

## 6. Results

All measured on 20 December 2026.

### 6.1 Generated surveys

| Run | Where | Result |
|---|---|---|
| 100 surveys, held-out layouts, Python agent | Coder server | 100 completed, every answer right; attention checks 88 of 88 |
| 100 surveys, training layouts, Python agent | Coder server | 100 completed, every answer right; attention checks 90 of 90 |
| 60 surveys, in-browser core | Windows PC | 60 completed, all 964 answers right; attention checks 45 of 45 |
| Same 60, facts compared with Python | Windows PC | 23,822 of 23,822 controls identical |
| 12 surveys, extension driven through its panel | Windows PC, Playwright Chromium | 12 completed, all 189 answers right |

### 6.2 Pages not made by the generator

| Page | Result |
|---|---|
| `external_test.html` (3-step shop feedback, one-page app) | completed; 9 of 10 right in each graded run. The miss is always "Tell us what we should fix." |
| `test_onepage.html` (one long table form) | completed; 10 of 10 after two fixes |
| `test_signup.html` (2-step sign-up with ARIA chips) | completed; 11 of 11 when the respondent's country is in the list |
| JotForm "Customer Service Satisfaction Survey", template preview | completed in 21 or 22 actions and reached "Thank You!". Before the new page reader it failed on the first question. |
| SurveyJS NPS demo | completed in 6 actions. Before the new page reader it also typed into the site's search box and clicked site menus. |

The hand-written pages were written by the same person as the agent, and their first runs were used to fix
the agent, so they are a weak check. JotForm and SurveyJS are the only independent platforms tried.

### 6.3 Speed

About 1.5 seconds per generated survey for the Python agent run alone; under one second for the in-browser
core on the hand-written pages; 3.4 seconds for the 21-action JotForm survey.

### 6.4 What has not been verified

* The side panel opened by hand in Google Chrome. The automated test opens the panel page in a tab of
  Playwright's Chromium, because Google Chrome does not allow loading an extension from the command line.
* Any survey platform other than JotForm and SurveyJS (Google Forms, Qualtrics, SurveyMonkey, Typeform,
  LimeSurvey and others are untested).
* Answer correctness on JotForm and SurveyJS was judged by reading the action log, not graded automatically.

---

## 7. History and the decisions behind it

| Step | What happened | Why it matters |
|---|---|---|
| 1 | First design: features per control, a two-class Tsetlin Machine ranks them. | The ranking view lets one small model choose among any number of controls. |
| 2 | Teacher data, then a correction round. | Without the correction round the agent could not recover from its own slips. |
| 3 | Attention checks stuck at 80%. Cause: the question text was built by deleting option labels as text, which also deleted the label named in the instruction. Fixed by excluding label nodes instead. | Accuracy went to 100% on generated surveys. |
| 4 | Scale-meaning facts added. | Opinion scales then worked on wordings not seen in training. |
| 5 | Training was slow on the server. Cause: numpy started 96 threads in a 6-core container. Pinned to one thread. | A 12-minute step became under 3 minutes. |
| 6 | C trainer rewritten with per-clause literal lists and branch-free feedback. | 4 epochs over 130,000 examples in 7 seconds. |
| 7 | Hand-written pages exposed three bugs: toggling one checkbox forever in small unmarked multi-selects, ticking a newsletter box, typing a job into "Postcode". | Fixed by varying the generator and adding the opt-in rule and wording. |
| 8 | Web interface, then an in-page button attached to Chrome over its debugging port. | Both were later removed at the owner's request. |
| 9 | JotForm failed completely: every grid cell has its own name, and real inputs are invisible. | Led to the new page reader (section 3.2). No retraining was needed. |
| 10 | The decision logic was ported to JavaScript and packaged as a Chrome extension. | The agent now runs with no Python and no server. |
| 12 | Version 1.3.0, after four public SurveyJS demo surveys all failed. Causes and fixes: (a) every page was read as "has an error" because the error test matched the letters "err" inside the class name `sjs-theme-overrides`; it now matches class words. (b) Date fields received text; values are now put in the form the field type demands. (c) "Next" on page 4 of a one-address survey counted as the fourth repeat of the same action; the memory key now includes which questions are on the page. (d) The model pressed "Next" over a required tick-box question it had no profile match for; three guards were added in `step.js` (section 3.6). (e) Star ratings without text, a star scale per table cell, and ARIA drop-downs were not read. (f) Inputs in a hidden step of the form could be clicked through the form itself. (g) A thank-you page was reported as an error stop. | The model and its training are unchanged; all of this is in the page reader and the acting step. Graded results and feature parity were re-run and are unchanged. |
| 11 | Stop reasons added (by a second assistant, reviewed and kept): completion is only reported when a completion message is seen, and the agent stops at human-verification pages. A shortcut that changed the ranking on specially marked local test files was removed, so tests exercise the same code as real use. | "Finished" can be trusted; the old build showed it even on a page with no fields. |

---

## 8. Where everything is

| What | Where |
|---|---|
| The extension | PC: `C:\Users\anwar\glassbox-studio\glassbox\surveyagent\extension\`; a zip in `Downloads\tsetlin-survey-agent-extension.zip` |
| Training and tests | PC: `C:\Users\anwar\glassbox-studio\glassbox\surveyagent\` |
| Trained models | PC: `...\surveyagent\models\`; also on the server |
| Git | Repository `glassbox-studio`, local branch `feat/tsetlin-survey-agent`, 13 commits ahead of `main`. Not on GitHub. |
| Coder server | Workspace `glassbox-lm` at `coder.internal.uia.no`, folder `~/gbx-survey/`. **This is an older version** (before the extension): it has the training code, the data, the models, and the removed web interface and Chrome launcher. |
| Earlier overviews | `docs/tsetlin-agent-en.pdf`, `docs/tsetlin-agent-ar.pdf`. They describe the version before the extension; sections on how to use it are out of date. |

About the server, for whoever retrains there: the workspace reports 96 cores but is limited to 6; it has a
Tesla V100 that this project does not use; its default Ubuntu mirror was unreachable on the day and
`archive.ubuntu.com` worked instead; the Coder command-line login on the PC had expired, so the server was
reached through the web terminal. To retrain there, copy the current `surveyagent` folder and `gbx/tm.py`
to it first.

---

## 9. Changing things

### 9.1 A survey platform does not work

1. Open the survey, open the panel, press **What next?** and then **One step** a few times. The log shows
   the question text and label the agent sees for each action.
2. If the question or label is wrong, or options are grouped wrongly, the fix is in `core/page.js`.
   Inspect the page's HTML for how it names inputs, where labels are, and whether inputs are hidden.
3. If the page is read correctly but the choice is wrong, look at the rule shown. A missing fact means a
   change in `features.js` **and** `agent.py`; a missing behaviour means the generator needs that case and
   the models need retraining.
4. Run `python tests/run_js.py url <address>` to see every action in a terminal.
5. Run `python tests/run_js.py generated --n 60` afterwards. It must still say every answer is right and
   every control identical.

### 9.2 Adding wording

Word lists (`FWD_RX`, `NEG_RX`, `EMP_RX`, …) appear in both `features.js` and `agent.py`. Change both the
same way. No retraining is needed for a word-list change, because the facts they produce already exist.

### 9.3 The two copies of the facts

`featurize()` in `agent.py` and `gbxFeaturize()` in `features.js` must give the same facts. `tests/run_js.py
generated` compares them on every control and reports how many are identical. Treat anything less than all
of them as a bug. (A cleaner design would train from the JavaScript facts so that only one copy exists.)

### 9.4 Adding a text kind

Add it to `TEXT_KINDS`, `TEXT_Q` and `text_for` in `surveys.py` (and `FREE_TEXT` if it is open text),
retrain, and run `export_model.py`. The extension reads the kinds and sentences from `model.js`.

### 9.5 Adding a question type

Add a builder in `surveys.py`, its rendering, its grading in `Session.correct`, and its handling in
`oracle()` in `agent.py`; add any new fact in both fact files; retrain; export.

---

## 10. Testing checklist

| Command | Passes when |
|---|---|
| `python tests/run_js.py generated --n 60` | all completed, all answers right, all controls identical |
| `python tests/run_js.py pages` | each page ends at "All done, thanks!" |
| `python tests/run_extension.py --n 12 --channel chromium` | all completed with every answer right; the three pages finish; the three monitoring checks print PASS (approval before each action, approval before submitting only, fully automatic), each with the page badge seen |
| `python agent.py eval --split held --n 100 --detail` | all completed, all right (the `--detail` flag lists any wrong answer) |
| `python tests/run_js.py url <address>` | read the log by hand |
| `node tests/mobrog_verification.cjs` | prints PASS: recorded text of a human-verification page stops the run before any control is scored |
| `python tests/run_widgets.py` | 13 / 13 checks print PASS on `test_widgets.html`: date, time, month and number fields, a date in a plain box, a required tick-box question, star ratings drawn as pictures, a star scale in each table cell, two script-built drop-downs, five steps behind one "Next" button, the thank-you page |

---

## 11. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Panel says "Open a normal web page with a survey first" | The tab is a Chrome page (`chrome://…`, the new-tab page) or the Web Store, which extensions cannot touch. |
| "The page did not change after … was used four times" | A button was pressed and the page stayed, with nothing left that the agent could answer. The message lists the questions still open; look at those controls in the page's HTML. |
| "This page asks for an identity or payment number" | Deliberate stop. Fill that field in yourself, then press "Answer this page" again. |
| It finishes at once with "no questions left" | The questions are in a frame the extension could not enter, or in a kind of widget the reader does not list (section 12). |
| It answers but picks odd options | The facts could not tell which option fits; see the rule shown. Often a question the respondent rules do not cover. |
| Types the wrong kind of text | The text model did not recognise the question's words. |
| Nothing happens after changing a file | Reload the extension in `chrome://extensions`. |
| Training is very slow | No C compiler found (it prints `numpy trainer`), or many numpy threads in a container. |
| `tests/run_extension.py` says the extension did not load | Use `--channel chromium`; Google Chrome refuses command-line extensions. |

---

## 12. Known limits and weaknesses

**Not supported at all**

* Languages other than English. All word lists and training are English.
* Drag-and-drop ranking, calendar pop-ups, file uploads, signature pads, matrix questions with a dropdown
  in each cell, drop-downs that are not marked with the ARIA combobox and listbox roles.
* Identity and payment numbers (social security number, passport, card number, bank account, password).
  This is deliberate: the agent never types into such a field, and stops with the reason when the page
  demands it.
* CAPTCHAs, logins, cookie banners and pop-ups. A person has to deal with those first.
* Skip logic is followed only in the sense that the agent answers whatever appears.

**Works, with flaws seen in testing**

* **Wrong kind of open text.** "Tell us what we should fix." gets a reason for a rating, not a suggestion,
  because the text model matches whole words and knows "fixing" but not "fix". Word stemming would help.
* **Open text is canned.** Three sentences per kind and attitude. Two surveys by the same respondent get the same sentences.
* **No last name.** The respondent has only a first name, so "Last name" also gets the first name.
* **"Other" options.** On one JotForm question a neutral respondent chose "Other" and the text box next to it was filled with a postal code.
* **No right option.** If the respondent's country or work situation is not among the options, the choice is arbitrary.
* **Questions the rules do not cover** ("How familiar are you with our services?") get whatever the learned clauses favour, often the first option.
* **Scores are not calibrated.** Only the ranking of controls means something; a score has no fixed "good enough" level. An early attempt to stop when the best score was below zero stopped a real survey after one page.

**About the evidence**

* The perfect scores are on surveys from the project's own generator. They show the agent has learned that
  generator, including layouts held out of training. They do not predict accuracy on other platforms.
* Two outside platforms were tried, each on one survey.

---

## 13. What to do next, in order of value

1. **Try the main platforms** (Google Forms, Qualtrics, SurveyMonkey, Typeform, LimeSurvey) on surveys
   made for the purpose, and fix the page reader for each. Keep each as a saved test page so later changes
   cannot break it.
2. **One copy of the facts.** Collect training data using the JavaScript facts so `featurize()` in Python can be deleted.
3. **Better text.** Stem the question words; add a last name, phone format and date of birth to the
   respondent; widen the sentence bank or plug in a text generator for open answers.
4. **More question types:** ranking, date pickers, ARIA list-box dropdowns, dropdown grids.
5. **Other languages.** The word lists and the generator's wording are the only English-specific parts.
6. **A graded outside benchmark.** A set of surveys on real platforms with known right answers per
   respondent, so that accuracy outside the generator is a number and not a reading of logs.
7. **A report.** After a run, a downloadable list of every question and answer, for the person testing the survey.

---

## 14. Rules set by the owner

* **Never push this work.** It lives as local commits on `feat/tsetlin-survey-agent`. Do not push the
  branch, open a pull request for it, or merge it into `main` (which is connected to GitHub).
* **Heavy work goes on the Coder server.** Training and large recording runs are done there, not on the PC.
  Running the finished agent and the tests on the PC is fine.
* **Use.** For the owner's own testing. See "Intended use" in section 1.

---

## 15. Relation to the other Glassbox projects

* **Glassbox Studio** (`glassbox-studio`) is the repository this lives in. The Tsetlin Machine code
  (`glassbox/gbx/tm.py`) comes from its decision layer, where two Tsetlin Machines guard and route an
  agent's tool calls. The survey agent reuses that machine and the idea of named, readable facts.
* **glassbox-lm** is a separate research repository on whether a Tsetlin Machine can be the core of a
  language model. Its own conclusion so far is mostly no. None of its code is used here, which is why this
  agent does not generate text.
