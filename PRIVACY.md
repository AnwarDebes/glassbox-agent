# Privacy

Glassbox Agent works inside your browser. There is no server of ours, no account, no statistics, and nothing is sent to the author.

**What it keeps, and where.** What you tell it to remember, your saved tasks, the ways it has learned, files you give it, and a log of finished tasks are kept by Chrome in your own browser profile, on your computer. Everything stands in a list in the panel. Forget a line and it is gone. "Forget everything" empties all of it.

**Passwords and other secrets.** A line marked as secret is hidden in the panel and never written to a log, a report or a learned task. With the first two limits (Ask me first, Careful) a secret is typed only on the website it was saved for. Secrets are not encrypted beyond what your Chrome profile already does, so treat the profile like a password manager without a master password. A secret can also be kept only until the browser closes.

**What it sends.** Only what the task itself needs, to the websites the task is about, the same way you would send it by typing and clicking. When a task does not say where to go, the agent uses the websites named under Controls, My websites, and otherwise a search engine; the words of the search then go to that search engine. A question with "my" in it is never sent to one. Three things have a fixed place: for a plain fact the name of the thing is looked up in Wikipedia and in Wikidata, the open database behind it, for the weather the name of the place on yr.no, and for exchange rates the public list of the European Central Bank is read, without sending it anything.

**What it reads.** Pages are read on your computer to find buttons, fields and answers. The agent reads a page when a task runs on it, when you are teaching it a task, or when you open "What the agent sees".

**Permissions.** The extension asks Chrome for access to all websites because you can give it a task on any website. "Debugger" is used for real mouse and keyboard input; Chrome shows a bar while it is in use. "Web requests" is used for one thing only: when a website opens the browser's own window for a user name and a password, the agent can answer it with a login you saved. No request is recorded or changed. Bookmarks, downloads, tabs, alarms, notifications and storage are used for tasks of that kind and for nothing else.

**No limits.** When you turn on "No limits", the agent does not ask before it sends, pays, deletes, signs in or accepts terms, and it may use your saved details on any website a task leads to. That is what the switch is for. Use it when you want that.
