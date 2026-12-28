# Other people's work in Glassbox Agent

Glassbox Agent is released under the MIT License (see `LICENSE`). These parts come from others, under their own licences. Thank you to all of them.

## In the extension, unchanged

| File | What it is | Licence |
|---|---|---|
| `lib/pdfjs/` | [PDF.js](https://github.com/mozilla/pdf.js), Copyright Mozilla Foundation | Apache-2.0, text in `lib/pdfjs/LICENSE` |
| `core/Readability.js` | [Readability](https://github.com/mozilla/readability) 0.6.0, Copyright (c) 2010 Arc90 Inc | Apache-2.0 |
| `core/finder.js` | [@medv/finder](https://github.com/antonmedv/finder) 4.0.2, Copyright (c) 2018 Anton Medvedev | MIT |
| `panel/atkinson.woff2` | [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), Copyright The Atkinson Hyperlegible Next Project Authors | SIL OFL 1.1, text in `panel/atkinson-OFL.txt` |

## In the extension, shortened or rewritten

| File | Made from | Licence |
|---|---|---|
| `core/world_words.js`, `data/words/` | Translations of [Chromium](https://chromium.googlesource.com/chromium/src), Copyright The Chromium Authors | BSD-3-Clause |
| `data/words/` | Texts of the [Android](https://android.googlesource.com) apps, Copyright The Android Open Source Project | Apache-2.0 |
| `data/words/` | [MASSIVE](https://github.com/alexa/massive) 1.1, Copyright Amazon.com, Inc. or its affiliates | CC BY 4.0 |
| `data/words/` | [Solidus](https://github.com/solidusio/solidus) and [solidus_i18n](https://github.com/solidusio-contrib/solidus_i18n), Copyright Solidus Team, Spree Commerce Inc. and contributors | BSD-3-Clause |
| `data/words/` | [Django](https://github.com/django/django), Copyright (c) Django Software Foundation and individual contributors | BSD-3-Clause |
| `data/words/` | [Zulip](https://github.com/zulip/zulip), Copyright Kandra Labs, Inc. and contributors | Apache-2.0 |
| `data/words/` | [Jitsi Meet](https://github.com/jitsi/jitsi-meet), Copyright 8x8, Inc. and contributors | Apache-2.0 |
| `data/words/` | [id-tagging-schema](https://github.com/openstreetmap/id-tagging-schema), Copyright OpenStreetMap contributors | ISC |
| `data/words/`, `data/sites.txt`, `data/sites_other.txt` | [Wikidata](https://www.wikidata.org) | CC0 1.0 |
| `data/alike.txt` | [Open English WordNet](https://en-word.net) 2026, Copyright the Open English WordNet team, derived from Princeton WordNet, Copyright 2006 Princeton University | CC BY 4.0, WordNet License |
| `data/sites.txt`, `data/sites_other.txt` | [Kagi Bangs](https://github.com/kagisearch/bangs), Copyright (c) 2024 Kagi Search | MIT |
| `data/sites.txt`, `data/sites_other.txt` | [Majestic Million](https://majestic.com/reports/majestic-million), only as a weight from 0 to 99 | CC BY 3.0 |
| `core/tlds.js`, `data/sites.txt` | IANA list of top-level domains | public list |
| `core/autofill_words.js`, `core/apc.js` | Form patterns and field numbers of Chromium, Copyright The Chromium Authors | BSD-3-Clause |
| `core/apc.js` | A rule of [Stagehand](https://github.com/browserbase/stagehand), Copyright (c) 2024 Browserbase Inc. | MIT |
| `core/settle.js` | A rule of [browser-use](https://github.com/browser-use/browser-use) 1.0.12, Copyright (c) 2024 Gregor Zunic | MIT |
| `core/press.js` | The order of events in [user-event](https://github.com/testing-library/user-event) 14.6.15, Copyright (c) 2020 Giorgio Polvara | MIT |
| `core/address.js` | Address data of [libaddressinput](https://github.com/google/libaddressinput), Google | CC BY 4.0 |
| `core/phones.js` | [libphonenumber](https://github.com/google/libphonenumber), Copyright The Libphonenumber Authors | Apache-2.0 |
| `core/passwords.js`, `data/change_password.txt` | [password-manager-resources](https://github.com/apple/password-manager-resources), Copyright (c) 2019-2026 Apple Inc. | MIT |
| `data/delete_account.txt` | [JustDeleteMe](https://github.com/jdm-contrib/jdm) | MIT |

Weather is read on [yr.no](https://www.yr.no) (Norwegian Meteorological Institute and NRK), exchange rates come from the [reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) of the European Central Bank. Neither is part of the extension.

The widths of the letters in `core/paper.js` are those of the standard PDF font Helvetica.

## What the rules were trained on

| Data | Used for | Licence |
|---|---|---|
| [Mind2Web](https://github.com/OSU-NLP-Group/Mind2Web), Deng and others, 2023 | which control comes next (`core/rank_model.js`, `core/rare.js`, `core/like.js`) | CC BY 4.0 |
| [WebChain](https://huggingface.co/datasets/webagentlab/webchain) | the same | CC BY 4.0 |
| 82 open icon sets in the form of [Iconify](https://github.com/iconify/icon-sets), named below | what a small picture on a button means (`core/icon_model.js`) | see below |

The data itself is not in this repository. The other lists were trained on examples made by the scripts in `train/`.

The pictures themselves are not in this repository either; only the clauses that were learned from them. The sets and their authors:

| Licence | Sets |
|---|---|
| MIT | Akar Icons (Arturo Wibawa); Ant Design Icons (HeskeyBaozi); Bootstrap Icons (The Bootstrap Authors); BoxIcons v2 (Boxicons); BoxIcons v2 Solid (Boxicons); Bytesize Icons (Dan Klammer); Charm Icons (Jay Newey); Clarity (VMware); Element Plus (Element Plus); Eva Icons (Akveo); Feather Icon (Megumi Hano); Feather Icons (Cole Bemis); Flowbite Icons (Themesberg); Fluent UI System Icons (Microsoft Corporation); FormKit Icons (FormKit, Inc); Foundation (Zurb); Framework7 Icons (Vladimir Kharlampidi); HeroIcons (Refactoring UI Inc); Huge Icons (Hugeicons); Humbleicons (Jiří Zralý); Iconoir (Luca Burgio); Icons8 Windows 8 Icons (Icons8); IonIcons (Ben Sperry); Jam Icons (Michael Amprimo); Lineicons (Lineicons); Lsicon (Wis Design); Majesticons (Gerrit Halfmann); Material Line Icons (Vjacheslav Trushkin); Meteor Icons (zkreations); Mono Icons (Mono); Myna UI Icons (Praveen Juge); Nimbus (Linkedstore S.A.); Octicons (GitHub); Open Iconic (Iconic); Phosphor (Phosphor Icons); Pixelarticons (Gerrit Halfmann); Prime Icons (PrimeTek); ProIcons (ProCode); Quill Icons (Casper Lourens); Radix Icons (WorkOS); Raphael (Dmitry Baranovskiy); SidekickIcons (Andri Soone); Simple line icons (Sabbir Ahmed); Stash Icons (Pingback LLC); TDesign Icons (TDesign); Tabler Icons (Paweł Kuna); Teenyicons (smhmd); WeUI Icon (WeUI); Zondicons (Steve Schoger); css.gg (Astrit); uiw icons (liwen0526) |
| Apache-2.0 | Carbon (IBM); Google Material Icons (Material Design Authors); Grommet Icons (Grommet); IconPark Outline (ByteDance); IconPark Solid (ByteDance); Line Awesome (Icons8); Mage Icons (MageIcons); Material Design Icons (Pictogrammers); Material Symbols (Google); Memory Icons (Pictogrammers); MingCute Icon (MingCute Design); Remix Icon (Remix Design); Unicons (Iconscout); Unicons Solid (Iconscout); Unicons Thin Line (Iconscout); Vaadin Icons (Vaadin) |
| CC BY 4.0 | Basil (Craftwork); Codicons (Microsoft Corporation); CoreUI Free (creativeLabs Łukasz Holeczek); Font Awesome 5 Regular (Dave Gandy); Font Awesome 5 Solid (Dave Gandy); Font Awesome 6 Regular (Dave Gandy); Font Awesome 6 Solid (Dave Gandy); Guidance (Streamline); IconaMoon (Dariush Habibpour); Solar (480 Design); Subway Icon Set (Mariusz Ostrowski); coolicons v4 (Kryston Schwarze) |
| ISC | Lucide (Lucide Contributors) |
| BSD-3-Clause | Rivet Icons (Indiana University) |
| Unlicense | System UIcons (Corey Ginnivan) |

## Used for tests only, not included

[WebArena-Infinity](https://github.com/web-arena-x/webarena-infinity) (MIT), [MiniWoB++](https://github.com/Farama-Foundation/miniwob-plusplus) (MIT), [WARC-Bench](https://github.com/sanjari-orb/warc-bench) (MIT), [REAL](https://github.com/agi-inc/agisdk).

## Licence texts

**MIT** (for the parts marked MIT above, with the copyright lines given there): the text in `LICENSE`.

**ISC**: Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies. The software is provided "as is" and the author disclaims all warranties with regard to this software including all implied warranties of merchantability and fitness. In no event shall the author be liable for any special, direct, indirect, or consequential damages or any damages whatsoever resulting from loss of use, data or profits, whether in an action of contract, negligence or other tortious action, arising out of or in connection with the use or performance of this software.

**BSD-3-Clause** (Chromium, Solidus, Django, with the copyright lines given above):

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

This software is provided by the copyright holders and contributors "as is" and any express or implied warranties, including, but not limited to, the implied warranties of merchantability and fitness for a particular purpose are disclaimed. In no event shall the copyright holder or contributors be liable for any direct, indirect, incidental, special, exemplary, or consequential damages (including, but not limited to, procurement of substitute goods or services; loss of use, data, or profits; or business interruption) however caused and on any theory of liability, whether in contract, strict liability, or tort (including negligence or otherwise) arising in any way out of the use of this software, even if advised of the possibility of such damage.

**Apache-2.0**: https://www.apache.org/licenses/LICENSE-2.0 (a copy stands in `extension/lib/pdfjs/LICENSE`).
**CC BY 4.0**: https://creativecommons.org/licenses/by/4.0/   **CC BY 3.0**: https://creativecommons.org/licenses/by/3.0/   **CC0 1.0**: https://creativecommons.org/publicdomain/zero/1.0/
