# Research: what can be reused for a Tsetlin browser agent

Checked on 2026-12-21. Licences, languages and file sizes come from the GitHub, npm and Hugging Face APIs on that date. Anything marked *unverified* was not confirmed from a source opened during this review.

## Summary

Findings of the review. What was then done is under Decisions.

1. No LLM browser agent is reusable as a whole. The one piece worth taking is the injected interactive-element script `buildDomTree.js` (browser-use 0.1–0.2, MIT; nanobrowser v0.1.x, Apache-2.0): one plain-JS file, no build step. Both projects have since deleted it, so it must be taken from an old tag.
2. For accessible names, `dom-accessibility-api` (MIT, no dependencies, about 21 KB core file) fits. Playwright's equivalent is TypeScript, axe-core is 654 KB, and `chrome.debugger` shows a warning bar in every window.
3. Record/replay tools give us a vocabulary, not code: the 14 step types of `@puppeteer/replay` and the Selenese command list are a ready-made label set for the intent classifier and a task file format.
4. MiniWoB++ (MIT, `pip install miniwob`, 130 static task pages) is the only benchmark light enough to run. Mind2Web (CC-BY-4.0) is usable offline as grounding training data. The rest are too heavy or licence-restricted.
5. Train with TMU or green-tsetlin (both MIT) and keep our own JSON clause export and JS inference. No JavaScript Tsetlin library is worth adopting, and no prior Tsetlin work on web tasks was found.

## LLM browser agents

| Project | What it is | Licence | Reusable part | Verdict |
|---|---|---|---|---|
| browser-use | Python agent; 1.0 has the LLM write Python over CDP | MIT | `browser_use/dom/buildDomTree.js` at tag 0.1.40 (31 KB) and 0.2.5 (50 KB). Gone by 0.7.0 (Python/CDP snapshot); 1.0 has no `dom/` directory | Reuse the old script, pinned to a tag |
| nanobrowser | Chrome MV3 extension, TypeScript, multi-agent LLM | Apache-2.0 | `chrome-extension/public/buildDomTree.js` at v0.1.5–v0.1.13 (45–52 KB), already used from an extension. Absent on current master | Alternative source for the same script; the rest needs an LLM and a build |
| Skyvern | Python, LLM plus vision | AGPL-3.0 | None | Rejected: licence and architecture |
| Stagehand | TypeScript on Playwright/CDP | MIT | None without an LLM (*internals unverified*) | Ideas only |
| LaVague | Python; last push January 2025 | Apache-2.0 | None | Rejected: inactive, LLM-bound |
| Agent-E | Python on Playwright | MIT | DOM distillation idea (*unverified*) | Ideas only |
| SeeAct | Python, multimodal LLM grounding | OpenRAIL-S | None; licence has use restrictions | Rejected as code |
| WebVoyager | Python, screenshot LLM agent; last push March 2024 | Apache-2.0 | Task list only | Rejected |

The content of `buildDomTree.js` was not re-read here. By its file name and use it returns the visible interactive elements with an index each; its output fields must be checked before mapping them to grounding features.

## Observation layer

| Project | What it is | Licence | Reusable part | Verdict |
|---|---|---|---|---|
| Playwright injected scripts | `packages/injected/src/ariaSnapshot.ts` (22 KB), `roleUtils.ts` (64 KB), `injectedScript.ts` (86 KB) | Apache-2.0 | Role and name computation, ARIA snapshot format | Ideas only: TypeScript, needs a build step |
| dom-accessibility-api 0.7.1 | W3C accessible name and description computation | MIT | `dist/accessible-name-and-description.js` (21 KB), `getRole`; no dependencies | Reuse. The dist is split into modules, so a one-off manual concatenation is needed (*loading in MV3 not tested*) |
| axe-core 4.14.1 | Accessibility audit engine | MPL-2.0 | `axe.min.js`, one file, 654 KB, no dependencies | Rejected: thirty times larger for the same name computation |
| chrome.debugger | CDP from an extension; the Accessibility domain is allowed | Chrome API | Full browser accessibility tree | Rejected as default: needs the `debugger` permission and "Chrome displays a warning bar in every browser window"; opening DevTools detaches it |

## Record/replay and command vocabularies

