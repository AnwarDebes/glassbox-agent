"""python tests/run_random.py [from] [to] [paid] [panel]: random surveys from the first page to the last. The server says whether one is complete.
"panel": Memory holds the profile in the words of a Norwegian survey panel, as "Learn my profile" takes it over. Then no fact may be asked again"""
import asyncio, json, os, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent
sys.path.insert(0, str(R))
os.environ.setdefault("TSETLIN_ARGS", '--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"')  # nothing leaves this computer
from playwright.async_api import async_playwright
from rig import Rig
import surveys

RUN = """async ([text, tabId, facts, answers, paid, kids, home]) => { E.limits('bypass'); E.set.ways = false; E.facts = facts; for (const [q, a] of answers) E.addAnswer(q, a); E.paidHere = async () => paid; let asked = 0; const qs = [];
  const w = setInterval(() => { const t = E.tasks[0]; if (t && t.choice && t.choice.fields) { asked++; qs.push(...t.choice.fields.map(f => f.q)); t.choice.done({answers: t.choice.fields.map(f => ({q: f.q, key: f.key, a: (/a parent|any kids/i.test(f.q) && (f.options || []).find(o => (kids ? /^yes/i : /^no/i).test(o))) || (f.options || [])[2] || (f.options || [])[1] || (f.type === 'number' || /how many|number of|age/i.test(f.q) ? String(home) : 'My own words'), keep: true}))}); } }, 200);
  const x = await E.run(text, {tabId, mode: 'fast', timeout: 3, interactive: true}); clearInterval(w); return {status: x.status, why: x.why, ms: x.ms, asked, qs}; }"""
WORK = {"full": "Full time", "part": "Part time", "self": "Self-employed", "student": "Student", "unemployed": "Unemployed", "retired": "Retired", "home": "Homemaker"}
SCHOOL = {"bachelor": "Bachelor's degree", "master": "Master's degree", "high": "High school", "secondary": "Secondary school", "primary": "Primary school", "phd": "Doctorate", "vocational": "Vocational training"}

NO_WORK = {"full": "Heltidsarbeidende", "part": "Deltidsarbeidende", "self": "Selvstendig n\u00e6ringsdrivende", "student": "Studier", "unemployed": "Arbeidsledig/Arbeidss\u00f8kende", "retired": "Pensjonist", "home": "Hjemmev\u00e6rende"}
NO_SCHOOL = {"bachelor": "bachelor", "master": "Master", "phd": "Doktorgrad", "high": "Videreg\u00e5ende skole", "secondary": "Videreg\u00e5ende skole", "primary": "Grunnskole"}
FACT = re.compile(r"employment|work situation|occupation status|level of education|educational|degree or level|children under|a car|vehicle|people live in|persons are there|household size|gender|age group|how old|your age|age range|which country|country of|currently live|post ?code|postal|zip|city|e-?mail|first name|year were you born", re.I)


def panel(me):
    n = me["household"]
    a = [["Yrke Status", NO_WORK.get(me["employment"], me["employment"])], ["Hvor mange personer bor det i husholdningen (inkludert deg selv)?", "Flere enn 5 personer" if n > 5 else f"{n} person{'er' if n > 1 else ''}"], ["Hvor mange barn under 18 \u00e5r bor det i husholdningen?", "En" if me["children"] else "Ingen"],
         ["Do you have access to a car?", "Jeg eier en bil/flere biler" if me["car"] else "Nei, jeg har ikke tilgang til en bil/flere biler"], ["Er du ansvarlig for dagligvarehandelen i husstanden?", "Ja"], ["hva er din sivilstand?", "Gift"]]
    if me["education"] in NO_SCHOOL:
        a.append(["Dersom du studerer/har studert, hvilken utdannelse tar du/har du gjennomf\u00f8rt?" if me["education"] in ("bachelor", "master", "phd") else "Utdanning", NO_SCHOOL[me["education"]]])
    return a


async def main():
    n = [int(a) for a in sys.argv[1:] if a.isdigit()]
    a, b = (n + [0, 40][len(n):])[:2]
    paid, srv = "paid" in sys.argv, surveys.SurveyServer()
    done, asked, wrong, again, ms = 0, 0, [], [], []
    async with async_playwright() as pw:
        rig = await Rig(pw).start()
        for seed in range(a, b):
            s = srv.create(seed, "held" if seed % 2 else "train")
            me = s.persona
            page, tab = await rig.tab(f"{srv.base}/s/{s.sid}/0")
            facts = [{"id": f"m{i}", "key": k, "value": str(v), "site": "", "secret": False, "keep": "always"} for i, (k, v) in enumerate([("first name", me["name"]), ("e-mail", me["email"]), ("postcode", me["zip"]), ("city", me["city"]), ("country", me["country"]), ("gender", me["gender"]), ("birth year", 2026 - me["age"])])]
            told = [["What is your employment status?", WORK.get(me["employment"], me["employment"])], ["What is your highest level of education?", SCHOOL.get(me["education"], me["education"])], ["How many people live in your household, including yourself?", str(me["household"])],
                    ["Do you have children under 18 living at home?", "Yes" if me["children"] else "No"], ["Do you have access to a car?", "Yes" if me["car"] else "No"]]
            if "panel" in sys.argv:
                told = panel(me)
            try:
                x = await asyncio.wait_for(rig.js(RUN, ["answer the survey and continue until it finishes", tab, facts, told, paid, me["children"], me["household"]]), 75)
            except Exception as e:
                x = {"status": "no end", "why": repr(e)[:80], "ms": 75000, "asked": 0}
                await rig.js("() => E.tasks.forEach(t => t.ended || E.stop(t))")
            bad = [w[:150] for w in s.grade()["wrong"] if w.startswith("demo")]
            false = x["status"] == "done" and not s.done
            done += s.done
            asked += x["asked"]
            again += [f"seed {seed}: {q[:90]}" for q in x.get("qs", []) if FACT.search(q)]
            ms.append(x["ms"])
            wrong += [f"seed {seed}: {w}" for w in bad]
            if not s.done or bad:
                print(f"NO  seed {seed}, page {s.page + 1} of {len(s.pages)}{', AND IT SAID FINISHED' if false else ''} | {x['status']}: {str(x['why'])[:200]}" + "".join(f"\n      {w}" for w in bad), flush=True)
            await page.close()
        await rig.stop()
    for q in again[:40]:
        print("   asked although it may be known:", q)
    print(f"{done}/{b - a} surveys complete, median {sorted(ms)[len(ms) // 2] / 1000:.1f} s, asked {asked} times ({len(again)} about facts), facts about the person answered wrongly: {len(wrong)}")
    sys.exit(done < b - a or len(wrong) > 0)


asyncio.run(main())
