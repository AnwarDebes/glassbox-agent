"""Train the two agent models on the generated data, once as Tsetlin Machines and once as a small neural network.

    node train/gen_data.cjs && python train/train_agent.py

intent  which kind of step a sentence asks for (multi-class)
ground  whether a control on the page is the one an instruction means (yes/no, ranked per page)

Both learners see exactly the same yes/no features and the same examples. Writes
  extension/core/agent_model.js   the Tsetlin Machines, as clause lists (what the extension uses)
  bench/neural/agent_nn.js        the neural baseline, as weight matrices (for the comparison only)
  bench/results/offline.json      held-out accuracy, size and training time of both
"""
import ctypes, json, os, shutil, subprocess, sys, tempfile, time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE / "train"))
from tm import TsetlinMachine  # noqa: E402


def fastlib():
    """The C trainer (tm_fast.c). Every gcc on the PATH is tried until one builds a library this Python can load
    (a 32-bit compiler in front of a 64-bit one is common on Windows); None when there is no usable compiler."""
    so, src = HERE / "data" / ("tm_fast.dll" if os.name == "nt" else "tm_fast.so"), HERE / "train" / "tm_fast.c"
    sig = [ctypes.c_void_p] * 4 + [ctypes.c_int] * 5 + [ctypes.c_double, ctypes.c_int, ctypes.c_int, ctypes.c_uint64]

    def load():
        try:
            lib = ctypes.CDLL(str(so))
        except OSError:
            return None
        lib.tm_fit_epoch.argtypes, lib.tm_fit_epoch.restype = sig, None
        return lib
    if so.exists() and so.stat().st_mtime >= src.stat().st_mtime and load():
        return load()
    names = ["gcc.exe", "cc.exe"] if os.name == "nt" else ["gcc", "cc"]
    for d in os.environ.get("PATH", "").split(os.pathsep):
        for n in names:
            cc = Path(d) / n
            if cc.is_file() and not subprocess.run([str(cc), "-O3", "-shared", "-static", "-fPIC", str(src), "-o", str(so)],
                                                   capture_output=True, env={**os.environ, "PATH": d + os.pathsep + os.environ.get("PATH", "")}).returncode and load():
                return load()
    return None


def matrix(rows, F):
    X = np.zeros((len(rows), F), dtype=bool)
    for i, r in enumerate(rows):
        X[i, r] = True
    return X


def fastexe():
    """The C trainer as a program: the fallback when the library cannot be loaded (see tm_fast.c)."""
    exe, src = HERE / "data" / ("tm_fast.exe" if os.name == "nt" else "tm_fast.bin"), HERE / "train" / "tm_fast.c"
    if not exe.exists() or exe.stat().st_mtime < src.stat().st_mtime:
        cc = shutil.which("gcc") or shutil.which("cc")
        if not cc or subprocess.run([cc, "-O3", "-DTM_MAIN", str(src), "-o", str(exe)], capture_output=True).returncode:
            return None
    return exe


NEG = {"standard": 0, "ondemand": 1, "none": 2}


def train_tm(Xtr, ytr, K, clauses, T, s, epochs, max_lit, seed=1, negation="ondemand"):
    tm = TsetlinMachine(K, Xtr.shape[1], clauses, T, s, max_literals=max_lit, seed=seed, negation=negation)
    lib, ptr = fastlib(), lambda a: a.ctypes.data_as(ctypes.c_void_p)
    X8, y32 = np.ascontiguousarray(Xtr, dtype=np.uint8), np.ascontiguousarray(ytr, dtype=np.int32)
    exe = None if lib else fastexe()
    if lib:
        lib.tm_set_negation(NEG[negation])
        for e in range(epochs):
            lib.tm_fit_epoch(ptr(tm.state), ptr(tm.w), ptr(X8), ptr(y32), len(y32), K, tm.C, tm.F, tm.T, tm.s, tm.N, max_lit or 0, seed * 1000 + e)
    elif exe:
        with tempfile.TemporaryDirectory() as d:
            fin, fout = Path(d) / "in.bin", Path(d) / "out.bin"
            with open(fin, "wb") as f:
                f.write(np.array([len(y32), K, tm.C, tm.F, tm.T, tm.N, max_lit or 0, epochs, seed, NEG[negation], 0], dtype=np.int32).tobytes())
                f.write(np.array([tm.s], dtype=np.float64).tobytes())
                for arr in (X8, y32, tm.state, tm.w):
                    f.write(np.ascontiguousarray(arr).tobytes())
            subprocess.run([str(exe), str(fin), str(fout)], check=True)
            raw = fout.read_bytes()
            n = tm.state.size * 2
            tm.state = np.frombuffer(raw[:n], dtype=np.int16).reshape(tm.state.shape).copy()
            tm.w = np.frombuffer(raw[n:], dtype=np.int32).reshape(tm.w.shape).copy()
    else:
        lit = tm.literals(Xtr)
        for e in range(epochs):
            tm.fit_epoch(lit, ytr)
    return tm, "c" if lib else "c program" if exe else "numpy"


