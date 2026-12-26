"""Puts the hand-written tables bridge_words.txt and question_words.txt into the extension: core/bridge_words.js.

    python train/make_bridge.py

The table is checked on the way: every line has one column per language, and every word that has several
meanings is named with the meanings it has, so that the one to take can be written under [first].
"""
import collections, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
LANGS = ['en', 'no', 'sv', 'da', 'de', 'nl', 'fr', 'es', 'it', 'pt']

rows, part, wrong, means = [], '', [], collections.defaultdict(list)
for n, line in enumerate((HERE / 'bridge_words.txt').read_text(encoding='utf-8').split('\n'), 1):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    if line.startswith('['):
        part = line.strip('[]')
    elif part != 'first':
        cols = [c.strip() for c in line.split('|')]
        if len(cols) != len(LANGS):
            wrong.append(f'line {n}: {len(cols)} columns: {line[:80]}')
        for lang, col in zip(LANGS[1:], cols[1:]):
            for word in col.split('/'):
                word = word.split('=')[0].strip()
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
out.write_text('// Made by train/make_bridge.py from train/bridge_words.txt: the words of orders and pages in ten languages. Change them there.\n'
               'globalThis.GBX_BRIDGE = `' + text + '`;\n'
               '// From train/question_words.txt: how people ask, in ' + str(len(asks)) + ' languages.\n'
               'globalThis.GBX_ASKS = `' + packed(asks) + '`;\n', encoding='utf-8', newline='\n')
print(len(rows), 'lines,', sum(len(set(v)) > 1 for v in means.values()), 'words with several meanings,', out.stat().st_size // 1024, 'kB')
