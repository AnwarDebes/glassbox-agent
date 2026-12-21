"""Tsetlin survey agent: a Tsetlin Machine picks every browser action.

The harness (Playwright) is only eyes and hands: it lists the controls on the
page, turns each one into named Boolean features and carries out the action
the Tsetlin Machine scored highest. A second small Tsetlin Machine decides
what kind of text a text box asks for.

  python agent.py collect --n 300            teacher runs -> data/teacher.jsonl
  python agent.py train                      -> models/policy.npz, models/text.npz
  python agent.py collect --dagger --n 150   the agent drives, the teacher labels
  python agent.py eval --split held --n 40   measure on unseen surveys
  python agent.py demo --seed 5              watch one run in Chrome
  python agent.py run --url URL --headed     complete a survey at any address
  python agent.py serve                      just run the test survey server

The agent people use is the Chrome extension in extension/. This file is the training and measuring side;
it shares the page reader (extension/core/page.js) with the extension.
"""
from __future__ import annotations

import argparse
import asyncio
import ctypes
import json
import os
import random
import re
import shutil
import subprocess
import sys
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

# One thread per process for the linear algebra: the work is spread over processes, and in a container
# numpy otherwise starts one thread per host core and stalls on the CPU quota.
for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from gbx.tm import TsetlinMachine  # noqa: E402

import surveys  # noqa: E402
from surveys import TEXT_KINDS, SurveyServer, text_for  # noqa: E402

TEXTK = ("text", "textarea", "number")
OPTK = ("radio", "checkbox", "option")

# ------------------------------------------------------------------ eyes: list the controls on the page
# The page reader is one JavaScript file shared with the Chrome extension.
EXTRACT_JS = (HERE / "extension" / "core" / "page.js").read_text(encoding="utf-8") + "\n;gbxObserve()"

# ------------------------------------------------------------------ features
TOK = re.compile(r"[a-z]+")
TOPIC_RX = {
    "age": r"\bage\b|\bold\b|\balder\b|gammel", "household": r"household|people live|persons? live|in your home",
    "children": r"child|\bparent\b|\bkids?\b|\bbarn\b",
    "car": r"\bcar\b|vehicle|\bdrive|\bbil\b", "employment": r"employ|\bwork|occupation|\bjob",
    "education": r"educat|degree|school|qualification",
}
EMP_RX = {"full": r"full", "part": r"\bpart", "self": r"self|freelanc|own business|business owner|contractor",
          "student": r"student|in education|studying|pupil|apprentice",
          "retired": r"retire|pension",
          "unemployed": r"unemploy|not working|not employed|between jobs|out of work|looking for work|job ?seek|no job"}
EDU_RX = {"primary": r"primary|elementary", "high": r"high school|secondary", "bachelor": r"bachelor",
          "master": r"master", "phd": r"phd|doctor"}
PLACEHOLDER_RX = re.compile(r"^\s*(-+|please|select|choose|\.\.\.)", re.I)
NONE_RX = re.compile(r"\bnone\b|\bneither\b|nothing", re.I)
NUM_RX = re.compile(r"\d+(\s*(stars?|points?|/\s*\d+|out of \d+))?$", re.I)  # "7", "4 stars", "3/5", "3 out of 5"
INSTRUCT_RX = re.compile(r"select|choose|pick|mark|click|tick", re.I)
CONSENT_RX = re.compile(r"\b(agree|consent|accept|terms|confirm|i have read)\b", re.I)
FWD_RX = re.compile(r"\b(next|continue|proceed|submit|send|finish|done|forward|complete|go on|confirm|save and continue|"
                    r"start|begin|create|register|sign up|join|apply|ok|okay|agree and continue)\b|[>\u2192\u279D\u2794\u279C\u27A1\u00BB\u203A]\s*$|"
                    r"(?<![a-z\u00e6\u00f8\u00e5\u00e4])(neste|n[\u00e4\u00e6]ste|videre|fortsett|fullf[\u00f8o]r|ferdig|send inn|begynn|bekreft|weiter)(?![a-z\u00e6\u00f8\u00e5\u00e4])", re.I)
BACK_RX = re.compile(r"\b(back|previous|prev|return|tilbake|forrige)\b", re.I)
QUIT_RX = re.compile(r"\b(clear|reset|start over|restart|cancel|exit|quit|close|leave|save and exit|later|avbryt|avslutt|lukk)\b", re.I)
NEG_RX = re.compile(r"\b(disagree|dissatisfied|unsatisfied|unlikely|poor|bad|negative|unhappy|never|rarely|difficult|"
                    r"terrible|awful|horrible|dreadful|worse|worst|not (at all |very )?(satisfied|likely|good|happy|important))\b", re.I)