class Coalesced:
    """A Coalesced Tsetlin Machine: C clauses shared by all classes, a signed weight per class and clause (see tm_fast.c)."""

    def __init__(self, K, F, clauses, T, s, max_lit, seed=1, negation="ondemand"):
        self.K, self.F, self.C, self.T, self.s, self.N, self.max_lit, self.seed, self.negation = K, F, clauses, T, s, 127, max_lit, seed, negation
        rng = np.random.default_rng(seed)
        self.state = np.full((clauses, 2 * F), self.N, dtype=np.int16)
        self.w = rng.choice(np.array([-1, 1], dtype=np.int32), size=(K, clauses))

    def fit(self, X, y, epochs):
        exe = fastexe()
        if not exe:
            raise RuntimeError("the coalesced trainer needs a C compiler (gcc or cc)")
        with tempfile.TemporaryDirectory() as d:
            fin, fout = Path(d) / "in.bin", Path(d) / "out.bin"
            with open(fin, "wb") as f:
                f.write(np.array([len(y), self.K, self.C, self.F, self.T, self.N, self.max_lit or 0, epochs, self.seed, NEG[self.negation], 1], dtype=np.int32).tobytes())
                f.write(np.array([self.s], dtype=np.float64).tobytes())
                for arr in (np.ascontiguousarray(X, dtype=np.uint8), np.ascontiguousarray(y, dtype=np.int32), self.state, self.w):
                    f.write(np.ascontiguousarray(arr).tobytes())
            subprocess.run([str(exe), str(fin), str(fout)], check=True)
            raw, n = fout.read_bytes(), self.state.size * 2
            self.state = np.frombuffer(raw[:n], dtype=np.int16).reshape(self.state.shape).copy()
            self.w = np.frombuffer(raw[n:], dtype=np.int32).reshape(self.w.shape).copy()
        return self

    def scores(self, X, batch=4000):
        inc = (self.state > self.N).astype(np.float32)
        live = inc.sum(1) > 0
        out = []
        for i in range(0, len(X), batch):
            lit = np.concatenate([X[i:i + batch], ~X[i:i + batch]], axis=1)
            fire = (((~lit).astype(np.float32) @ inc.T) == 0) & live[None, :]
            out.append(fire.astype(np.float32) @ self.w.T.astype(np.float32))
        return np.concatenate(out)

    def export(self, feats, extra):
        inc, out = self.state > self.N, []
        for c in range(self.C):
            idx = np.nonzero(inc[c])[0]
            if idx.size and np.any(self.w[:, c]):
                out.append({"w": [int(v) for v in self.w[:, c]], "p": [int(j) for j in idx if j < self.F], "n": [int(j - self.F) for j in idx if j >= self.F]})
        return {"K": self.K, "features": feats, "coalesced": True, "clauses": out, **extra}


def tm_export(tm, feats, extra):
    inc, out = tm.include_mask(), []
    for k in range(tm.K):
        for c in range(tm.C):
            idx = np.nonzero(inc[k, c])[0]
            if idx.size:
                out.append({"k": k, "v": int(tm.pol[c] * tm.w[k, c]), "p": [int(j) for j in idx if j < tm.F], "n": [int(j - tm.F) for j in idx if j >= tm.F]})
    return {"K": tm.K, "features": feats, "clauses": out, **extra}


def tm_scores(tm, X, batch=4000):
    return np.concatenate([tm.scores(tm.literals(X[i:i + batch])) for i in range(0, len(X), batch)])


