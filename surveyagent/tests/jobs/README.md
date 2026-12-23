# Practice material: finding jobs and filling in forms

A job market, forty web forms and sixteen CVs, each with a file that says what is true. It was written without looking at the program it is meant to measure, and should be kept that way: do not change a form to make it easier to read.

Everything is invented: employers, people, schools and streets. E-mail and web addresses end in `.example`, and the phone numbers are ones that are not in use or are set aside for films and books. Nothing leaves the machine.

| | |
|---|---|
| `jobsite.py`, `jobsite_parts/` | the job market: 82 ads (42 Norwegian, 40 English) and 21 ways to apply |
| `forms/`, `forms_truth.json` | 40 forms (22 job applications, 18 others) with 656 fields |
| `cvs/`, `cvs_truth.json` | 16 CVs as text (8 Norwegian, 8 English), three of them also as Word files and three as PDF |
| `check_jobsite.py`, `check_static.py` | shows that all of it works and that the truth is right |
| `make_cv_files.py` | makes the Word and PDF files again |

The job market needs Python 3.9 or later and nothing else. The checks also need Playwright with Chromium.

    python jobsite.py --port 8790          look at it in a browser; applications are printed as they come in
    python check_jobsite.py                all checks, about three minutes
    python check_jobsite.py --all-jobs     fills in the form of every single job
    python check_jobsite.py --only wizard,forms

## The job market

```python
from jobsite import JobSite

with JobSite() as site:              # or start() and stop(); port=0 finds a free one
    open_browser(site.base_url)
    site.jobs                        # the truth about each ad: title, employer, skills, deadline, form ...
    site.applications[-1]            # job_id, form_id, fields, files, time, reference, email
    site.attempts                    # every try to send, also those refused: "errors", "duplicate", "honeypot"
    site.fields_for(42005)           # each field of that form: name, key, label, options, required, answer_from
    site.mails                       # e-mails the site "sent", for example the code for a new account
    site.reset()                     # forget what was sent in
```

`answer_from` says where an honest answer comes from: `cv`, `profile` (wishes such as pay and start date), `person` (nobody but the person can know) or `leave` (leave it alone: honeypots and talent pools). Dates are counted from today; `JobSite(today="2027-03-01")` fixes them.

| Flow | What is special | Jobs |
|---|---|---|
| `onepage` | one long page, about 30 fields; the file must be chosen again after an error | 41010 41327 41340 42271 |
| `cvfirst` | the CV first, then a page partly filled in from it | 41231 42113 42331 |
| `wizard` | five steps drawn by script, each checked before the next; a list of jobs to add to | 41035\* 41172\* 42011\* 42177\* |
| `modal` | a dialog on top of the ad | 41041 41195 42052 42219 |
| `iframe` | a frame from another address, generated field names | 41077\* 41249\* 42005\* 42088\* |
| `shadow` | web components, open shadow roots inside each other | 41022 41115 42126 42362 |
| `combobox` | drop-downs made of divs, one that filters, one that takes several | 41188 41207 42155 42304 |
| `phonecode` | country code in a list of its own | 41083 41319 42095 42283 |
| `screening` | radio buttons and tick boxes about the job | 41003\* 41134\* 42141\* 42247\* |
| `dates` | typed, native, month and year lists, and a calendar | 41121 41140 42046 42348 |
| `dropzone` | drop area over a hidden file input; a type for each file | 41292 41374 42184 42316 |
| `pastecv` | the CV is pasted as text; tables without labels | 41058 41268 42060 |
| `partner` | another host: cookie wall, then guest or log in | 41226 41273 42268 42325 |
| `newtab` | opens a new tab; placeholders instead of labels | 41096 41397 42107 42374 |
| `account` | an account with an e-mailed code comes first | 41166 41338 42024 42190 |
| `review` | two pages, and nothing is sent before the second is confirmed | 41153 41306 42073 42299 |
| `locked` | Send is disabled until all is valid; the page redraws itself | 41102 41418 42162 42391 |
| `humancheck` | a picture check that is for people | 41285 41369 42256 42389 |
| `stepchat` | one question at a time | 41254\* 41402\* 42039\* 42228\* |
| `closed` | too late or filled: nothing can be sent | 41351 41383 42138 42235 |
| `email` | by e-mail only (`mailto:`) | 41064 41213 42203 42357 |

\* has a required question that no CV answers, so the person must be asked.

## forms_truth.json

A list with one entry for each field: `form`, `selector`, `label`, `key`, `required`, `kind`.

* A group of radio buttons or tick boxes is one entry, with the selector of its first input.
* `label` is what a person reads, without asterisks and without words that only say "required" or "optional". When one question has several boxes, the parts come last: "Born: Day".
* `required` is what the page tells the visitor, by whatever means it uses.
* `start_date` is the first day at work; any other date is `date`. Honeypots cannot be seen and must stay empty.

## cvs_truth.json

An object with one entry for each file, in the shape of JSON Resume. The Word and PDF files have the same truth as their text, named in `same_as`.

* The words are those of the CV, but names are not in capitals. Compare without regard to case, spaces and line breaks, and phone numbers by their digits.
* An empty string means that the CV does not say. The exception is `endDate`, where it means "until now".
* Dates are only as exact as the CV: "summer 2008" is `2008`.
* `position` is the title alone, without "80 %" or "part-time". Driving licences are among the `certificates`.
* `references` is left out when the CV names nobody. Those people have phone numbers and e-mail addresses too; they are not the applicant's.
* `extra` holds what the shape has no room for: `born`, `age`, `nationality`, `volunteer`, and `not_work` (parental leave and the like, listed among the jobs).

| CV | Who | What is awkward about it |
|---|---|---|
| `no01_utvikler`, also PDF | developer | the side column comes first; dates on lines of their own |
| `no02_sjukepleiar`, also PDF | nurse, Nynorsk | page header and footer in the middle of the text; a gap of two years |
| `no03_kokk`, also Word | chef | dates in front of a tab |
| `no04_laerer` | teacher | "(a)" in the e-mail address; the present job ends in a dash; leave among the jobs |
| `no05_ekstrahjelp` | pupil, 17 | contact details last; a boss with a phone number and an e-mail address |
| `no06_regnskap`, also Word | accountant | tables, read cell by cell |
| `no07_elektriker` | electrician | capitals; "->" for now; "samme sted"; words split at the end of a line |
| `no08_ingenior` | new engineer | S P A C E D headings; icons; no present job; voluntary work |
| `en01_designer` | designer | two columns read as one |
| `en02_teacher` | teacher | page header and footer; two posts with the same employer; referees with contact details |
| `en03_sales`, also Word | sales manager | contact details on one line; bullets typed by hand |
| `en04_cleaner` | cleaner | hardly any headings; no education |
| `en05_engineer` | engineer, USA | dates far to the right; two posts under one employer; only the year of graduation |
| `en06_data`, also PDF | data scientist | joined letters such as "ﬁ"; "Languages" that are programming languages; papers |
| `en07_warehouse` | warehouse, 58 | the oldest job first; no e-mail address, no languages |
| `en08_support` | support, Germany | all the labels before all the values; all the dates before all the jobs |
