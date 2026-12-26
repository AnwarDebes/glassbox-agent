# how good both lists are together on websites they were not trained on, after final.py folds and grown.py folds:   RB=<data> python both.py
from rb import *
names_ = {"automata": lambda s, g: s, "grown": lambda s, g: g, "both": lambda s, g: s * .5 + g}
R = {k: [] for k in names_}
for k in (0, 1, 2):
    D = devset(k); s, g = (np.load(DATA / f"final_{n}_{k}.npz") for n in ("short_0.003", "grown"))
    zs, zg = scores(D, s["inc"], s["lf"], s["w"]) / 100, scores(D, g["inc"], g["lf"], g["w"])
    for n, f in names_.items(): R[n].append(ranks(f(zs, zg), D))
print("the control a person used is ... of all controls of the page:  first / in the first 3 / 10 / 50 / mean of 1 : place")
for n, r in R.items(): print(f"{n:10s}", show(np.concatenate(r)))
