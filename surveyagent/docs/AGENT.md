# Tsetlin Agent 3.0: give it a goal

You write what you want in your own words. The agent works out the actions, does them in your browser, looks at what
happened, and goes on until the goal is reached or no way is left.

## What decides

* **The planner, a Tsetlin Machine.** Before each action the situation is a handful of yes/no facts: on the right site,
  results showing, a cookie question in the way, that action failed before. The planner picks the next of 19 actions
  from them. So there is no fixed script: already on the channel, it skips the search; a button out of sight, it
  closes the pop-up, opens the menu, looks further down, loads the page again. "Done" only counts when a separate check
  agrees that the goal is reached. **Settings > Advanced > Show the rule behind each choice** shows the clause that decided.
* **The intent and grounding models, two more Tsetlin Machines**, read plain instructions and find the control they mean.
* **Goals** are recognised by fixed patterns first (`core/goals.js`, English and Norwegian). What they do not know goes to the
  goal model (`core/goalmodel.js`), a fourth Tsetlin Machine: "i am in the mood for some jazz", "i forgot when world war two
  ended". When it is not sure, the sentence is marked "not understood", with the offer to search the web for it.

| Kind of goal | Say |
|---|---|
| Newest video of someone | `Find the latest video from MrBeast` |
| Play something | `Play despacito` |
| A channel | `Open the NASA channel` |
| Search a site | `Go to finn.no and search for sofa` |
| Find something out | `What is the capital of Norway?` |
| Get something | `Book me a flight to London`: finds a place for it and opens it. Choosing and paying stay with you |
| Compare shops | `Compare the price of airpods pro on elkjop and power` |
| Lowest price | `Find the cheapest airpods pro` |
| Read several sources | `Research tsetlin machines from 3 sources` |
| Every item of a list | `For each product on all pages, open it and read the price` |
| A whole list | `Collect all titles and prices from all pages` |
| Over and over | `Click Next. Read the page title. Repeat 500 times` |
| One step after another | `What is the capital of Norway, then search wikipedia for it` |
| One of several | `Open the second result` |
| Around the page | `Summarize this page`, `Pause the video`, `Close the popup`, `Reject cookies`, `Next page` |

### Long work

Going through a list, comparing, researching and collecting are led by a planner of their own (`core/longplan.js`, a Tsetlin Machine
too). It works on a pile: what is left, what is noted, whether there is a next page. A page that fails goes to the back of the
pile and is tried up to three more times before it is left out, and the report names what was left out. The work is saved every few
seconds; if the panel or the browser is closed, the task shows **Continue where I left off**. Results can be saved as a table.
On other people's sites it waits at least a second and a half between pages, so a thousand pages take about half an hour or more.
Look at a site's terms before collecting much from it.

It never guesses between buttons: when nothing carries the name you used, it offers the closest ones. Every real click is
checked to have landed on its target.

## How much it does on its own

**Settings > When should I ask you first?** With *Never* it does everything without asking. *Only for important things*
(the default) asks before it sends, buys, deletes, logs in, downloads or closes tabs. A search engine that asks for
proof of a human is left for another source (Wikipedia for a question, Bing for the rest); the check itself is never
attempted. On a site you named yourself it is handed to you. In every mode a password is used only on its own site, and it stops when it needs something only you know.

## Using it, in detail

Open the side panel from the toolbar icon. **Settings > Advanced** opens it as a full page.

1. Write the task under **Agent**, one step per line or sentence. The plan under the box shows how each
   sentence was understood, before anything runs. A sentence that is not understood is marked
   and skipped; nothing is guessed.
2. Pick a pace and where to run, then press **Run task**.
3. Watch the task card: the step it is on, every action with its rule, what it read, and any question it has
   for you. Pause, stop, run again, edit, or save a report from the card.

Several tasks can run at once. Start each with **New tab** and it works in its own background tab; the
**Settings > Advanced > See what I see** shows every window and tab and which task is in which.

### What you can ask for

