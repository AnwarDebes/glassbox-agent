"""Puts the hand-written tables bridge_words.txt, tongue_*.txt and question_words.txt into the extension: core/bridge_words.js.

    python train/make_bridge.py [-v]

The tables are checked on the way: every line has one column per language, and every word that has several
meanings is named with the meanings it has (-v), so that the one to take can be written under [first].
[fix], [label] and [object] have lines of another form: "language | word=meaning, ..." and "language | verb + object/object = verb, ...".
"""
import collections, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
LANGS = ['en', 'no', 'sv', 'da', 'de', 'nl', 'fr', 'es', 'it', 'pt']

rows, wrong, means = [], [], collections.defaultdict(list)
for file in [HERE / 'bridge_words.txt'] + sorted(HERE.glob('tongue_*.txt')):
    part = ''
    if file.name == 'tongue_1_verbs.txt':
        rows.append('[more]')
    for n, line in enumerate(file.read_text(encoding='utf-8').split('\n'), 1):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('['):
            part = line.strip('[]')
        elif part in ('first', 'fix', 'object', 'label'):
            lang, sep, rest = line.partition('|')
            if lang.strip() not in LANGS or any('=' not in x for x in rest.split(', ')):
                wrong.append(f'{file.name} line {n}: {[x for x in rest.split(", ") if "=" not in x][:3]} in [{part}]')
        else:
            cols = [c.strip() for c in line.split('|')]
            if len(cols) != len(LANGS):
                wrong.append(f'{file.name} line {n}: {len(cols)} columns: {line[:80]}')
            for lang, col in zip(LANGS[1:], cols[1:]):
                for word in col.split('/'):
                    word = word.split('=')[0].strip()
                    if part == 'verbs' and lang in ('de', 'nl') and word not in ('', '-') and ' ' not in word and not word.endswith('n') or part == 'verbs' and lang in ('de', 'nl') and '+' in word and ' ' in word.split('+')[-1]:
                        wrong.append(f'{file.name} line {n}: {word}: in {lang} the part comes first and the infinitive last')
                    if '?' in word:
                        wrong.append(f'{file.name} line {n}: a question mark in {word}')
                    if word and word != '-' and part in ('verbs', 'words', 'states'):
                        means[lang, 'verb' if part == 'verbs' else 'word', word].append(cols[0])
            line = '|'.join(cols)
        rows.append(line)
if wrong:
    sys.exit('\n'.join(wrong))
out = HERE.parent / 'extension' / 'core' / 'bridge_words.js'
packed = lambda lines: '\n'.join(lines).replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')
text = packed(rows)
asks = [x.strip() for x in (HERE / 'question_words.txt').read_text(encoding='utf-8').split('\n') if x.strip() and not x.startswith('#')]
out.write_text('// Made by train/make_bridge.py from train/bridge_words.txt and train/tongue_*.txt: the words of orders and pages in ten languages. Change them there.\n'
               'globalThis.GBX_BRIDGE = `' + text + '`;\n'
               '// From train/question_words.txt: how people ask, in ' + str(len(asks)) + ' languages.\n'
               'globalThis.GBX_ASKS = `' + packed(asks) + '`;\n', encoding='utf-8', newline='\n')
several = {k: list(dict.fromkeys(v)) for k, v in means.items() if len(set(v)) > 1}
if '-v' in sys.argv:
    for (lang, kind, word), v in sorted(several.items()):
        print(lang, kind, word, '=', ' / '.join(v))
print(len(rows), 'lines,', len(several), 'words with several meanings,', out.stat().st_size // 1024, 'kB')
