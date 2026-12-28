# Write a skill

The agent has a general way of working that fits any page: it weighs every control by how much of the order it explains
([HOW-IT-WORKS.md](HOW-IT-WORKS.md)). For tasks that always follow the same pattern, a **skill** is faster and more careful: writing down
a workout, sharing the cost of a dinner, turning off a shared link, changing the days of a booking. A skill brings itself along.
Nothing else in the code has to change.

## The three parts

Keep them apart, then each one can be tested alone.

1. **A reader of language**, `core/<name>.js`. Text in, a plain object out, or `null` when the sentence is about something else. It runs in Node in under a millisecond.
2. **A reader of pages**, in the same file or its own. A look in, a plain object out.
3. **The work**, `<name>work.js`. It joins the two with presses.

```js
// core/tide.js
globalThis.gbxTideAsk = text => {
  const m = /^\W*(?:please\s+)?set\s+the\s+tide\s+alarm\s+to\s+(\d{1,2}:\d\d)\W*$/i.exec(text);
  return m ? {time: m[1]} : null;
};
```

```js
// tidework.js
{
  E.skill({name: 'tide', at: 60, run: async (t, M, H, text) => {
    const A = gbxTideAsk(text); if (!A) return null;                       // not mine: the next skill is asked
    let L = H.X.L || await H.see();
    const f = L.F.fields.find(f => /tide/i.test(f.label)); if (!f) return null;
    if (!await H.put(f, A.time, 'It is the time from the order')) return {ok: false, why: 'The field does not take ' + A.time};
    if (t.hold && t.hold.send !== false) { M.heldAt = 'The time is set. I did not save it, as you said.'; return {ok: true, said: M.heldAt}; }
    await H.see(); L = H.X.L;
    const b = L.cands.find(c => c.kind === 'button' && /^save$/i.test(H.label(c)));
    const r = await H.press(L, b, 'Press “Save”', 'The time stands there'); if (r.stop) return r;
    return {ok: true, said: 'The tide alarm is at ' + A.time};
  }});
}
```

Then add both files to the lists in `background.js`, and the reader to the list of guards at its top (its name, and what it returns when it fails).
`node tests/globals_test.cjs` tells you when a name is taken twice: all files share one scope.

## What a skill can return

| | |
|---|---|
| `null` | Not mine. Decide this from the text alone, because every skill is asked for every order |
| `{ok: true, said}` | Done. `said` is one short sentence for the person |
| `{ok: true, said, rest}` | My part is done, and `rest` is the part of the order that is left |
| `{ok: false, why}` | I cannot. `why` is one sentence a person understands |
| what a press returned, when it has `stop` | The person stopped it, or a limit did |

`at` decides who is asked first (small numbers first). Flags: `early` (before anything is cut out of the sentence), `ifs` (also wants orders with "if …, otherwise …"),
`asks` (also those that end in a question mark), `far` (also orders in other languages; the text is then their English version).

`E.asker({name, at, late, run})` does the same for questions and returns `{value: 'the answer'}`. With `late: true` it is asked after all readers of the
open page, and may open other pages.

## The page

`H.X.L` is one look at the page. After every press call `await H.see()` and take it again; the old one is void.

| | |
|---|---|
| `L.lines` | What can be read: `[text, size, bold, struck through, y, item, region, heading level, in front, spoken only, in a control, x]` |
| `L.items` | Things built alike, such as rows and cards: `{i, l, title, lines, c, main, cells, y}` |
| `L.cands` | Controls: `{id, k, kind, label, icon, near, sec, item, region, x, y, w, h, on, checked, disabled, f, fresh}` |
| `L.F.fields` | Fields: `{key, kind, type, label, place, options, value, front, c}` |
| `L.front` | What lies over the page: `{text, menu, modal}`, or nothing |
| `L.cals` | Calendars |

| | |
|---|---|
| `H.press(L, c, say, why, {sure})` | A real click. `say` and `why` go into the log. Every limit is checked here |
| `H.put(field, value, why)` | Fills a field of any kind: text, list, date, slider, steps with plus and minus |
| `H.pickDay({type: 'date', value})` | A day in an open calendar |
| `H.search(text)`, `H.scroll()`, `H.back()`, `H.key('Escape')`, `H.closeFront(L)` | |
| `H.errors(L, before)`, `H.receipt(L, before)` | What the page complains about, and what it confirms |
| `E.solver(t, M, H, {}).act('Open the settings', {till: L => …})` | Lets the general way of working go on until your test on the look says yes |

## What a skill must never do

These rules are why a person can let it work alone. Every one of them comes from a mistake that was seen in a test.

1. A search or a question presses only what shows something: links, menus, tabs, rows that fold out. Never a choice in a group, a switch, a star, a plus, "Send" or "Share".
2. Before the last button, everything the order says is compared with the form as it stands: person, direction, sum, day, time, place, number. What does not agree, or has no place, is said, and the button is not pressed.
3. "Done" needs a sign: the form is gone, the row shows it, or the page confirms it.
4. A control with another verb is never pressed for its noun ("Return the permit" for "extend the permit").
5. An exception ("except", "but not", "without") is never a target. A thing is the named one only when the word that sets it apart is there.
6. When the page wants something the order does not say, it is asked for or reported, never made up.
7. The answer to "who" is a person, to "when" a day or a time, to "how much" a sum or an amount. When it is not on the page, say so. That is not the same as "no".

## Make it work on pages you have not seen

* Read what a page says in many words. Think of five real products of the same kind and what their buttons are called.
* No names of things from your test page in the code.
* When unsure, return `null`. A wrong press is worse than a miss.
* Test on two pages that are built differently, and test the reader with sentences that are **not** yours.

A test page is one HTML file that writes what happened to it into `localStorage.did`, and a list of orders with what must and must not have happened:

```
index | Set the tide alarm to 6:40 | alarm 6:40, !deleted
```

`python tests/run_daily.py` runs such lists; see [tests/README.md](../tests/README.md).

In regular expressions `\b` and `\w` know only a to z. Use `(?<!\p{L})…(?!\p{L})` with the flags `iu`.