POS_RX = re.compile(r"\b(agree|satisfied|likely|good|excellent|outstanding|positive|happy|always|often|easy|great|"
                    r"better|best|"
                    r"important)\b", re.I)
NEU_RX = re.compile(r"\b(neither|neutral|not sure|unsure|undecided|no opinion|fair|average|sometimes|okay|"
                    r"don't know|do not know)\b", re.I)
EXT_RX = re.compile(r"\b(strongly|very|extremely|completely|totally|definitely|excellent|terrible|awful|horrible|"
                    r"dreadful|outstanding|always|never|"
                    r"best|worst|not at all)\b", re.I)


def sentiment(label: str):
    """Where a scale label sits from -2 (most negative) to +2, or None when it is not a scale word."""
    ext = 2 if EXT_RX.search(label) else 1
    if NEU_RX.search(label):
        return 0
    if NEG_RX.search(label):
        return -ext
    if POS_RX.search(label):
        return ext
    return None


def _range(label: str):
    s = label.lower().replace("\u2013", "-")
    nums = [int(x) for x in re.findall(r"\d+", s)]
    if not nums:
        return None
    if re.search(r"under|below|younger|less than|yngre|mindre enn", s):
        return 0, nums[0] - 1
    if re.search(r"\+|or (older|more|over|above|higher)|and (over|older|above|more)|eller (eldre|mer|over)|og (over|eldre|oppover)", s):
        return nums[0], 10 ** 6
    if re.search(r"over|older than|more than|above|eldre enn|mer enn", s):
        return nums[0] + 1, 10 ** 6
    if len(nums) >= 2:
        return nums[0], nums[1]
    return (nums[0], nums[0]) if re.fullmatch(r"\s*\d+\s*", s) else None


MALE_WORDS = ("male", "man", "mann", "gutt")
FEMALE_WORDS = ("female", "woman", "kvinne", "jente")


def pmatch(q: str, label: str, p: dict):
    """Does this option fit the persona? True, False, or None when it cannot tell."""
    ql, l = q.lower(), label.lower().strip()
    res = []
    if l in MALE_WORDS + FEMALE_WORDS:
        res.append((l in MALE_WORDS) == (p["gender"] == "male"))
    if l == p["country"].lower() or l in [x.lower() for x in p["interests"] + p["devices"]]:
        res.append(True)
    topics = {t for t, rx in TOPIC_RX.items() if re.search(rx, ql)}
    for t in topics & {"age", "household"}:
        r = _range(label)
        if r:
            res.append(r[0] <= p[t] <= r[1])
    for t in topics & {"children", "car"}:
        if re.match(r"(yes|ja)\b", l):
            res.append(bool(p[t]))
        elif re.match(r"(no|nei)\b", l):
            res.append(not p[t])
    for t, table in (("employment", EMP_RX), ("education", EDU_RX)):
        if t in topics:
            for key, rx in table.items():
                if re.search(rx, l):
                    res.append(key == p[t])
    return True if True in res else (False if False in res else None)


def attn_index(q: str, labels: list[str]):
    """Index of the option the question text tells the respondent to pick, if any."""
    if not INSTRUCT_RX.search(q):
        return None
    ql, best = q.lower(), None
    for i, l in enumerate(labels):
        l2 = l.lower().strip()
        if l2 and not l2.isdigit() and re.search(r"(?<![a-z])" + re.escape(l2) + r"(?![a-z])", ql):
            if best is None or len(l2) > len(labels[best].strip()):
                best = i
    return best


def mem_key(obs, c):
    return obs["url"], c["kind"], c.get("qtext", "")[:60], c["label"]