| Project | What it is | Licence | Reusable part | Verdict |
|---|---|---|---|---|
| @puppeteer/replay 4.0.2 | Chrome DevTools Recorder format and runner | Apache-2.0 | Step types: change, click, close, customStep, doubleClick, emulateNetworkConditions, hover, keyDown, keyUp, navigate, scroll, setViewport, waitForElement, waitForExpression. Selector types: css, aria, text, xpath, pierce | Reuse the schema as our plan format; the runner needs Puppeteer |
| Selenium IDE | Recorder with Selenese commands | Apache-2.0 | `packages/side-model/src/Commands.ts` (24 KB command table) | Reuse the vocabulary for intent labels (*command list not read line by line*) |
| rrweb 2.4.1 | DOM mutation recorder | MIT | None: 6.9 MB unpacked, 8 dependencies, records mutations rather than actions | Rejected |
| Automa | Workflow extension (Vue) | AGPL plus commercial | Block catalogue as inspiration | Rejected as code |

## Benchmarks and datasets

| Project | What it is | Licence | Reusable part | Verdict |
|---|---|---|---|---|
| MiniWoB++ (Farama) | "Over 100" synthetic web tasks, Gymnasium API | MIT | Task pages in `miniwob/html/miniwob/*.html` (130 files, 0.58 MB) with shared `miniwob/html/core/` (`core.js` 22 KB, d3, jQuery UI; 1.1 MB) and `html/common/`; `html/flight/` is separate | Use. The Python side needs Python 3.10+, Selenium and matching Chrome/ChromeDriver, documented for Linux and macOS only |
| Mind2Web | 2,350 tasks on 137 real sites, recorded traces | Code MIT, data CC-BY-4.0 | Offline (instruction, candidates, target) triples | Use a subset for grounding training |
| WebLINX | 100K interactions, about 2,300 demonstrations | Code Apache-2.0, data CC-BY-NC-SA-4.0 | Dialogue-driven traces | Rejected: non-commercial, conversational |
| WebArena | 812 tasks on self-hosted Docker sites | Apache-2.0 | None at our scale | Rejected: too heavy |
| WebShop | Shopping simulator, about 12K instructions | MIT | None | Rejected: single domain, needs a server |
| BrowserGym | Gym wrapper over MiniWoB, WebArena and others | Apache-2.0 | Python/Playwright harness | Not needed |

Running tasks from static files: the pages are plain HTML with relative script includes, and the package also ships `miniwob/http_server.py`. Opening them by `file://` and reading the reward from `core.js` is expected to work but is *unverified*; confirm on first run, along with whether the pip wheel contains the `html` directory.

Published MiniWoB++ averages, as quoted in the WebGUM paper: human 93.5%; CC-Net 32.0% with supervised learning alone on 2.4 million demonstration episodes and 93.5% with reinforcement learning added; WGE 64.6%; WebN-T5 (3B parameters) 48.4%; WebGUM 94.2% on 56 tasks. CC-Net and WGE are the non-LLM reference points. A figure for DOM-Q-NET was not found. A small model without millions of demonstrations should be compared with WGE and supervised CC-Net, on a task subset.

## Tsetlin Machine libraries and prior work

| Project | What it is | Licence | Reusable part | Verdict |
|---|---|---|---|---|
| TMU (cair/tmu) | Reference Python library with C/CUDA; coalesced, weighted, convolutional, regression variants | MIT | Offline training, clause access | Use for training |
| green-tsetlin | `pip install green-tsetlin`, C core "intended for production" | MIT | Training plus export (*export format unverified*) | Second choice |
| pyTsetlinMachine | Older C/Python library; last push April 2025 | MIT | None beyond TMU | Rejected: superseded |
| @wlearn/tsetlin | WASM port of the TMU C core, CommonJS | MIT | In-browser fit and predict; binary model format, no clause export | Rejected: opaque binary, 1 star |
| Other JS ports | anon767/TsetlinMachine (2019), an XOR demo | None stated | None | Rejected: no licence |

Prior work found: the original Tsetlin Machine (arXiv 1804.01508); interpretable text classification with clauses (Yadav et al. 2021, arXiv 2104.06901; Bhattarai et al. on fake news); a 2026 Findings of ACL paper that gives each sub-intent its own clause pool (arXiv 2604.12223); contextual bandits (NeurIPS 2022, arXiv 2202.01914); and value-based reinforcement learning with a regression Tsetlin Machine (Applied Intelligence 2023). Nothing was found on Tsetlin Machines for web navigation or element grounding.

## Small JS NLP helpers

| Project | What it is | Licence | Reusable part | Verdict |
|---|---|---|---|---|
| compromise 14.22.0 | Rule-based English NLP | MIT | Full build 353 KB; tokeniser-only build 95 KB | Not worth it: a verb lexicon and a few slot patterns cover our instruction grammar |

## Decisions

What was done in version 2.0.0, after this review.