def train_nn(Xtr, ytr, K, hidden=32, epochs=30, lr=2e-3, seed=1):
    """One hidden layer, ReLU, softmax, Adam. Plain numpy so nothing else needs installing."""
    rng = np.random.default_rng(seed)
    F = Xtr.shape[1]
    P = [rng.normal(0, np.sqrt(2 / F), (F, hidden)).astype(np.float32), np.zeros(hidden, np.float32),
         rng.normal(0, np.sqrt(2 / hidden), (hidden, K)).astype(np.float32), np.zeros(K, np.float32)]
    M, V, t = [np.zeros_like(p) for p in P], [np.zeros_like(p) for p in P], 0
    X = Xtr.astype(np.float32)
    for _ in range(epochs):
        for b in np.array_split(rng.permutation(len(ytr)), max(1, len(ytr) // 128)):
            x, y = X[b], ytr[b]
            h = np.maximum(0, x @ P[0] + P[1])
            z = h @ P[2] + P[3]
            z -= z.max(1, keepdims=True)
            p = np.exp(z)
            p /= p.sum(1, keepdims=True)
            p[np.arange(len(y)), y] -= 1
            p /= len(y)
            dh = (p @ P[2].T) * (h > 0)
            G = [x.T @ dh, dh.sum(0), h.T @ p, p.sum(0)]
            t += 1
            for i in range(4):
                M[i] = 0.9 * M[i] + 0.1 * G[i]
                V[i] = 0.999 * V[i] + 0.001 * G[i] ** 2
                P[i] -= lr * (M[i] / (1 - 0.9 ** t)) / (np.sqrt(V[i] / (1 - 0.999 ** t)) + 1e-8)
    return P


def nn_scores(P, X):
    return np.maximum(0, X.astype(np.float32) @ P[0] + P[1]) @ P[2] + P[3]


def nn_export(P, feats, extra):
    r = lambda a: np.round(a.astype(float), 3).tolist()
    return {"K": int(P[3].shape[0]), "features": feats, "W1": r(P[0]), "b1": r(P[1]), "W2": r(P[2].T), "b2": r(P[3]), **extra}


def pages_right(diff, y, g):
    """A page is right when the top control is the teacher's, or when nothing is chosen on a page without a target."""
    hit = tot = 0
    order = np.argsort(g, kind="stable")
    diff, y, g = diff[order], y[order], g[order]
    for a, b in zip(np.r_[0, np.nonzero(np.diff(g))[0] + 1], np.r_[np.nonzero(np.diff(g))[0] + 1, len(g)]):
        d, t = diff[a:b], y[a:b]
        tot += 1
        hit += int(d.max() <= 0) if not t.any() else int(t[np.argmax(d)] == 1 and d.max() > 0)
    return hit / tot


def main():
    res = {}
    # ---------------- intent
    d = json.loads((HERE / "data" / "agent_intent.json").read_text(encoding="utf-8"))
    cnt = {}
    for r in d["train"]:
        for f in r["f"]:
            cnt[f] = cnt.get(f, 0) + 1
    feats = sorted(f for f, c in cnt.items() if c >= 4)
    ix = {f: i for i, f in enumerate(feats)}
    rows = lambda part: [[ix[f] for f in r["f"] if f in ix] for r in d[part]]
    Xtr, Xte = matrix(rows("train"), len(feats)), matrix(rows("test"), len(feats))
    ytr, yte = np.array([r["y"] for r in d["train"]]), np.array([r["y"] for r in d["test"]])
    K = len(d["classes"])
    # Feature dropout: each sentence is also shown three times with 30% of its features taken away, so that a model
    # cannot lean on one exact word pair. Held-out sentences are exactly that: known intent, some words never seen.
    rng = np.random.default_rng(3)
    Xa = np.concatenate([Xtr] + [Xtr & (rng.random(Xtr.shape) > 0.3) for _ in range(2)])
    ya = np.tile(ytr, 3)
    t0 = time.time()
    tm, trainer = train_tm(Xa, ya, K, clauses=120, T=60, s=3.0, epochs=8, max_lit=16)
    t_tm = time.time() - t0
    t0 = time.time()
    nn = train_nn(Xa, ya, K, hidden=48, epochs=8)
    t_nn = time.time() - t0
    intent_tm, intent_nn = tm_export(tm, feats, {"classes": d["classes"]}), nn_export(nn, feats, {"classes": d["classes"]})
    ptm, pnn = tm_scores(tm, Xte).argmax(1), nn_scores(nn, Xte).argmax(1)
    res["intent"] = {"classes": K, "features": len(feats), "train": len(ytr), "test": len(yte), "feature_dropout": 0.3,
                     "tm": {"accuracy": float((ptm == yte).mean()), "train_accuracy": float((tm_scores(tm, Xtr).argmax(1) == ytr).mean()),
                            "clauses": len(intent_tm["clauses"]), "literals": sum(len(c["p"]) + len(c["n"]) for c in intent_tm["clauses"]), "train_s": round(t_tm, 1), "trainer": trainer},
                     "nn": {"accuracy": float((pnn == yte).mean()), "train_accuracy": float((nn_scores(nn, Xtr).argmax(1) == ytr).mean()),
                            "parameters": int(sum(p.size for p in nn)), "train_s": round(t_nn, 1)}}
    wrong = [(d["test"][i]["s"], d["classes"][yte[i]], d["classes"][ptm[i]]) for i in np.nonzero(ptm != yte)[0][:12]]
    print("intent", json.dumps(res["intent"]))
    for w in wrong:
        print("   TM missed:", w)
    # ---------------- ground
    g = json.loads((HERE / "data" / "agent_ground.json").read_text(encoding="utf-8"))
    gf = g["features"]
    Xtr, Xte = matrix(g["train"]["rows"], len(gf)), matrix(g["test"]["rows"], len(gf))
    ytr, yte, gte = np.array(g["train"]["y"]), np.array(g["test"]["y"]), np.array(g["test"]["g"])
    t0 = time.time()
    # choosing a control needs conjunctions with negations ("best match AND NOT the wrong kind"), so negated literals
    # are learned the standard way here; the sentence model above uses the on-demand rule because its features are sparse
    tm, trainer = train_tm(Xtr, ytr, 2, clauses=200, T=100, s=4.0, epochs=12, max_lit=12, negation="standard")
    t_tm = time.time() - t0
    t0 = time.time()
    nn = train_nn(Xtr, ytr, 2, hidden=32, epochs=6)
    t_nn = time.time() - t0
    ground_tm, ground_nn = tm_export(tm, gf, {}), nn_export(nn, gf, {})
    stm, snn = tm_scores(tm, Xte), nn_scores(nn, Xte)
    res["ground"] = {"features": len(gf), "train_controls": len(ytr), "test_pages": int(len(np.unique(gte))),
                     "tm": {"pages_right": pages_right(stm[:, 1] - stm[:, 0], yte, gte), "clauses": len(ground_tm["clauses"]),
                            "literals": sum(len(c["p"]) + len(c["n"]) for c in ground_tm["clauses"]), "train_s": round(t_tm, 1), "trainer": trainer},
                     "nn": {"pages_right": pages_right(snn[:, 1] - snn[:, 0], yte, gte), "parameters": int(sum(p.size for p in nn)), "train_s": round(t_nn, 1)}}
    print("ground", json.dumps(res["ground"]))
    core = HERE / "extension" / "core"
    dump = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False)
    (core / "agent_model.js").write_text("// Generated by train/train_agent.py. Do not edit.\n"
                                         f"globalThis.GBX_AGENT = {{intent: {dump(intent_tm)}, ground: {dump(ground_tm)}}};\n", encoding="utf-8")
    net = HERE / "bench" / "neural" / "agent_nn.js"
    net.write_text("// The small neural network that the Tsetlin Machine is compared with in bench/. The extension does not hold it.\n"
                                      f"globalThis.GBX_NN = {{intent: {dump(intent_nn)}, ground: {dump(ground_nn)}}};\n", encoding="utf-8")
    out = HERE / "bench" / "results"
    out.mkdir(parents=True, exist_ok=True)
    (out / "offline.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
    print("agent_model.js", (core / "agent_model.js").stat().st_size // 1024, "KiB; agent_nn.js", net.stat().st_size // 1024, "KiB")


if __name__ == "__main__":
    main()
