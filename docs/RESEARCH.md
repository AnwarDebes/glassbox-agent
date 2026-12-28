# What this builds on

## The question

Agents that work in a browser nearly always ask a large language model what to do next. That takes seconds for each step, costs money or a big graphics card, sends the page to a
server, and gives no reason that can be checked. This project asks how far one gets without: with rules a person can read, on the computer in front of you, in milliseconds.

A search of papers, code and data sets, last repeated on 21 December 2026, found no earlier work that uses Tsetlin Machines to operate websites. If you know of one, please open an issue; it will be named here.

## Tsetlin Machines

A Tsetlin Machine is a set of clauses in propositional logic, found by many small learning automata that are rewarded for including the right conditions
([Granmo, 2018](https://arxiv.org/abs/1804.01508)). It has been used for text ([Yadav and others, 2021](https://arxiv.org/abs/2104.06901)), for choosing between actions
([contextual bandits, 2022](https://arxiv.org/abs/2202.01914)) and for telling requests apart ([one clause pool for each sub-intent, 2026](https://arxiv.org/abs/2604.12223)).

Earlier work by the author that shaped this one, all of it public:

| Repository | What was taken over |
|---|---|
| [glassbox-lm](https://github.com/AnwarDebes/glassbox-lm) | Clauses over counted word tables can choose a next action about as well as a text encoder, in a thousandth of the time. Facts about what has been done already help more than more rules. |
| [lucid](https://github.com/AnwarDebes/lucid) | A map of what was tried where, and giving up a way after a number of steps that brought nothing new. |
| [reins](https://github.com/AnwarDebes/reins) | Repair an act that breaks a rule instead of refusing the whole task. |
| [trace](https://github.com/AnwarDebes/trace) | A guard has to answer in less than a millisecond, or people switch it off. |
| [ConfTM](https://github.com/AnwarDebes/ConfTM) | Votes only help when they mean a probability. |
| [lifelong-tm](https://github.com/AnwarDebes/lifelong-tm) | Learning from single examples, each of which can be taken back. |

## What was tried and what stayed

* **Choosing the next control.** A small neural network and lists of clauses were trained on the same recorded tasks. The best list (Tsetlin clauses and clauses grown one condition
  at a time, votes fitted together) was right more often than the network, on websites neither had seen. The numbers are in [BENCHMARKS.md](BENCHMARKS.md). Automata alone came close to the mixed list, with more clauses.
* **Whole numbers as votes** cost several points when the task is to put a hundred controls in order. The votes are fitted real numbers now.
* **A learned rule list alone** finishes few whole tasks, because one wrong step in ten is enough to fail. What made whole tasks work was the search over what the page itself explains
  ([HOW-IT-WORKS.md](HOW-IT-WORKS.md)). The learned list is one vote in it.
* **Learned guards** that refuse an act were left out: too many good acts were held back. The guards are plain rules that can be switched off.
* **Learning by being shown** needs no training at all: a list of steps in the words of the page, with the changing parts found by comparing two sentences.

## Open source that was read or tried

Nearly all of these need a language model to choose the step. What could be taken over is the craft around it.

| Project | Licence | What it gave |
|---|---|---|
| [browser-use](https://github.com/browser-use/browser-use) | MIT | when a page counts as quiet; real input while a window is hidden |
| [Playwright](https://github.com/microsoft/playwright) | Apache-2.0 | how input is sent and checked; the tests here run on it |
| [Stagehand](https://github.com/browserbase/stagehand) | MIT | finding controls that only a script knows of |
| [user-event](https://github.com/testing-library/user-event) | MIT | the right order of events for a press |
| [Chromium](https://chromium.googlesource.com/chromium/src) | BSD-3-Clause | patterns for form fields in 19 languages; translations of common labels |
| [Readability](https://github.com/mozilla/readability) | Apache-2.0 | the text of an article |
| [@puppeteer/replay](https://github.com/puppeteer/replay), [Selenium IDE](https://github.com/SeleniumHQ/selenium-ide) | Apache-2.0 | which kinds of steps a recording needs |
| [Skyvern](https://github.com/Skyvern-AI/skyvern), [Automa](https://github.com/AutomaApp/automa) | AGPL-3.0 | read about, nothing taken because of the licence |
| [SeeAct](https://github.com/OSU-NLP-Group/SeeAct), [LaVague](https://github.com/lavague-ai/LaVague), [Agent-E](https://github.com/EmergenceAI/Agent-E), [WebVoyager](https://github.com/MinorJerry/WebVoyager), [Nanobrowser](https://github.com/nanobrowser/nanobrowser) | several | read about, nothing left to take once the language model is gone |
| [TMU](https://github.com/cair/tmu), [green-tsetlin](https://github.com/ooki/green_tsetlin) | MIT | compared; the trainer in `train/` is our own, small enough to read |

What is really inside the extension is listed in [THIRD_PARTY.md](../THIRD_PARTY.md).

## Data and benchmarks

[Mind2Web](https://osu-nlp-group.github.io/Mind2Web/) and [WebChain](https://huggingface.co/datasets/webagentlab/webchain) for learning,
[MiniWoB++](https://miniwob.farama.org), [WebArena-Infinity](https://github.com/web-arena-x/webarena-infinity), [WARC-Bench](https://github.com/sanjari-orb/warc-bench) and [REAL](https://github.com/agi-inc/agisdk) for testing.
Left out because of their terms or their size: WebLINX (not for commercial use), WebShop, the full WebArena.

## What it cannot do, and why

* **What is only implied.** "Make this look more professional" names no control and no value. A language model can guess; this agent says that it found nothing that fits.
* **Pictures.** It reads names, not images. A button that is only a drawing without a name is a gap.
* **Long texts of its own.** It fills in letters and messages from what you say and from templates. It does not write essays.
