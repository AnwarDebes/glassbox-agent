# Tsetlin Survey Agent

A Chrome extension that answers the survey on the current page. Actions are chosen by a Tsetlin Machine, or by rules made from instructions you write,
and each is shown with the rule behind it. For testing surveys you own or that exist for testing.

* `surveyagent/extension/` is the extension (load it unpacked in Chrome).
* `surveyagent/` holds the training and test code, the trained models and the documentation.
* `gbx/tm.py` is the Tsetlin Machine used for training and for inference in Python.

Start with `surveyagent/docs/HANDOVER.md`, which describes everything, and `surveyagent/README.md`.

Exported on 20 December 2026 from commit `4463a5e` of the local branch `feat/tsetlin-survey-agent`
in `glassbox-studio`.
