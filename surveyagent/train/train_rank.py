"""Trains the list that says which control comes next (extension/core/rank_model.js).

    python train/train_rank.py            all steps, about 20 minutes of processor time
    python train/train_rank.py --test     how good the recipe is on websites that were kept away from the training
    python train/train_rank.py --from 3   start at step 3 when the steps before it are done
    node train/rank/measure.cjs extension/core/rank_model.js data/m2w    how often the list is right, with the extension's own code

The steps:
  1  gen_rank.cjs        every control of every recorded page as yes/no facts, made by core/rank.js itself
  2  rank/like_all.cjs   the facts of core/like.js: how much a control and the task have in common
  3  rank/prep.py        packs the facts into bits and sorts the websites into ten groups
  4  rank/final.py       twelve Tsetlin Machines find clauses; their votes are fitted together; the useful clauses stay
  5  rank/grown.py       a second list, each clause grown one condition at a time
  6  rank/merge.py       both lists together become core/rank_model.js

It needs data/m2w/cands_*.gz (made by m2w_cands.cjs from the recorded tasks of Mind2Web), Node, numpy, gcc and a processor with
AVX-512. The facts must come from the same version of core/rank.js, core/wants.js and core/like.js that will use the list: after a change
in one of them, train again.
"""
import argparse, os, shutil, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
RANK, DATA, CORE = HERE / "rank", HERE.parent / "data", HERE.parent / "extension" / "core"
OUT = DATA / "ranked"   # packed facts, compiled code and lists on the way
L1 = "3e-3"             # how short the first list becomes


def run(*command, **env):
    print(">", *[str(c) for c in command], flush=True)
    subprocess.run([str(c) for c in command], check=True, env={**os.environ, "PYTHONIOENCODING": "utf-8", **{k: str(v) for k, v in env.items()}})


def build():
    """rankbits.c for pages cut into blocks of 128 and of 512 controls, for up to 256 and up to 512 facts"""
    gcc = os.environ.get("CC") or next((p for p in ("C:/msys64/mingw64/bin/gcc.exe",) if Path(p).exists()), None) or shutil.which("gcc") or shutil.which("cc")
    end = "dll" if os.name == "nt" else "so"
    path = os.pathsep.join([str(Path(gcc).parent), os.environ.get("PATH", "")])   # a compiler that is not on the path does not find its own parts
    for wide in (2, 8):
        for words in (4, 8):
            lib = OUT / f"rb{wide}_{words}.{end}"
            if lib.exists() and lib.stat().st_mtime > (RANK / "rankbits.c").stat().st_mtime:
                continue
            run(gcc, "-O3", "-march=native", f"-DNW={wide}", f"-DFW={words}", "-shared", *(["-static"] if os.name == "nt" else ["-fPIC"]), "-o", lib, RANK / "rankbits.c", "-lm", PATH=path)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--test", action="store_true", help="train without and test on three groups of websites")
    ap.add_argument("--from", dest="first", type=int, default=1, help="number of the first step to do")
    ap.add_argument("--pages", default=str(DATA / "m2w"), help="folder with cands_*.gz")
    ap.add_argument("--rounds", type=int, default=1600, help="clauses of the grown list")
    ap.add_argument("--out", default=str(CORE / "rank_model.js"), help="where the list is written")
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    build()
    py = sys.executable
    if a.first <= 1:
        run("node", HERE / "gen_rank.cjs", a.pages, "rank")
    if a.first <= 2:
        run("node", RANK / "like_all.cjs", DATA / "rank", OUT / "rank", a.pages)
    if a.first <= 3:
        run(py, RANK / "prep.py", OUT, OUT)
    if a.test:
        run(py, RANK / "final.py", "folds", L1, RB=OUT)
        run(py, RANK / "grown.py", "folds", a.rounds, RB=OUT)
        run(py, RANK / "both.py", RB=OUT)
        return
    if a.first <= 4:
        run(py, RANK / "final.py", "all", L1, RB=OUT)
    if a.first <= 5:
        run(py, RANK / "grown.py", "all", a.rounds, RB=OUT)
    run(py, RANK / "merge.py", OUT / "pages.npz", a.out, f"{OUT / 'ranker_0.003.json'}*.5", OUT / "ranker_grown.json")


if __name__ == "__main__":
    main()