| Kind | Examples |
|---|---|
| Pages | `Open example.com` · `Search for train times` · `Go back` · `Reload` |
| Tabs and windows | `Open a new tab with example.com` · `Switch to the tab Inbox` · `Close this tab` · `Close all other tabs` · `Duplicate this tab` · `Pin this tab` · `List the open tabs` |
| Clicking | `Click Sign in` · `Click the second Add to cart button` · `Click Delete next to Old report` · `Hover over Account` · `Log out` |
| Typing and choosing | `Type "red lamp" into the search box and press Enter` · `Set Country to Sweden` · `Select Norway from Country` · `Tick "I agree to the terms"` · `Clear the Name field` · `Press Escape` |
| Reading | `Read the page title` · `Read the headings` · `Read the links` · `Read the table` · `Read the price` · `Find "refund" on the page` · `Take a screenshot` |
| Waiting and scrolling | `Wait 2 seconds` · `Wait until the page says Order confirmed` · `Scroll to the bottom` · `Scroll to Newsletter` |
| Skills | `Fill in the form` · `Answer the survey` · `Submit the form` · `Log in` |
| Memory | `Remember my email is ada@example.com` · `Remember my password for example.com is …` · `Type my email into Email` · `Forget my password` |
| Browser | `Bookmark this page` · `Zoom in` · `Download the Invoice link` |
| Standing rules | `Never click Delete` · `Stop if the page says payment` · `For gender, choose Mann` · `Always choose Neutral` · `Skip questions about income` |

Steps can be joined with `then`, `and` before a verb, full stops, semicolons or new lines. English is understood
best; the most common Norwegian phrasings (`klikk på`, `skriv … i`, `gå til`, `velg`) are too.

### Paces

* **Fast** (default): full speed, nothing drawn on the page. A click-and-type task takes a fraction of a second.
* **Human**: for watching an important task. A pointer glides to each control, text is typed letter by
  letter, a badge on the page says the agent is at work, and there is a pause after every action. It exists so a
  person can follow; it is not an attempt to pass as one.
* **Step**: one step, then it waits for **Next step**.

### Permissions

Every action belongs to one of seven kinds: open pages and search; click, type and choose; open and switch tabs;
close tabs; submit, send, buy or delete; use saved logins and type into password fields; bookmarks, downloads and
zoom. Each kind is set to *Allow*, *Ask me* or *Never* under **Settings**, with three presets:

* **Ask before every action**: nothing happens on a page until you allow it.
* **Ask for sensitive actions** (default): clicks and typing go ahead; it asks before submitting, logging in,
  closing tabs, downloads and bookmarks.
* **Bypass permissions**: nothing is asked. The agent submits, closes tabs and logs in with the logins you saved.

A question shows what is about to be done; you can allow it once, allow that kind for the rest of the task, or
stop. A question whose page changes under it is withdrawn rather than left standing.

Two things hold in every mode, bypass included:

* A secret is only typed on the site it was saved for. A password saved for `example.com` is not given to a
  page on another host, whatever the page says it is.
* A page that asks whether you are human is handed back to you. The agent does not attempt it; the task waits
  with **Continue** until you have done it yourself.

### Real mouse and keyboard (2.2.0)

Clicks, hovering and typing go through the browser's own input (`chrome.debugger`), so controls
that ignore events made by a script work too. Chrome shows a "debugging" bar while a task
does this; its Cancel button stops the task. Date fields, colour fields and native drop-downs are still set by script,
as is any control that something covers. **Settings → Use the real mouse and keyboard** turns it off.

A misspelt name is read as the closest word on the page and the log says so. `Find me ...`, `Search youtube for ...`
and `Open youtube` are understood for a short list of well-known sites; a search on a site uses that site's search box.

### Memory

**Memory** lists what the agent knows about you: facts (`email`, `age`, `password` for a site, …) and the
rules it always follows. Add a fact in the form or by writing `Remember my … is …`. A fact marked secret is
hidden in the list, never written to a log, a report or a kept instruction (the sentence that taught it is
rewritten to `[saved in memory]` at once), and needs the site it belongs to. A fact can be kept until the
browser closes instead of for good. **Forget** removes one line; **Forget everything** removes all.

