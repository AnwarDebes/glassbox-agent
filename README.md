# Tsetlin Agent

A Chrome extension that does things in your browser from instructions in plain words: open pages, click, type,
fill forms, log in, work across tabs, read things out. Every choice is made by a Tsetlin Machine and shown
with the rule behind it, and everything it knows about you is a list you can edit and delete.

Give it a goal ("find the latest video from MrBeast") and a Tsetlin Machine planner picks one action after another, from what
it sees, until the goal is reached.

It began as a survey answerer (versions 1.x); answering a survey is now one of its skills.

* `surveyagent/extension/` is the extension. Load it unpacked in Chrome (`chrome://extensions`, Developer mode).
* `surveyagent/docs/AGENT.md` explains what it can do, the paces, permissions and memory, and how it works.
* `surveyagent/docs/BENCHMARK.md` compares the Tsetlin agent with a small neural network agent.
* `surveyagent/docs/RESEARCH.md` reviews the open-source projects that were considered for reuse.
* `surveyagent/docs/HANDOVER.md` and `surveyagent/README.md` describe the survey skill and its training.
* `surveyagent/train/` and `surveyagent/bench/` hold the training and benchmark code; `gbx/tm.py` is the Tsetlin Machine.

Use it on your own accounts and on sites you are allowed to automate. A page that asks whether you are human
is always handed back to you.

The 1.x code was exported on 20 December 2026 from commit `4463a5e` of the local branch
`feat/tsetlin-survey-agent` in `glassbox-studio`.
