"""Words that mean nearly the same, for orders in words nobody foresaw ("bin the draft" on a page that says "Delete").

    python train/make_alike.py [-v word,word]

Reads the Open English WordNet (CC BY 4.0, https://en-word.net; data/wordnet/wn.zip, in the classic file format). The words it uses itself
to explain other words, counted, are the common ones. Writes extension/data/alike.txt: one line per word, `word=` and the places of its
nearest words in this list, three signs each, the nearest first, in up to four groups of falling closeness. Rare words come after the common ones: they have a line of their own, but are nobody's neighbour. No network, no numbers to train: the nearness is the length of the way through the dictionary."""
import heapq, re, sys, zipfile
from collections import Counter, defaultdict
from os.path import commonprefix
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]; SRC = ROOT / 'data/wordnet'; OUT = ROOT / 'extension/data/alike.txt'; MOST = 26000
SIGNS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-./:;<>?@[]^_`{|}~'
# what one step through the dictionary costs; the ways that are not named are not walked
STEP = {'&': .25, '$': .3, '+': .35, '\\': .35, '^': .8, '=': .8, '*': 1.1, '>': 1.1, '#p': 1.2, '#m': 1.2, '#s': 1.0, '%p': 1.2, '%m': 1.2, '%s': 1.0}

def read():
    z = zipfile.ZipFile(SRC / 'wn.zip'); syn, rank, used = {}, {}, Counter()
    for n in z.namelist():
        base = n.rsplit('/', 1)[-1]
        if base.startswith('data.'):
            for l in z.read(n).decode('utf8').splitlines():
                if l[:2] == '  ' or not l.strip(): continue
                used.update(re.findall(r"[a-z][a-z'-]*[a-z]", l.split(' | ', 1)[-1].lower())); p = l.split(' | ')[0].split(); k = 4; m = int(p[3], 16); words = [re.sub(r'\(\w+\)$', '', p[4 + 2 * i]) for i in range(m)]; k = 4 + 2 * m; links = []
                for i in range(int(p[k])): s, off, pos, at = p[k + 1 + 4 * i:k + 5 + 4 * i]; links.append((s, ('a' if pos == 's' else pos) + off, int(at[:2], 16), int(at[2:], 16)))
                syn[('a' if p[2] == 's' else p[2]) + p[0]] = (words, links)
        elif base.startswith('index.') and base != 'index.sense':
            for l in z.read(n).decode('utf8').splitlines():
                if l[:2] == '  ' or not l.strip(): continue
                p = l.split(); pos, m, q = p[1], int(p[2]), int(p[3])
                for i, off in enumerate(p[4 + q + 2:]): rank[(p[0], pos + off)] = i
    return syn, rank, used

def near(syn, rank, common, todo):
    """the common words that can be reached from every common word, with the length of the way"""
    of = defaultdict(list); kids = {s: sum(1 for x in l if x[0] == '~') for s, (_, l) in syn.items()}; anti = defaultdict(set)
    for s, (words, links) in syn.items():
        for w in words: of[w.lower()].append(s)
        for k, to, a, b in links:
            if k == '!' and a and b and to in syn: anti[words[a - 1].lower()].add(syn[to][0][b - 1].lower())
    rude = {s for s, (words, links) in syn.items() if {w.lower() for w in words} & {'vulgarism', 'obscenity', 'dirty_word', 'smut', 'ethnic_slur'}}
    bad = {w.lower() for words, links in syn.values() for k, to, a, b in links if k in (';u', ';') and to in rude for w in (words if not a else [words[a - 1]])}; coarse = {s for w in ('genitals', 'copulate', 'whore', 'excrement', 'penis', 'vagina') for s in of[w]}
    bad = {w for w in bad | {x.lower() for s in coarse for x in syn[s][0]} if any(rank.get((w, s), 9) == 0 and (s in coarse or any(k in (';u', ';') and to in rude for k, to, a, b in syn[s][1])) for s in of[w])}
    late = lambda w, s: [0, .12, .25, .4, .55, .7][min(5, rank.get((w, s), 5))]
    for w in todo:
        if w not in of: continue
        best, out, q = {}, {}, [(late(w, s), s, 0) for s in of[w]]; heapq.heapify(q); no = set(anti[w])
        for s in of[w]:                                                 # the opposite of a word that means the same is an opposite too
            for x in syn[s][0]: no |= anti[x.lower()]
            for k, to, a, b in syn[s][1]:
                if k == '&' and to in syn:
                    for x in syn[to][0]: no |= anti[x.lower()]
        while q:
            d, s, hops = heapq.heappop(q)
            if best.get(s, 9) <= d or d > 1.5: continue
            best[s] = d; words, links = syn[s]
            for x in words:
                x = x.lower()
                if x != w and x in common and x not in no: c = d + late(x, s) * .8; out[x] = min(out.get(x, 9), c)
            for k, to, a, b in links:
                if to not in syn: continue
                if k == '@': c = .8                                      # a word is well described by its next wider word; the way down is the longer the more words are there
                elif k == '~': c = .8 + min(.8, kids[s] / 40)
                else: c = STEP.get(k)
                if c is None or (k == '+' and a and words[a - 1].lower() != w and hops == 0): continue
                heapq.heappush(q, (d + c, to, hops + 1))
        kin = lambda x: len(commonprefix([w, x])) >= max(4, min(len(w), len(x)) - 2)     # "deletion" is found by its stem
        yield w, [] if w in bad else sorted((c, x) for x, c in out.items() if c <= 1.5 and x not in bad and not kin(x))[:20 if w in common else 7]

def main():
    syn, rank, used = read(); ALL = {w.lower() for s in syn.values() for w in s[0]}; count = Counter()
    for w, n in used.items():                                           # "stopped" counts for "stop"
        for a, b in (('', ''), ('ies', 'y'), ('es', ''), ('s', ''), ('ied', 'y'), ('ed', ''), ('ed', 'e'), ('ing', ''), ('ing', 'e'), ('ly', '')):
            if w.endswith(a) and w[:len(w) - len(a)] + b in ALL: count[w[:len(w) - len(a)] + b] += n; break
    for w, m in Counter(w.lower() for s in syn.values() for w in s[0]).items(): count[w] += m / 2   # and so does every meaning a word has
    act = {w.lower() for k, s in syn.items() if k[0] != 'n' for w in s[0]}; words = [w for w, _ in count.most_common() if re.fullmatch(r"[a-z][a-z'-]*[a-z]", w)]; rare = [w for w in words[MOST:] if (w in act or count[w] >= 1) and not w.startswith('anthropi')]; words = words[:MOST]; common = {w: i for i, w in enumerate(words)}; base = len(SIGNS); show = set(sys.argv[2].split(',')) if len(sys.argv) > 2 else set(); lines = {}
    code = lambda i: SIGNS[i // base // base] + SIGNS[i // base % base] + SIGNS[i % base]
    for w, l in near(syn, rank, common, words + rare):
        if w in show: print(w, ' '.join(f'{x}:{c:.2f}' for c, x in l))
        groups = [[], [], [], []]
        for c, x in l: groups[0 if c <= .35 else 1 if c <= .8 else 2 if c <= 1.3 else 3].append(code(common[x]))
        lines[w] = ' '.join(''.join(g) for g in groups).rstrip()
    OUT.write_text('\n'.join(w + '=' + lines.get(w, '') for w in words + [w for w in rare if lines.get(w)]) + '\n', encoding='utf8', newline='\n'); print(len(words), 'common words,', len(rare), 'rare ones,', sum(1 for v in lines.values() if v), 'with neighbours,', OUT.stat().st_size // 1000, 'kB')

if __name__ == '__main__': main()