**Reused as code**
- Nothing was vendored. `buildDomTree.js` has been deleted upstream and would have to be taken from an old tag and reviewed line by line; `dom-accessibility-api` computes more of the accessible-name algorithm than the word-match features need. `core/scan.js` (about 110 lines) was written instead. It follows the same two ideas: list what is interactive, including elements that only carry a pointer cursor, and name each control in the order the accessible-name rules use (labelled-by, label, own text, alternative text, title, placeholder).
- Training stays on the project's own `gbx/tm.py` and `tm_fast.c`. The on-demand rule for negated literals (TMU calls the strict form `feature_negation=False`) was added to the C trainer, and its literal budget was made a real cap.

**Reused as ideas**
- The step types of `@puppeteer/replay` and the Selenese command names shaped the 45 step types of the intent model.
- A compact, role-based description of the page, as in Playwright's ARIA snapshot, is what `gbxScan()` returns and what the Browser view shows.

**Benchmark**
- A local test site and 45 hand-written tasks (`bench/`), run through the loaded extension for both models. See `docs/BENCHMARK.md`.
- MiniWoB++ is the natural external check and was not run: its pages load from static files, but its episode and reward plumbing has not been wired to the extension. Mind2Web was not used either.

**Rejected**
- Skyvern and Automa (AGPL); SeeAct (restricted-use licence); Stagehand, LaVague, Agent-E, WebVoyager (nothing left once the LLM is removed).
- axe-core and rrweb (size); `chrome.debugger` (warning bar in every window); Playwright injected scripts (build step).
- WebArena, WebShop, BrowserGym (infrastructure); WebLINX (non-commercial data).
- All JavaScript Tsetlin ports; compromise.

## Sources

Opened directly:
- https://github.com/Farama-Foundation/miniwob-plusplus
- https://api.github.com/repos/Farama-Foundation/miniwob-plusplus/git/trees/main?recursive=1
- https://api.github.com/repos/browser-use/browser-use (also `/tags`, `/git/trees/main`, `/contents/browser_use/dom` at tags 0.1.40, 0.2.5, 0.5.0, 0.7.0)
- https://raw.githubusercontent.com/browser-use/browser-use/main/MIGRATING.md
- https://api.github.com/repos/nanobrowser/nanobrowser (also `/tags`, `/contents/chrome-extension/public` at v0.1.5, v0.1.10, v0.1.13)
- https://api.github.com/repos/{owner}/{repo} for Skyvern-AI/skyvern, browserbase/stagehand, lavague-ai/LaVague, EmergenceAI/Agent-E, OSU-NLP-Group/SeeAct, MinorJerry/WebVoyager, microsoft/playwright, eps1lon/dom-accessibility-api, dequelabs/axe-core, SeleniumHQ/selenium-ide, rrweb-io/rrweb, puppeteer/replay, AutomaApp/automa, OSU-NLP-Group/Mind2Web, web-arena-x/webarena, McGill-NLP/weblinx, princeton-nlp/WebShop, ServiceNow/BrowserGym, cair/tmu, cair/pyTsetlinMachine, spencermountain/compromise
- https://api.github.com/repos/{owner}/{repo}/license for AutomaApp/automa, ServiceNow/BrowserGym, OSU-NLP-Group/SeeAct
- https://api.github.com/search/repositories?q=green-tsetlin and `?q=tsetlin+machine+language:JavaScript`
- https://raw.githubusercontent.com/puppeteer/replay/main/src/Schema.ts
- https://raw.githubusercontent.com/cair/tmu/main/README.md
- https://raw.githubusercontent.com/ooki/green_tsetlin/master/README.md
- https://raw.githubusercontent.com/wlearn-org/tsetlin-wasm/main/README.md
- https://registry.npmjs.org/{package}/latest for dom-accessibility-api, axe-core, compromise, rrweb, @puppeteer/replay
- https://unpkg.com/axe-core/axe.min.js, https://unpkg.com/compromise/builds/compromise.js, https://unpkg.com/compromise/builds/one/compromise-one.cjs, https://unpkg.com/dom-accessibility-api/dist/accessible-name-and-description.js
- https://huggingface.co/api/datasets/osunlp/Mind2Web and https://huggingface.co/api/datasets/McGill-NLP/WebLINX
- https://ar5iv.labs.arxiv.org/html/2305.11854 (WebGUM; MiniWoB++ comparison table)
- https://developer.chrome.com/docs/extensions/reference/api/debugger

Seen only as search-result summaries, not opened:
- https://arxiv.org/pdf/1804.01508
- https://arxiv.org/pdf/2104.06901
- https://arxiv.org/pdf/2604.12223
- https://arxiv.org/pdf/2202.01914
- https://link.springer.com/content/pdf/10.1007/s10489-022-04297-3.pdf
- https://arxiv.org/pdf/2402.05930v2 (WebLINX; dataset size comparison)
- https://arxiv.org/pdf/2412.05467 (BrowserGym)
