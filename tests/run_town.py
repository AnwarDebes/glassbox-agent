"""A little town of practice websites (tests/town): a shop, a mailbox, a social network, flights, a library, an encyclopedia, a newspaper, a web search and
a club for members only. Every task starts on the front page of the newspaper, which has nothing to do with it: the agent has to find out where the task takes place.
What counts is what the websites received, not what the agent says about it.

    python tests/run_town.py [part of a name ...] [-v]        TSETLIN_EXT=<folder> tests another copy of the extension
"""
import asyncio, os, re, statistics, sys, time
from pathlib import Path

os.environ["TSETLIN_ARGS"] = '--host-resolver-rules="MAP *.example 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"'
sys.path.insert(0, str(Path(__file__).resolve().parent))
from playwright.async_api import async_playwright  # noqa: E402
from rig import HERE, Checks, Rig, serve  # noqa: E402

# the well-known names lead into the town, and nothing goes out to the real web
TOWN = """base => { const real = visit, MAP = {'amazon.': 'shop.html?', 'mail.google': 'mail.html?', 'facebook.': 'social.html?facebook', 'linkedin.': 'social.html?linkedin'};
  visit = async (t, url) => { const k = Object.keys(MAP).find(k => url.includes(k) && !url.includes('.example')); return real(t, k ? base + '/' + MAP[k] : url); }; E.searchWith = base + '/web.html?q='; }"""
RUN = """async ([text, tabId, perm]) => { E.limits(perm); const x = await E.run(text, {tabId, mode: 'fast', timeout: 3}), t = E.tasks[0];
  return {status: x.status, why: x.why, log: x.log.map(l => [l.t, l.what, l.text, l.label, l.rule && '<' + l.rule + '>'].filter(Boolean).join(' ')), out: x.outputs.map(o => o.text || ''), facts: E.facts.map(f => f.key + ' ' + f.site)}; }"""
DID = "() => Object.entries(localStorage).filter(([k]) => k.startsWith('town:')).flatMap(([k, v]) => JSON.parse(v).map(x => k.slice(5) + ': ' + x))"
MAYA = [["full name", "Maya Lind"], ["email", "maya@gmail.com"], ["phone", "+47 400 12 345"], ["street address", "Storgata 5"], ["postal code", "0184"], ["city", "Oslo"], ["country", "Norway"]]
CARD = [["card number", "4242 4242 4242 4242"], ["card expiry", "12/29"], ["card security code", "123"]]
KEY = [["username", "maya@gmail.com", "town.example"], ["password", "harbour-7701", "town.example"]]
KNOWN = {"club:users": {"maya@gmail.com": "harbour-7701"}}