def featurize(obs: dict, p: dict, memory: dict) -> list[set]:
    cands = obs["cands"]
    groups, order = {}, []
    for i, c in enumerate(cands):
        if c.get("group"):
            if c["group"] not in groups:
                groups[c["group"]] = []
                order.append(c["group"])
            groups[c["group"]].append(i)
    info = {}
    for g in order:
        idx = groups[g]
        k, q = cands[idx[0]]["kind"], cands[idx[0]].get("qtext", "")
        labels = [cands[i]["label"] for i in idx]
        chk = [cands[i]["checked"] for i in idx]
        pm = [pmatch(q, l, p) if k in OPTK else None for l in labels]
        attn = attn_index(q, labels) if k in OPTK else None
        if k == "radio":
            ans = any(chk)
        elif k == "option":
            ans = any(c and not (cands[i]["val"] == "" or PLACEHOLDER_RX.match(cands[i]["label"])) for c, i in zip(chk, idx))
        elif k == "checkbox" and len(idx) == 1 and not cands[idx[0]].get("required") and not CONSENT_RX.search(labels[0]):
            ans = True  # an optional tick box that is not a consent: nothing to answer
        elif k == "checkbox":
            ans = chk[attn] if attn is not None else any(chk) and not any(m is True and not c for m, c in zip(pm, chk))
        elif k == "range":
            c0 = cands[idx[0]]
            try:
                ans = float(c0["text"]) != (float(c0.get("min") or 0) + float(c0.get("max") or 100)) / 2
            except ValueError:
                ans = False
        else:
            ans = bool(cands[idx[0]]["text"].strip())
        nums = [int(re.match(r"\d+", l.strip()).group()) if NUM_RX.match(l.strip()) else None for l in labels]
        sent = [sentiment(l) if k in OPTK else None for l in labels]
        known = [x for x in sent if x is not None]
        if len(known) < 2 or max(known) == min(known):
            sent, known = [None] * len(labels), []
        info[g] = dict(idx=idx, pm=pm, attn=attn, ans=ans, anym=True in pm, nums=nums, sent=sent,
                       smax=max(known, default=0), smin=min(known, default=0))
    first_un = next((g for g in order if not info[g]["ans"]), None)
    buttons = [i for i, c in enumerate(cands) if c["kind"] == "button"]
    out = []
    for i, c in enumerate(cands):
        k = c["kind"]
        f = {"k:" + k, "d_" + p["disposition"]}
        f.add("p_error" if obs["error"] else "p_clean")
        f.add("p_all_answered" if first_un is None else "p_incomplete")
        n = memory.get(mem_key(obs, c), 0)
        if n:
            f.add("acted1" if n == 1 else "acted2p")
        f.update("w:" + t for t in TOK.findall(c["label"].lower()))
        if k in ("button", "link"):
            lab = c["label"]
            f.add("b_quit" if QUIT_RX.search(lab) else "b_back" if BACK_RX.search(lab) else
                  "b_fwd" if FWD_RX.search(lab) else "b_other")
            if c["submit"]:
                f.add("b_submit")
            if buttons and i == buttons[0]:
                f.add("b_first")
            if buttons and i == buttons[-1]:
                f.add("b_last")
            if len(buttons) == 1:
                f.add("b_only")
        g = c.get("group")
        if g:
            gi = info[g]
            j, n_opt = gi["idx"].index(i), len(gi["idx"])
            f.add("g_answered" if gi["ans"] else "g_unanswered")
            if g == first_un:
                f.add("g_first_unans")
            if c.get("required"):
                f.add("g_required")
            if c.get("gerror"):
                f.add("g_error")
            if k in OPTK:
                f.add("checked" if c["checked"] else "unchecked")
                f.add("g_size_1" if n_opt == 1 else "g_size_2" if n_opt == 2 else "g_size_3_5" if n_opt <= 5 else "g_size_6p")
                if j == 0:
                    f.add("idx_first")
                if j == n_opt - 1:
                    f.add("idx_last")
                if n_opt % 2 and j == n_opt // 2:
                    f.add("idx_mid")
                m = gi["pm"][j]
                f.add("pm_match" if m is True else "pm_mismatch" if (m is False or gi["anym"]) else "pm_unknown")
                if gi["anym"]:
                    f.add("g_any_match")
                if gi["attn"] is not None:
                    f.add("g_attn")
                    f.add("attn_match" if gi["attn"] == j else "attn_other")
                sv = gi["sent"][j]
                if sv is not None:
                    f.add("sent_pos" if sv > 0 else "sent_neg" if sv < 0 else "sent_neu")
                    if abs(sv) == 2:
                        f.add("sent_ext")
                    if sv == gi["smax"]:
                        f.add("sent_top")
                    if sv == gi["smin"]:
                        f.add("sent_bottom")
                elif any(x is not None for x in gi["sent"]):
                    f.add("sent_none")
                if k == "checkbox" and n_opt == 1:
                    f.add("consent_box" if CONSENT_RX.search(c["label"]) else "plain_box")
                if NONE_RX.search(c["label"]):
                    f.add("none_opt")
                if k == "option" and (c["val"] == "" or PLACEHOLDER_RX.match(c["label"])):
                    f.add("placeholder")
                nums = [x for x in gi["nums"] if x is not None]
                if gi["nums"][j] is not None and len(nums) >= 3:
                    v = gi["nums"][j]
                    f.add("l_num")
                    if v == max(nums):
                        f.add("l_num_max")
                    if v == min(nums):
                        f.add("l_num_min")
                    if v == sorted(nums)[len(nums) // 2]:
                        f.add("l_num_mid")
            else:
                f.add("filled" if gi["ans"] else "empty")
                if c.get("itype"):
                    f.add("it:" + c["itype"])
                f.update("q:" + t for t in TOK.findall(c.get("qtext", "").lower()))
        out.append(f)
    return out


# ------------------------------------------------------------------ models
class Model:
    def __init__(self, path: Path):
        d = np.load(path)
        self.meta = json.loads(str(d["meta"]))
        self.features = self.meta["features"]
        self.index = {n: i for i, n in enumerate(self.features)}
        m = self.meta
        self.tm = TsetlinMachine(m["K"], len(self.features), m["clauses"], m["T"], m["s"])
        self.tm.state, self.tm.w = d["state"], d["w"]
        # clause matrix and votes, computed once: scoring a page is then one small matrix product
        inc = self.tm.include_mask().reshape(m["K"] * m["clauses"], -1)
        live = inc.any(axis=1)
        self._inc = np.ascontiguousarray(inc[live].T, dtype=np.float32)
        self._cls = np.repeat(np.arange(m["K"]), m["clauses"])[live]
        self._votes = (np.tile(self.tm.pol, m["K"]) * self.tm.w.reshape(-1))[live].astype(np.float32)

    def matrix(self, featsets) -> np.ndarray:
        X = np.zeros((len(featsets), len(self.features)), dtype=bool)
        for r, fs in enumerate(featsets):
            for n in fs:
                j = self.index.get(n)
                if j is not None:
                    X[r, j] = True
        return X

    def scores(self, featsets) -> np.ndarray:
        X = self.matrix(featsets)
        zeros = np.concatenate([~X, X], axis=1).astype(np.float32)  # 1 where a literal is false
        fire = (zeros @ self._inc) == 0
        out = np.zeros((len(X), self.meta["K"]), dtype=np.float32)
        for k in range(self.meta["K"]):
            out[:, k] = fire[:, self._cls == k] @ self._votes[self._cls == k]
        return out.astype(np.int64)

    def explain(self, fs, cls=1, top=2) -> list[str]:
        """The heaviest clauses voting for `cls` that fire on this feature set, as readable rules."""
        lit = TsetlinMachine.literals(self.matrix([fs]))[0]
        inc = self.tm.include_mask()[cls]
        F, rules = len(self.features), []
        for c in np.argsort(-self.tm.w[cls]):
            if self.tm.pol[c] > 0 and inc[c].any() and not (inc[c] & ~lit).any():
                names = [("NOT " if j >= F else "") + self.features[j % F] for j in np.nonzero(inc[c])[0]]
                rules.append(f"+{int(self.tm.w[cls, c])}: " + " AND ".join(names[:8]) + (" ..." if len(names) > 8 else ""))
                if len(rules) == top:
                    break
        return rules


def fastlib():
    """The C trainer (tm_fast.c), compiled on first use; None when no C compiler is around."""
    so, src = HERE / ("tm_fast.dll" if os.name == "nt" else "tm_fast.so"), HERE / "tm_fast.c"
    if not so.exists() or so.stat().st_mtime < src.stat().st_mtime:
        cc = shutil.which("gcc") or shutil.which("cc")
        if not cc or subprocess.run([cc, "-O3", "-march=native", "-shared", "-fPIC", str(src), "-o", str(so)]).returncode:
            return None
    try:
        lib = ctypes.CDLL(str(so))
    except OSError:  # built for another architecture
        return None
    lib.tm_fit_epoch.argtypes = [ctypes.c_void_p] * 4 + [ctypes.c_int] * 5 + [ctypes.c_double, ctypes.c_int,
                                                                           ctypes.c_int, ctypes.c_uint64]
    lib.tm_fit_epoch.restype = None
    return lib


def build(rows, top_tokens, cache: Path):
    """Feature matrix for the rows, cached on disk so every candidate model reads the same arrays."""
    cnt = Counter(f for r in rows for f in r["f"])
    feats = sorted(f for f, c in cnt.items() if not f.startswith(("w:", "q:")) and c >= 3)
    for pre in ("w:", "q:"):
        feats += [f for f, _ in Counter({f: c for f, c in cnt.items() if f.startswith(pre)}).most_common(top_tokens)]
    index = {n: i for i, n in enumerate(feats)}
    X = np.zeros((len(rows), len(feats)), dtype=bool)
    for r, row in enumerate(rows):
        for n in row["f"]:
            j = index.get(n)
            if j is not None:
                X[r, j] = True
    steps = {}
    step = np.array([steps.setdefault(r["s"], len(steps)) for r in rows])
    np.savez(cache, X=X, y=np.array([r["y"] for r in rows], dtype=np.int32), step=step,
             val=np.array([int(r["s"].split(":")[0]) % 10 == 0 for r in rows]), feats=json.dumps(feats))


def fit(cfg):
    """Train one candidate. Returns (score on the validation surveys, config)."""
    d = np.load(cfg["cache"])
    X, y, val, step, feats = d["X"], d["y"], d["val"], d["step"], json.loads(str(d["feats"]))
    K = cfg["K"]
    tm = TsetlinMachine(K, len(feats), cfg["clauses"], cfg["T"], cfg["s"], max_literals=cfg["max_lit"], seed=cfg["seed"])
    lit = tm.literals(X)
    lib = fastlib()
    Xtr, ytr = np.ascontiguousarray(X[~val], dtype=np.uint8), np.ascontiguousarray(y[~val], dtype=np.int32)
    t0, ptr = time.time(), lambda a: a.ctypes.data_as(ctypes.c_void_p)
    for e in range(cfg["epochs"]):
        if lib is not None:
            lib.tm_fit_epoch(ptr(tm.state), ptr(tm.w), ptr(Xtr), ptr(ytr), len(ytr), K, tm.C, tm.F, tm.T, tm.s, tm.N,
                             cfg["max_lit"] or 0, cfg["seed"] * 1000 + e)
        else:
            tm.fit_epoch(lit[~val], ytr)
    sc = tm.scores(lit[val])
    acc = float((sc.argmax(1) == y[val]).mean()) if val.any() else float("nan")
    if K == 2 and val.any():  # ranking: in each validation step, is the top-scored control the teacher's choice?
        diff, hit, tot = sc[:, 1] - sc[:, 0], 0, 0
        yv, sv = y[val], step[val]
        for g in np.unique(sv):
            m = sv == g
            if yv[m].any():
                tot += 1
                hit += int(yv[m][np.argmax(diff[m])] == 1)
        acc = hit / max(tot, 1)
    meta = dict(K=K, clauses=cfg["clauses"], T=cfg["T"], s=cfg["s"], features=feats, rows=len(y), val_score=acc,
                trainer="c" if lib is not None else "numpy")
    np.savez_compressed(cfg["out"], state=tm.state, w=tm.w, meta=json.dumps(meta))
    print(f"  {Path(cfg['out']).stem}: clauses {cfg['clauses']} T {cfg['T']} s {cfg['s']}  val {acc:.4f}  "
          f"({time.time() - t0:.0f}s, {meta['trainer']} trainer)", flush=True)
    return acc, cfg


def train(rows, K, out: Path, grid, epochs, max_lit, top_tokens, jobs):
    """Train every config in `grid` in parallel and keep the one that scores best on the validation surveys."""
    out.parent.mkdir(exist_ok=True)
    cache = out.parent / f"{out.stem}_cache.npz"
    build(rows, top_tokens, cache)
    fastlib()  # compile once, before the workers start
    cfgs = [dict(cache=str(cache), K=K, clauses=c, T=T, s=s, epochs=epochs, max_lit=max_lit, seed=i + 1,
                 out=str(out.parent / f"{out.stem}_cand{i}.npz")) for i, (c, T, s) in enumerate(grid)]
    if jobs > 1 and len(cfgs) > 1:
        with ProcessPoolExecutor(min(jobs, len(cfgs))) as ex:
            res = list(ex.map(fit, cfgs))
    else:
        res = [fit(c) for c in cfgs]
    acc, best = max(res, key=lambda r: r[0])
    shutil.copyfile(best["out"], out)
    for c in cfgs:
        Path(c["out"]).unlink()
    print(f"  kept for {out.stem}: clauses {best['clauses']} T {best['T']} s {best['s']} (val {acc:.4f})", flush=True)


# ------------------------------------------------------------------ teacher (knows the survey's answer key)
def oracle(cands, sess):
    for q in sess.questions(sess.page):
        cs = [(i, c) for i, c in enumerate(cands) if c["name"] == q["name"]]
        if not cs:
            continue
        if q["kind"] == "single":
            for i, c in cs:
                if c["val"] == q["exp"] and not c["checked"]:
                    return i
        elif q["kind"] in ("multi", "consent", "optin"):
            for i, c in cs:
                if (c["val"] in q["exp"]) != c["checked"]:
                    return i
        elif q["kind"] == "range":
            i, c = cs[0]
            v = float(c["text"] or 50)
            if v == 50 or not q["exp"][0] <= v <= q["exp"][1]:
                return i
        else:
            i, c = cs[0]
            if not c["text"].strip():
                return i
    return next((i for i, c in enumerate(cands) if c["name"] == "nav_next"), None)


# ------------------------------------------------------------------ hands
async def observe(page):
    for _ in range(40):  # a page that is still loading throws; wait for it rather than report an empty page
        try:
            return await page.evaluate(EXTRACT_JS)
        except Exception:
            await page.wait_for_timeout(100)
    return {"cands": [], "error": True, "url": "",
            "stop": {"reason": "error", "why": "Could not read the page"}}


async def act(page, c, text=None, value=None):
    sel = f'[data-gbx="{c["id"]}"]'
    k = c["kind"]
    try:
        if k in ("radio", "checkbox"):
            try:
                await page.click(sel, timeout=1200)
            except Exception:  # something covers it (a hidden input under a graphic): click it from inside the page
                await page.evaluate("id => { const r = window.__gbxEls[id]; (r.el.tagName === 'INPUT' ? r.el : r.target).click(); }",
                                    c["id"])
        elif k in ("button", "link"):
            # A button usually loads a new page. Once a button on this page turned out not to (a one-page
            # app), later buttons get only a short wait.
            spa = getattr(page, "_gbx_spa", False)
            try:
                async with page.expect_navigation(timeout=200 if spa else 1200, wait_until="domcontentloaded"):
                    await page.click(sel, timeout=3000)
                page._gbx_spa = False
            except Exception:
                page._gbx_spa = True
        elif k == "option":
            await page.select_option(sel, index=c["optIndex"], timeout=3000)
        elif k == "range":
            await page.eval_on_selector(sel, "(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));"
                                             "e.dispatchEvent(new Event('change',{bubbles:true}));}", str(value))
        else:
            await page.fill(sel, text or "", timeout=3000)
    except Exception as e:  # a failed action is just a wasted step
        return str(e).splitlines()[0]
    return None


async def episode(page, server, seed, split, mode, model=None, tmodel=None, eps=0.0, sink=None, max_steps=150,
                  verbose=False):
    sess = server.create(seed, split)
    p = sess.persona
    qmap = {q["name"]: q for q in sess.questions()}
    await page.goto(f"{server.base}/s/{sess.sid}/0")
    rng, memory, steps, t0 = random.Random(seed * 31 + 7), {}, 0, time.time()
    while steps < max_steps:
        obs = await observe(page)
        cands = obs["cands"]
        if not cands:
            break
        feats = featurize(obs, p, memory)
        tgt = oracle(cands, sess) if mode != "agent" else None
        if mode != "agent" and tgt is None:
            break
        if sink is not None:
            keep = {i for i, c in enumerate(cands) if c["kind"] == "button" or c.get("group") == cands[tgt].get("group")}
            rest = [i for i in range(len(cands)) if i not in keep and i != tgt]
            rng.shuffle(rest)
            for i in [tgt] + sorted(keep - {tgt}) + rest[:6]:
                sink["policy"].append({"f": sorted(feats[i]), "y": int(i == tgt), "s": f"{seed}:{steps}"})
            if cands[tgt]["kind"] in TEXTK:
                sink["text"].append({"f": sorted(feats[tgt]), "y": TEXT_KINDS.index(qmap[cands[tgt]["name"]]["tk"]),
                                     "s": f"{seed}:{steps}"})
        if mode == "teacher":
            a = tgt
            if rng.random() < eps:
                a = rng.choice([i for i, c in enumerate(cands) if c["name"] in ("nav_next", "nav_back", "nav_clear")])
        else:
            sc = model.scores(feats)
            a = int(np.argmax(sc[:, 1] - sc[:, 0]))
        c = cands[a]
        text = value = None
        if c["kind"] in TEXTK:
            if mode == "agent" and tmodel is not None:
                text = text_for(TEXT_KINDS[int(np.argmax(tmodel.scores([feats[a]])[0]))], p)
            else:
                q = qmap.get(c["name"])
                text = q["exp"] if q else "test"
        elif c["kind"] == "range":
            lo, hi = float(c.get("min") or 0), float(c.get("max") or 100)
            value = lo + (hi - lo) * {"pos": 0.85, "neu": 0.55, "neg": 0.15}[p["disposition"]]
        if verbose:
            what = f'type "{text}" into' if text is not None else f"set {value:.0f} on" if value is not None else "click"
            print(f'[{steps:3d}] {what} {c["kind"]} "{c["label"] or c.get("qtext", "")[:50]}"')
            for r in model.explain(feats[a]):
                print("        " + r)
        memory[mem_key(obs, c)] = memory.get(mem_key(obs, c), 0) + 1
        await act(page, c, text, value)
        steps += 1
    return dict(seed=seed, steps=steps, secs=time.time() - t0, theme=f'{sess.theme["opt"]}/{sess.theme["wrap"]}',
                **sess.grade())


async def run_url(url, persona, model, tmodel, headed=True, slow=150, max_steps=300):
    """Drive a test page until the shared reader reports a stop or the action limit is reached."""
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel=os.environ.get("GBX_CHANNEL", "chrome") or None,
                                           headless=not headed, slow_mo=slow)
        page = await browser.new_page()
        await page.goto(url)
        memory, steps, t0 = {}, 0, time.time()
        while steps < max_steps:
            obs = await observe(page)
            cands = obs["cands"]
            if obs.get("stop"):
                stop = obs["stop"]
                print(f"{stop['reason']}: {stop['why']}")
                break
            feats = featurize(obs, persona, memory)
            sc = model.scores(feats)
            a = int(np.argmax(sc[:, 1] - sc[:, 0]))
            c, key = cands[a], mem_key(obs, cands[a])
            if memory.get(key, 0) >= 3:
                print("stopping: the same action was chosen four times in a row on this page")
                break
            text = value = None
            if c["kind"] in TEXTK:
                text = text_for(TEXT_KINDS[int(np.argmax(tmodel.scores([feats[a]])[0]))], persona)
            elif c["kind"] == "range":
                lo, hi = float(c.get("min") or 0), float(c.get("max") or 100)
                value = lo + (hi - lo) * {"pos": 0.85, "neu": 0.55, "neg": 0.15}[persona["disposition"]]
            what = f'type "{text}" into' if text is not None else f"set {value:.0f} on" if value is not None else "click"
            print(f'[{steps:3d}] {what} {c["kind"]} "{c["label"] or c.get("qtext", "")[:60]}"', flush=True)
            for r in model.explain(feats[a], top=1):
                print("        " + r)
            memory[key] = memory.get(key, 0) + 1
            err = await act(page, c, text, value)
            if err:
                print("        action failed: " + err)
            steps += 1
        print(f"{steps} actions in {time.time() - t0:.1f}s, now at {page.url}")
        print("page now says: " + " ".join((await page.inner_text("body")).split())[:600])
        if headed:
            await asyncio.sleep(5)
        await browser.close()


