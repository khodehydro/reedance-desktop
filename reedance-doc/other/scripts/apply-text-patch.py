#!/usr/bin/env python3
"""Apply a text patch to drafts without ever touching lyric text, tokens or ids.

Patch shape (all keys optional):

    {
      "Rare": {
        "translationFa": { "line-2": "…", "line-4": "…" },
        "translationEn": { "line-2": "…" },
        "notes": {
          "pronouns":      { "titleFa": "…", "bodyFa": "…", "bodyEn": "…" },
          "line-vocative-baby": { "bodyFa": "…" }
        },
        "highlights": { "en:rare": { "reasonFa": "…" } }
      }
    }

Allowed fields are whitelisted below. `text`, `tokens`, `id`, `surface`,
`lexemeId`, `lineId`, `lineIds`, `tables`, `example` and anything structural are
refused, so a patch cannot silently break bolding, sync or coverage.

    python3 other/scripts/apply-text-patch.py reedance/en/01 patch.json [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

LINE_FIELDS = ("translationFa", "translationEn")
NOTE_FIELDS = ("titleFa", "titleEn", "bodyFa", "bodyEn", "takeawayFa", "takeawayEn",
               "contextFa", "contextEn", "tagFa", "tagEn")
CHECK_FIELDS = ("promptFa", "promptEn", "answerFa", "answerEn")
# idioms[] and sentences[] carry their own translationFa/translationEn instead of bodyFa/bodyEn
TRANSLATION_FIELDS = ("translationFa", "translationEn")
NOTE_SECTIONS = ("grammar", "idioms", "sentences")
HIGHLIGHT_FIELDS = ("reasonFa", "reasonEn")
HIGHLIGHT_GROUPS = ("vocabulary", "grammar", "idioms", "sentences")

# Text that points at a line instead of quoting it (Rule 2 of the content skill).
REFERENCE = re.compile(r"line[-_ ]?\d+|\bline\s+\d+|خطِ?\s*[۰-۹\d]+|سطرِ?\s*[۰-۹\d]+|lineIds")
STIFF = re.compile(r"؛|آواهای|آوای|هم‌خوانی:|می‌باشد|لازم است|قرار است|دریافت می‌کنم|می‌گردد")


def find_draft(root: Path, title: str) -> Path | None:
    for path in sorted(root.glob("*/*.rddraft.json")):
        draft = json.loads(path.read_text(encoding="utf-8"))
        if draft.get("title") == title or path.stem == title:
            return path
    return None


def apply(root: Path, patch: dict, dry_run: bool) -> int:
    problems = 0
    for title, changes in patch.items():
        path = find_draft(root, title)
        if path is None:
            print(f"!! no draft titled {title!r}", file=sys.stderr)
            problems += 1
            continue
        draft = json.loads(path.read_text(encoding="utf-8"))
        by_id = {line["id"]: line for line in draft["lyrics"]}
        touched = []

        for field in LINE_FIELDS:
            for line_id, value in (changes.get(field) or {}).items():
                line = by_id.get(line_id)
                if line is None:
                    print(f"!! {title}: no {line_id}", file=sys.stderr)
                    problems += 1
                    continue
                if not isinstance(value, str) or not value.strip():
                    print(f"!! {title} {line_id} {field}: empty", file=sys.stderr)
                    problems += 1
                    continue
                if line.get(field) != value:
                    line[field] = value
                    touched.append(f"{line_id}.{field}")

        for note_id, fields in (changes.get("notes") or {}).items():
            found = False
            for section in NOTE_SECTIONS:
                for item in draft.get(section, []):
                    if item.get("id") != note_id:
                        continue
                    found = True
                    for field, value in fields.items():
                        if field == "check":
                            check = item.get("check")
                            if not isinstance(check, dict):
                                print(f"!! {title} {note_id}: no check block", file=sys.stderr)
                                problems += 1
                                continue
                            for sub, sub_value in value.items():
                                if sub not in CHECK_FIELDS:
                                    print(f"!! {title} {note_id}.check: field {sub} not allowed", file=sys.stderr)
                                    problems += 1
                                    continue
                                if check.get(sub) != sub_value:
                                    check[sub] = sub_value
                                    touched.append(f"{note_id}.check.{sub}")
                            continue
                        if field in TRANSLATION_FIELDS and section == "grammar":
                            print(f"!! {title} {note_id}.{field}: grammar items have no translation", file=sys.stderr)
                            problems += 1
                            continue
                        if field not in NOTE_FIELDS and field not in TRANSLATION_FIELDS:
                            print(f"!! {title} {note_id}: field {field} not allowed", file=sys.stderr)
                            problems += 1
                            continue
                        if not isinstance(value, str) or not value.strip():
                            print(f"!! {title} {note_id}.{field}: empty", file=sys.stderr)
                            problems += 1
                            continue
                        if item.get(field) != value:
                            item[field] = value
                            touched.append(f"{note_id}.{field}")
            if not found:
                print(f"!! {title}: no note {note_id}", file=sys.stderr)
                problems += 1

        for group, entries in (changes.get("highlights") or {}).items():
            if group not in HIGHLIGHT_GROUPS:
                print(f"!! {title}: highlight group {group} not allowed", file=sys.stderr)
                problems += 1
                continue
            by_lexeme = {h.get("lexemeId"): h for h in draft.get("highlights", {}).get(group, [])}
            for lexeme_id, fields in entries.items():
                target = by_lexeme.get(lexeme_id)
                if target is None:
                    print(f"!! {title}: no highlight {lexeme_id} in {group}", file=sys.stderr)
                    problems += 1
                    continue
                for field, value in fields.items():
                    if field not in HIGHLIGHT_FIELDS:
                        print(f"!! {title} {lexeme_id}: field {field} not allowed", file=sys.stderr)
                        problems += 1
                        continue
                    if target.get(field) != value:
                        target[field] = value
                        touched.append(f"{group}/{lexeme_id}.{field}")

        # audit every Persian field we just wrote
        for line_id, line in by_id.items():
            for field in LINE_FIELDS:
                if f"{line_id}.{field}" not in touched:
                    continue
                if STIFF.search(line[field]):
                    print(f"  ! stiff Persian in {title} {line_id}: {line[field][:60]}")
        for section in NOTE_SECTIONS:
            for item in draft.get(section, []):
                for field in NOTE_FIELDS:
                    key = f"{item.get('id')}.{field}"
                    if key in touched and REFERENCE.search(item.get(field, "")):
                        print(f"  ! line reference still in {title} {key}")
                        problems += 1
                check = item.get("check") or {}
                for field in CHECK_FIELDS:
                    if f"{item.get('id')}.check.{field}" in touched and REFERENCE.search(check.get(field, "")):
                        print(f"  ! line reference still in {title} {item.get('id')}.check.{field}")
                        problems += 1

        if touched:
            text = json.dumps(draft, ensure_ascii=False, indent=2) + "\n"
            if not dry_run:
                path.write_text(text, encoding="utf-8")
            print(f"{title:32s} {len(touched):3d} field(s) updated")
    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("drafts")
    ap.add_argument("patch")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    patch = json.loads(Path(args.patch).read_text(encoding="utf-8"))
    problems = apply(Path(args.drafts), patch, args.dry_run)
    if problems:
        print(f"\n{problems} problem(s)", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