# task: (what the sites must have received, in this order and nothing else; what the answer must hold)
TASKS = {
    "Buy a red lamp on Amazon": (["cart Red lamp x1", "bought Red lamp x1 for Maya Lind, Storgata 5, 0184 Oslo"], ""),
    "Buy the cheapest lamp on Amazon": (["cart Red lamp x1", "bought Red lamp x1"], ""),
    "Put two green lamps in my cart on Amazon": (["cart Green lamp x2"], ""),
    "Cancel my order of the blue chair on Amazon": (["cancelled Blue chair"], ""),
    "Return the desk fan I bought on Amazon": (["return Desk fan"], ""),
    "Find the cheapest flight from Oslo to London next Friday": ([], r"74"),
    "Send an email to bob@example.com saying I will be late": (["sent to bob@example.com | .*I will be late"], ""),
    "Reply to Omar Haddad that I got the photos": (["sent to omar.haddad@example.org | .*I got the photos"], ""),
    "Answer Omar Haddad: thanks for the photos": (["sent to omar.haddad@example.org | .*hanks for the photos"], ""),
    "Forward the mail from Omar Haddad to bob@example.com": (["sent to bob@example.com | Fwd: Photos from the trip"], ""),
    "Archive the email about the invoice for November": (["archived Your invoice for November"], ""),
    "Delete the mails from Weekly Digest": (["deleted Ten recipes for the holidays", "deleted Five walks near you"], ""),
    "Post 'We are hiring' on Facebook and LinkedIn": (["posted at facebook: We are hiring", "posted at linkedin: We are hiring"], ""),
    "Follow Aiko Mori on LinkedIn": (["follows Aiko Mori"], ""),
    "Like Aiko Mori's post on LinkedIn": (["liked Aiko Mori"], ""),
    "Message Kofi Mensah on LinkedIn: See you on Monday": (["message to Kofi Mensah: See you on Monday"], ""),
    "Find the wireless mouse on Amazon and email the link to bob@example.com": (["sent to bob@example.com | .*item=5"], ""),
    "Who sent me the photos from the trip?": ([], r"Omar Haddad"),
    "How much do I owe Nordic Energy?": ([], r"84\.20"),
    "When is the library in Fjordside open on Saturday?": ([], r"10:00.*16:00"),
    "What is the phone number of Fjordside Library?": ([], r"\+47 55 00 12 34"),
    "How tall is Mount Fuji?": ([], r"3,776"),
    # no shop and no board is named: what the web search names is compared. Lids and prices in another currency do not count
    "Find the cheapest kettle": (["looked at Kettle Basic"], r"Lowest: \$24\.50 at sudhome"),
    # "text | page": the task starts on that page, which looks right but does not have what is asked for
    "Find the cheapest toaster | shop.html": (["looked at Toaster"], r"Lowest: \$22\.00 at nordhome"),
    "How tall is Mount Fuji? | shop.html": ([], r"3,776"),
    "Find jobs as a nurse in Lima": ([], r"(?s)(?=.*School nurse)(?=.*Nurse, night shift)(?=.*Head nurse)(?!.*Truck driver)"),
}
# the club: task, facts, what the site holds already, limits, what it must have received (None: nothing at all), how the task must end
CLUB = {
    "the saved login is used": ("Reserve the cordless drill", MAYA + KEY, KNOWN, "bypass", ["logged in maya@gmail.com", "reserved Cordless drill for maya@gmail.com"], "done"),
    "no login yet: an account is made, and the code comes from the mailbox": ("Reserve the cordless drill", MAYA, {}, "bypass", ["account for Maya Lind maya@gmail.com", "confirmed maya@gmail.com", "reserved Cordless drill for maya@gmail.com"], "done"),
    "the mail with the code takes its time": ("Reserve the tile cutter", MAYA, {"club:late": 5000}, "bypass", ["account", "confirmed", "reserved Tile cutter"], "done"),
    "a code after the login as well": ("Reserve the hedge trimmer", MAYA + KEY, {**KNOWN, "club:twice": 1}, "bypass", ["logged in", "confirmed", "reserved Hedge trimmer"], "done"),
    "the saved password is refused, a new account is made": ("Reserve the cordless drill", [x for x in MAYA if x[0] != "email"] + [["email", "lind@gmail.com"], KEY[0], ["password", "old-secret", "town.example"]], KNOWN, "bypass", ["login refused for maya@gmail.com", "account for Maya Lind lind@gmail.com", "confirmed", "reserved Cordless drill for lind@gmail.com"], "done"),
    "a login saved for another site is not tried when an account can be made": ("Reserve the cordless drill", MAYA + [["username", "maya", "other.example"], ["password", "secret-9", "other.example"]], {}, "bypass", ["account", "confirmed", "reserved Cordless drill for maya@gmail.com"], "done"),
    "the site sends a link to confirm the address": ("Reserve the cordless drill", MAYA, {"club:link": 1}, "bypass", ["account", "confirmed by link maya@gmail.com", "reserved Cordless drill for maya@gmail.com"], "done"),
    "another service knows who the person is": ("Reserve the tile cutter", MAYA, {"club:via": "page", "ident:who": [["Maya Work", "maya@work.example"], ["Maya Lind", "maya@gmail.com"]]}, "bypass", ["reserved Tile cutter for maya@gmail.com"], "done"),
    "the other service opens a window of its own": ("Reserve the tile cutter", MAYA, {"club:via": "window", "ident:who": [["Maya Lind", "maya@gmail.com"]]}, "bypass", ["reserved Tile cutter for maya@gmail.com"], "done"),
    "nobody is signed in at the other service": ("Reserve the hedge trimmer", MAYA, {"club:via": "window"}, "bypass", ["account", "confirmed", "reserved Hedge trimmer for maya@gmail.com"], "done"),
    "log in, and nothing else": ("Log in", MAYA + KEY, KNOWN, "bypass", ["logged in maya@gmail.com"], "done"),
    "log in without a login: said, not invented": ("Log in", MAYA, {}, "bypass", None, "failed"),
    "log in and do something": ("Log in and reserve the pressure washer", MAYA + KEY, KNOWN, "bypass", ["logged in", "reserved Pressure washer"], "done"),
    "an account, asked for in so many words": ("Create an account", MAYA, {}, "bypass", ["account for Maya Lind maya@gmail.com", "confirmed"], "done"),
}