async def run_many(seeds, split, mode, workers=8, headed=False, slow=0, **kw):
    from playwright.async_api import async_playwright
    server = SurveyServer()
    async with async_playwright() as pw:
        channel = os.environ.get("GBX_CHANNEL", "chrome") or None  # empty = Playwright's own Chromium
        browser = await pw.chromium.launch(channel=channel, headless=not headed, slow_mo=slow)
        ctx = await browser.new_context()
        sem = asyncio.Semaphore(workers)
        done = [0]

        async def one(seed):
            async with sem:
                page = await ctx.new_page()
                try:
                    return await episode(page, server, seed, split, mode, **kw)
                finally:
                    await page.close()
                    done[0] += 1
                    if done[0] % 25 == 0:
                        print(f"  {done[0]}/{len(seeds)} surveys", flush=True)

        res = await asyncio.gather(*[one(s) for s in seeds])
        if headed:
            await asyncio.sleep(3)
        await browser.close()
    return res


def report(res, title, detail=False):
    n = len(res)
    done = sum(r["done"] for r in res)
    perfect = sum(r["done"] and r["correct"] == r["n"] for r in res)
    attn = sum(r["attn_ok"] for r in res if r["done"]), sum(r["attn_n"] for r in res if r["done"])
    qs = sum(r["correct"] for r in res if r["done"]), sum(r["n"] for r in res if r["done"])
    print(f"\n{title}: {n} surveys")
    print(f"  completed            {done}/{n} ({100 * done / n:.1f}%)")
    print(f"  completed, all right {perfect}/{n} ({100 * perfect / n:.1f}%)")
    if qs[1]:
        print(f"  answers right        {qs[0]}/{qs[1]} ({100 * qs[0] / qs[1]:.1f}%) in completed surveys")
    if attn[1]:
        print(f"  attention checks     {attn[0]}/{attn[1]} ({100 * attn[0] / attn[1]:.1f}%)")
    print(f"  mean steps {np.mean([r['steps'] for r in res]):.1f}, mean time {np.mean([r['secs'] for r in res]):.1f}s per survey")
    bad = [r for r in res if not r["done"]]
    for r in bad[:8]:
        print(f"  NOT COMPLETED seed {r['seed']} theme {r['theme']} steps {r['steps']} exited={r['exited']}")
    wrong = Counter(w.split(":")[0] for r in res if r["done"] for w in r["wrong"])
    if wrong:
        print("  wrong answers by type:", dict(wrong))
    if detail:
        for r in res:
            for w in r["wrong"]:
                print(f"    seed {r['seed']} {r['theme']}: {w}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["collect", "train", "eval", "demo", "run", "serve"])
    ap.add_argument("--url", help="run: address of the survey to complete")
    ap.add_argument("--persona", help="run: JSON file describing the respondent (default: a random one)")
    ap.add_argument("--port", type=int, default=8765, help="serve: port of the test survey server")
    ap.add_argument("--n", type=int, default=300)
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--split", default="train")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--dagger", action="store_true")
    ap.add_argument("--eps", type=float, default=0.06)
    ap.add_argument("--epochs", type=int, default=12)
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--detail", action="store_true", help="list every wrong answer")
    ap.add_argument("--jobs", type=int, default=6, help="candidate models trained in parallel")
    ap.add_argument("--tag", default="", help="suffix for the data files, so several collectors can run at once")
    a = ap.parse_args()
    data, models = HERE / "data", HERE / "models"
    t0 = time.time()
    if a.cmd == "collect":
        data.mkdir(exist_ok=True)
        sink = {"policy": [], "text": []}
        seed0 = a.seed if a.seed is not None else (500000 if a.dagger else 1000)
        kw = dict(model=Model(models / "policy.npz"), tmodel=None) if a.dagger else dict(eps=a.eps)
        res = asyncio.run(run_many(range(seed0, seed0 + a.n), a.split, "dagger" if a.dagger else "teacher",
                                   a.workers, sink=sink, **kw))
        name = ("dagger" if a.dagger else "teacher") + a.tag
        for k, rows in sink.items():
            with open(data / f"{name}_{k}.jsonl", "w") as fh:
                fh.writelines(json.dumps(r) + "\n" for r in rows)
        report(res, f"{name} runs")
        print(f"  rows: policy {len(sink['policy'])}, text {len(sink['text'])}")
    elif a.cmd == "train":
        load = lambda k: [json.loads(l) for f in sorted(data.glob(f"*_{k}.jsonl")) for l in open(f)]
        text, pol = load("text"), load("policy")
        print(f"text rows {len(text)}, policy rows {len(pol)}")
        train(text, len(TEXT_KINDS), models / "text.npz", [(40, 40, 3.0), (60, 60, 4.0)], 15, 12, 150, a.jobs)
        train(pol, 2, models / "policy.npz",
              [(160, 120, 4.0), (200, 150, 4.0), (300, 200, 4.0), (200, 150, 8.0), (300, 250, 8.0), (400, 300, 6.0)],
              a.epochs, 24, 150, a.jobs)
    elif a.cmd == "serve":
        server = SurveyServer(a.port)
        print(f"test surveys at {server.base}/new  (add ?seed=N&split=held|train); Ctrl+C to stop")
        while True:
            time.sleep(3600)
    else:
        model, tmodel = Model(models / "policy.npz"), Model(models / "text.npz")
        if a.cmd == "run":
            persona = surveys.make_persona(random.Random(a.seed))
            if a.persona:
                persona.update(json.load(open(a.persona, encoding="utf-8")))
            print("persona:", json.dumps(persona))
            asyncio.run(run_url(a.url, persona, model, tmodel, a.headed))
        elif a.cmd == "demo":
            seed = a.seed if a.seed is not None else random.randrange(10 ** 6, 10 ** 7)
            res = asyncio.run(run_many([seed], "held", "agent", 1, headed=True, slow=250, model=model, tmodel=tmodel,
                                       verbose=True))
            report(res, "demo")
            print(res[0]["wrong"])
        else:
            seed0 = a.seed if a.seed is not None else 900000
            res = asyncio.run(run_many(range(seed0, seed0 + a.n), a.split, "agent", a.workers, a.headed,
                                       model=model, tmodel=tmodel))
            report(res, f"Tsetlin agent on '{a.split}' surveys", a.detail)
    print(f"[{a.cmd} took {time.time() - t0:.0f}s]")


if __name__ == "__main__":
    main()
