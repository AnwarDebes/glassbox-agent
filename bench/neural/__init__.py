"""The extension with the small neural networks put in, for the comparison: a copy in a folder of its own, the extension itself is not touched."""
import shutil, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def with_networks(ext):
    to = Path(tempfile.mkdtemp(prefix="gbx-nn-")) / "extension"
    shutil.copytree(ext, to)
    names = sorted(p.name for p in HERE.glob("*_nn.js"))
    for n in names:
        shutil.copy(HERE / n, to / "core" / n)
    worker = to / "background.js"
    text = worker.read_text(encoding="utf-8")
    at = text.index("importScripts(")
    end = text.index(");", at)
    worker.write_text(text[:end] + "".join(f", 'core/{n}'" for n in names) + text[end:], encoding="utf-8")
    return str(to)
