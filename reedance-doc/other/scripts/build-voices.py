#!/usr/bin/env python3
"""Insert (or replace) the `voices` key of the en/01 song drafts.

Content lives in other/scripts/voices/<Song>.py — each module defines VOICES.
Only the `voices` key is written; every other byte of the draft stays as it is.

    python3 other/scripts/build-voices.py Rare "A Year Without Rain" ...
"""
import importlib.util
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRAFTS = os.path.join(ROOT, "drafts", "en", "01")
HERE = os.path.dirname(os.path.abspath(__file__))


def load_voices(song):
    slug = re.sub(r"\s*\(.*?\)$", "", song)
    slug = slug.replace("&", "and").replace("'", "")
    slug = re.sub(r"[^0-9A-Za-z]+", "_", slug).strip("_")
    path = os.path.join(HERE, "voices", slug + ".py")
    spec = importlib.util.spec_from_file_location("v_" + str(abs(hash(song))), path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.VOICES


def json_style(path):
    """The indent width and final newline the file already uses, so the rest stays byte-identical."""
    with io.open(path, encoding="utf-8") as handle:
        text = handle.read()
    original = json.loads(text)
    for width in (1, 2, 3, 4):
        for newline in ("\n", ""):
            if json.dumps(original, indent=width, ensure_ascii=False) + newline == text:
                return width, newline
    raise SystemExit("%s: unknown formatting, refusing to rewrite" % path)


def build(song):
    draft = os.path.join(DRAFTS, song, song + ".rddraft.json")
    with io.open(draft, encoding="utf-8") as handle:
        data = json.load(handle)
    indent, newline = json_style(draft)
    data["voices"] = load_voices(song)
    text = json.dumps(data, indent=indent, ensure_ascii=False) + newline
    with io.open(draft, "w", encoding="utf-8", newline="") as handle:
        handle.write(text)
    boxes = data["voices"]["boxes"]
    chars = [len(box["scriptFa"]) for box in boxes]
    print(
        "%s: %d boxes, %s chars, ~%d s"
        % (song, len(boxes), "+".join(map(str, chars)), round(sum(chars) / 13))
    )


if __name__ == "__main__":
    for name in sys.argv[1:]:
        build(name)