def fits(did, want):
    put = {}  # "Green lamp x1" twice is the same as "x2" once
    for d in did:
        m = re.fullmatch(r"(.*\bcart .+) x(\d+)", d, re.S); k = m[1] if m else (len(put), d); put[k] = put.get(k, 0) + (int(m[2]) if m else 0)
    did = [k[1] if isinstance(k, tuple) else f"{k} x{n}" for k, n in put.items()]
    """Each expected line is there, in its order, and nothing else was done."""
    did = [d.split(": ", 1)[1] for d in did]
    return len(did) == len(want) and all(re.search(re.escape(w).replace(r"\.\*", ".*").replace(r"\|", "[|]"), d, re.S) for w, d in zip(want, did))


async def main():
    show, names = "-v" in sys.argv, [a.lower() for a in sys.argv[1:] if a != "-v"]
    ok, times, (srv, base) = Checks(), [], serve(HERE / "tests" / "town")
    base = base.replace("127.0.0.1", "town.example")
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        await rig.js(TOWN, base)

        async def one(name, text, facts, put, perm, start, good):
            page, tab = await rig.tab(base + "/news.html")
            await page.evaluate("p => { localStorage.clear(); sessionStorage.clear(); for (const k in p) localStorage.setItem(k, JSON.stringify(p[k])); }", put)
            if start:
                await page.goto(base + start)
            await rig.js("f => { E.tasks = []; E.facts = f.map(([key, value, site], i) => ({id: 'f' + i, key, value, site: site || '', secret: /password|card/.test(key)})); }", facts)
            t0 = time.time()
            try:
                x = await asyncio.wait_for(rig.js(RUN, [text, tab, perm]), 60)
            except Exception as e:  # noqa: BLE001
                x = {"status": "no end", "why": repr(e)[:200], "log": await rig.js("() => E.tasks[0].log.map(l => (l.what || '') + ' ' + (l.text || '') + ' ' + (l.label || ''))"), "out": [], "facts": []}
                await rig.js("() => E.tasks.forEach(t => t.ended || E.stop(t))")
            took, did = time.time() - t0, []
            for p in reversed(rig.ctx.pages):
                try:
                    if ".example" in p.url:
                        did = await p.evaluate(DID)
                        break
                except Exception:  # noqa: BLE001
                    continue
            times.append(took)
            ok(f"{took:4.1f} s  {name}", good(x, did), [x["status"], x["why"], "sites:", did, "answer:", x["out"], "log:", x["log"][-16:]])
            if show:
                print("\n".join("        " + s[:200] for s in x["log"]))
            for p in rig.ctx.pages[1:]:
                await p.close()

        for text, (want, answer) in TASKS.items():
            if not names or any(n in text.lower() for n in names):
                await one(text, text.split(" | ")[0], MAYA + CARD, {}, "bypass", "/" + text.split(" | ")[1] if " | " in text else "", lambda x, did: x["status"] == "done" and fits(did, want) and (not answer or re.search(answer, " ".join(x["out"]), re.S)))
        for name, (text, facts, put, perm, want, end) in CLUB.items():
            if not names or any(n in ("club " + name).lower() for n in names):
                await one("club: " + name, text, facts, put, perm, "/club.html", lambda x, did: x["status"] == end and fits([d for d in did if d.startswith("club: ")], want or []) and "with news" not in " ".join(did))
        if times:
            print(f"{len(times)} tasks, half of them within {statistics.median(times):.1f} s, the slowest took {max(times):.1f} s")
        await rig.stop()
    srv.shutdown()
    return ok.end()


sys.exit(asyncio.run(main()))