Facts are stored by Chrome in this browser profile (`chrome.storage.local`, or `chrome.storage.session` for the
ones that end with the browser). They are not encrypted beyond what the profile itself is: treat the profile
like a password manager without a master password, and use the session option for anything you would not
leave on the machine.

The respondent profile of the survey skill is read from the same facts (`age`, `gender`, `country`,
`employment`, `education`, `interests`, `attitude`, …), with the old defaults where a fact is missing.

## How it works

```
your words ──► core/intent.js ──► steps ──► engine.js ──► chrome.tabs / chrome.scripting
                intent model                  permissions        │
                + grammar                     memory             ▼
                                                           core/scan.js   every control on the page, named
                                                           core/ground.js yes/no facts about each control for this step
                                                           grounding model picks one
                                                           core/act.js    uses it
```

* **Intent model** (`GBX_AGENT.intent`): a Tsetlin Machine over the words of a sentence, 46 classes (45 kinds
  of step and "not understood"). The model proposes; a small grammar reads the details (which button, what
  text, which tab) and a kind whose details cannot be read is passed over for the next best. That grammar is
  also what keeps a misfire harmless: no kind of step is accepted without the words that name it.
* **Grounding model** (`GBX_AGENT.ground`): a Tsetlin Machine that says, for one control and one step, "this
  is the one" or not. Its facts are things like *its name is exactly the words asked for*, *it is a button*,
  *it is the second of the matches*, *it is next to what was named*, *it is in the open dialog*. The best
  control wins; if none scores above zero the step waits for the page and then fails with the closest names.
* **Survey skill**: the policy and text models of versions 1.x, unchanged, behind `Fill in the form` and
  `Answer the survey`.
* **Engine** (`engine.js`): runs in the side panel page, so tasks run while the panel or the dashboard is open.
  It follows links into new tabs, notices closed tabs, waits for pages to load, retries a missing control until
  a timeout, and asks for permission by kind of action.

Training is offline and uses generated data only: `node train/gen_data.cjs` writes sentences from phrase
templates and made-up pages labelled by a hand-written teacher; `python train/train_agent.py` trains the two
Tsetlin Machines and, for comparison, a one-hidden-layer neural network on the same features. The neural
baseline ships in the extension (**Settings → Decisions are made by**) so the two can be compared on any page;
it has no rules to show.

## Measured

See `docs/BENCHMARK.md` for the comparison with the neural baseline and `docs/RESEARCH.md` for the review of
open-source projects that preceded this version.

## Limits

* It reaches the kinds of goal in the table above. For "book me a flight" it opens a place to book; it does not compare,
  choose or fill in the booking.
* The intent model is weaker than the neural baseline on phrasings unlike its training templates. When a
  sentence is not understood, the plan says so before anything runs; rephrase with a plain verb.
* Real input needs the tab in front. In a background tab (**New tab** tasks) controls are used by script, which some
  sites ignore and which does not open menus that depend on the browser's own hover state.
* The benchmark figures were measured before real input was added.
* Pages the browser does not let extensions read (`chrome://`, the Web Store, the new-tab page) cannot be worked on.
* File uploads, drag and drop, drawing, and anything inside a cross-origin frame the extension cannot enter are
  not supported.
* Tasks stop when the panel and the dashboard are both closed.
* Many shops refuse automated browsers; in the tests Komplett, Prisjakt, Proshop and NetOnNet did. The agent leaves them and says so.
  A price comparison takes the price written largest and leaves out accessories by how they are named. It can be wrong: look before buying.
* The benchmark is local. `tests/run_live.py` tries 26 requests on real sites, from "open the first result" to comparing shops. On 21 December 2026
  19 everyday ones finished in each of three rounds in a row, and then all of the 25 there were at the time. These requests were also
  used to find and fix faults, so expect less on requests and sites it has never seen. Reading Google's results was tested only on a copy of such a page.
