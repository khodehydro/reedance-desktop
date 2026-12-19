#!/usr/bin/env python3
"""Add `lyrics[].sync` timings to Reedance song drafts.

Takes the LRCLIB records fetched by `other/scripts/fetch-lyricsync.mjs` and writes a
timing block on every lyric line it can place confidently. Nothing else in the
draft is touched: text, translations, tokens, ids and the story stay byte-for-byte
identical, and the file is re-serialised exactly the way the content pipeline
serialises it (2-space indent, UTF-8, trailing newline, key order preserved).

Rules (mirroring Studio 1.0.41 `src/shared/lyricsync.ts`):

* only `lyrics[].sync` is written — never a flat `startMs`/`endMs`;
* `startMs` is strictly increasing in line order (order-preserving alignment);
* a line is written only when its text really matches the timed line, so a
  renumbered draft cannot drift onto the wrong line;
* weak matches and lines with no match are left untouched (no `sync` key at all),
  so Studio's own import/review flow decides what to do with them;
* `confidence` is derived from the text score, `source` is a neutral label.

Usage:
    python3 other/scripts/lyricsync-align.py --raw .lyricsync-raw --drafts reedance/en/01 [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

SYNC_SOURCE = "provider-a"          # slug allowed by the draft contract
MIN_SCORE = 0.62                    # below this the line gets no timing at all
MIN_CONFIDENCE = 0.62               # Studio treats < 0.60 as "low confidence"
MAX_SPAN_MS = 16_000                # a lyric line lasting longer than this is suspect
MIN_GAP_MS = 200                    # two lines sung closer than this are one line
CREDIT = re.compile(r"\s[-–—]\s")   # "Song - Artist" credit lines from the provider
STAMP = re.compile(r"^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]")
META = re.compile(r"^\[[A-Za-z#]+:.*\]$")
PARENS = re.compile(r"\([^)]*\)|（[^）]*）|\[[^\]]*\]")
FILLER = {"oh", "yeah", "ah", "aha", "mmm", "hmm", "hey", "ha", "huh", "ooh", "whoa", "woah", "la", "na", "da"}


# --------------------------------------------------------------------------- text

def sync_key(text: str) -> str:
    """Same folding as Studio's `syncTextKey`: NFKC, lower, punctuation → space."""
    value = unicodedata.normalize("NFKC", text or "").lower()
    value = re.sub(r"[\W_]+", " ", value, flags=re.UNICODE)
    return re.sub(r"\s+", " ", value).strip()


def variants(text: str) -> set[str]:
    """The line, the line without parenthesised backing vocals, and without filler words."""
    keys = []
    for value in (text, PARENS.sub(" ", text)):
        keys.append(sync_key(value))
        keys.append(" ".join(w for w in sync_key(value).split() if w not in FILLER))
    return {k for k in keys if k}


def similarity(a: str, b: str) -> float:
    """Blend of token overlap and edge agreement; 1.0 for identical text."""
    if a == b:
        return 1.0
    ta, tb = a.split(), b.split()
    if not ta or not tb:
        return 0.0
    sa, sb = set(ta), set(tb)
    shared = len(sa & sb)
    if not shared:
        return 0.0
    jaccard = shared / len(sa | sb)
    head = 1.0 if ta[:2] == tb[:2] else 0.0
    tail = 1.0 if ta[-2:] == tb[-2:] else 0.0
    return min(0.95, 0.55 * jaccard + 0.25 * head + 0.15 * tail)


def score_line(line_text: str, lrc_text: str) -> float:
    score = max(similarity(v, sync_key(lrc_text)) for v in variants(line_text))
    key = sync_key(line_text)
    gold = sync_key(lrc_text)
    if key and gold and (key in gold or gold in key):
        score = max(score, 0.86)   # one line is a fragment of the other
    else:
        # token containment either way, for lines the provider split or merged
        a, b = key.split(), gold.split()
        if len(a) >= 3 and len(b) >= 3:
            if set(a) <= set(b) or set(b) <= set(a):
                score = max(score, 0.84)
    return score


# ---------------------------------------------------------------------- providers

def parse_lrc(text: str) -> list[tuple[int, str]]:
    """`[mm:ss.xx] text` → [(start_ms, text)] ordered by time; blank lines dropped."""
    out: list[tuple[int, str]] = []
    for raw in (text or "").replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        line = raw.lstrip("\ufeff").strip()
        if not line or META.match(line):
            continue
        stamps, rest = [], line
        while (m := STAMP.match(rest)) is not None:
            minutes, seconds, frac = int(m.group(1)), int(m.group(2)), m.group(3)
            frac_ms = 0
            if frac:
                frac_ms = int(frac) * (100 if len(frac) == 2 else 10 if len(frac) == 3 else 1)
            stamps.append((minutes * 60 + seconds) * 1000 + frac_ms)
            rest = rest[m.end():]
        body = rest.strip()
        if not stamps or not body:
            continue                      # a bare stamp marks an instrumental gap
        out.extend((stamp, body) for stamp in stamps)
    out.sort(key=lambda item: item[0])
    return out


def parse_lyricsfile(lyricsfile: str | None) -> list[tuple[int, str]]:
    """Line-level `- text:` / `start_ms:` pairs from a lyricsfile document."""
    out: list[tuple[int, str]] = []
    text = None
    for raw in (lyricsfile or "").split("\n"):
        item = re.match(r"^- text: (.*)$", raw)
        if item:
            text = item.group(1).strip()
            continue
        stamp = re.match(r"^  start_ms: (\d+)$", raw)
        if stamp and text:
            out.append((int(stamp.group(1)), text))
            text = None
    return out


def parse_ends(lyricsfile: str | None) -> dict[int, int]:
    """`start_ms` → `end_ms` from the line-level part of a lyricsfile document."""
    ends: dict[int, int] = {}
    start = None
    for raw in (lyricsfile or "").split("\n"):
        if raw.startswith("- text:"):
            start = None
        elif start is None and (m := re.match(r"^  start_ms: (\d+)$", raw)):
            start = int(m.group(1))
        elif start is not None and (m := re.match(r"^  end_ms: (\d+)$", raw)):
            ends[start] = int(m.group(1))
            start = None
    return ends


def sources(record: dict) -> list[tuple[list[tuple[int, str]], dict[int, int], dict]]:
    """Every usable timing set for a track, best-guess order first."""
    out = []
    for candidate in record.get("candidates", []):
        lrc = parse_lrc(candidate.get("syncedLyrics") or "")
        if lrc:
            out.append((lrc, parse_ends(candidate.get("lyricsfile")), candidate))
    for candidate in record.get("candidates", []):
        lines = parse_lyricsfile(candidate.get("lyricsfile"))
        if lines:
            out.append((lines, parse_ends(candidate.get("lyricsfile")), candidate))
    return out


def pick_source(record: dict, lines: list[dict] | None = None,
                threshold: float = MIN_SCORE) -> tuple[list[tuple[int, str]], dict[int, int], dict]:
    """The candidate that explains the most of this draft, not just the closest duration."""
    options = sources(record)
    if not options:
        return [], {}, {}
    if not lines:
        return options[0]
    best, best_score = options[0], -1.0
    for timed, ends, candidate in options:
        pairs = align(lines, timed, threshold)
        total = sum(score for _, _, score in pairs)
        if total > best_score:
            best, best_score = (timed, ends, candidate), total
    return best


# ----------------------------------------------------------------------- aligner

def align(lines: list[dict], timed: list[tuple[int, str]], threshold: float,
          gap_penalty: float = 0.03) -> list[tuple[int, int, float]]:
    """Longest-scoring monotonic path: [(draft_index, timed_index, score)]."""
    timed = [(t, s) for t, s in timed if sync_key(s) and not CREDIT.search(s)]
    n, m = len(lines), len(timed)
    if not n or not m:
        return []
    scores = [[0.0] * m for _ in range(n)]
    for i, line in enumerate(lines):
        for j, (_, text) in enumerate(timed):
            scores[i][j] = score_line(line["text"], text)

    NEG = float("-inf")
    best = [[NEG] * (m + 1) for _ in range(n + 1)]
    step = [[None] * (m + 1) for _ in range(n + 1)]
    best[0][0] = 0.0
    for i in range(n + 1):
        for j in range(m + 1):
            if i == 0 and j == 0:
                continue
            value, move = NEG, None
            if i and best[i - 1][j] - gap_penalty > value:
                value, move = best[i - 1][j] - gap_penalty, "up"
            if j and best[i][j - 1] - gap_penalty > value:
                value, move = best[i][j - 1] - gap_penalty, "left"
            if i and j and scores[i - 1][j - 1] >= threshold:
                candidate = best[i - 1][j - 1] + scores[i - 1][j - 1]
                if candidate > value:
                    value, move = candidate, "diag"
            best[i][j], step[i][j] = value, move

    i, j, pairs = n, m, []
    while i or j:
        move = step[i][j]
        if move == "diag":
            pairs.append((i - 1, j - 1, scores[i - 1][j - 1]))
            i, j = i - 1, j - 1
        elif move == "up":
            i -= 1
        else:
            j -= 1
    pairs.reverse()
    return pairs


def build_sync(lines: list[dict], timed: list[tuple[int, str]], ends: dict[int, int],
               audio_ms: int, threshold: float) -> tuple[dict[int, dict], list[dict]]:
    pairs = align(lines, timed, threshold)
    # two draft lines on the same instant would fight over one syllable: keep the better one
    kept: list[tuple[int, int, float]] = []
    for pair in pairs:
        if kept and timed[pair[1]][0] - timed[kept[-1][1]][0] < MIN_GAP_MS:
            if pair[2] > kept[-1][2]:
                kept[-1] = pair
            continue
        kept.append(pair)
    pairs = kept
    syncs: dict[int, dict] = {}
    skipped: list[dict] = []
    for order, (i, j, score) in enumerate(pairs):
        start = timed[j][0]
        if start >= audio_ms:
            skipped.append({"line": lines[i]["id"], "why": "after-audio-end"})
            continue
        next_start = None
        for k in range(order + 1, len(pairs)):
            if timed[pairs[k][1]][0] > start:
                next_start = timed[pairs[k][1]][0]
                break
        confidence = round(min(0.97, 0.25 + 0.75 * score), 2)
        block: dict = {"startMs": start}
        # endMs only when the provider gives one for this very line and it fits.
        end = ends.get(start)
        if end is None and ends:
            near = min(ends, key=lambda k: abs(k - start))
            if abs(near - start) <= 300:
                end = ends[near]
        limit = next_start if next_start is not None else audio_ms
        if end is not None and start + 400 <= end <= limit - 40 and end - start <= MAX_SPAN_MS:
            block["endMs"] = end
        if confidence < MIN_CONFIDENCE:
            skipped.append({"line": lines[i]["id"], "why": "low-confidence", "score": round(score, 2)})
            continue
        block["confidence"] = confidence
        block["source"] = SYNC_SOURCE
        syncs[i] = block
    return syncs, skipped


# -------------------------------------------------------------------------- main

def slug_for(name: str) -> str:
    """Loose key: "Come & Get It", "come-and-get-it" and "Come & Get It (feat. …)" meet."""
    return re.sub(r"[^a-z0-9]+", "", name.lower()).replace("and", "")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default=".lyricsync-raw")
    ap.add_argument("--drafts", default="reedance/en/01")
    ap.add_argument("--threshold", type=float, default=MIN_SCORE)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", default=None, help="restrict to one song slug")
    args = ap.parse_args()

    by_slug: dict[str, Path] = {}
    for path in sorted(Path(args.drafts).glob("*/*.rddraft.json")):
        by_slug[slug_for(path.parent.name)] = path
        title = json.loads(path.read_text(encoding="utf-8")).get("title") or ""
        by_slug.setdefault(slug_for(title), path)

    def find_draft(key: str) -> Path | None:
        """Exact key, else the closest key one of which prefixes the other."""
        if key in by_slug:
            return by_slug[key]
        best = None
        for candidate, path in by_slug.items():
            if len(key) >= 4 and (candidate.startswith(key) or key.startswith(candidate)):
                if best is None or len(candidate) < len(best):
                    best = candidate
        return by_slug.get(best) if best else None
    total_lines = total_synced = 0
    reports = []

    for raw_path in sorted(Path(args.raw).glob("*.json")):
        slug = raw_path.stem
        draft_path = find_draft(slug_for(slug))
        if draft_path is None:
            print(f"!! no draft for {slug}", file=sys.stderr)
            continue
        if args.only and args.only not in slug:
            continue
        record = json.loads(raw_path.read_text(encoding="utf-8"))
        text = draft_path.read_text(encoding="utf-8")
        draft = json.loads(text)
        lines = draft["lyrics"]
        timed, ends, candidate = pick_source(record, lines, args.threshold)
        audio_ms = int(round((candidate.get("duration") or record.get("duration") or 0) * 1000))
        syncs, skipped = build_sync(lines, timed, ends, audio_ms, args.threshold)

        for index, block in syncs.items():
            lines[index]["sync"] = block
        output = json.dumps(draft, ensure_ascii=False, indent=2) + "\n"
        if not args.dry_run:
            draft_path.write_text(output, encoding="utf-8")

        sung = [l for l in lines]
        total_lines += len(sung)
        total_synced += len(syncs)
        low = [s for s in skipped if s["why"] == "low-confidence"]
        reports.append({
            "song": draft_path.stem,
            "source_id": candidate.get("id"),
            "audio_s": candidate.get("duration"),
            "lines": len(sung),
            "synced": len(syncs),
            "low": len(low),
            "unmatched": len(sung) - len(syncs) - len(low) - len([s for s in skipped if s["why"] == "after-audio-end"]),
            "with_end": sum(1 for b in syncs.values() if "endMs" in b),
        })
        print(f"{draft_path.stem:32s} synced={len(syncs):3d}/{len(sung):3d} "
              f"end={sum(1 for b in syncs.values() if 'endMs' in b):3d} low={len(low):2d} "
              f"src={candidate.get('id')}")

    print(f"\ntotal synced {total_synced}/{total_lines} "
          f"({100.0 * total_synced / max(1, total_lines):.1f}%)")
    if not args.dry_run:
        print(json.dumps(reports, ensure_ascii=False, indent=1)[:0] or "", end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())


def review(drafts: Path, raw: Path, slugs: list[str], threshold: float) -> None:
    """Print the alignment for one or more songs, for eyeballing."""
    by_key: dict[str, Path] = {}
    for path in sorted(drafts.glob("*/*.rddraft.json")):
        by_key[slug_for(path.parent.name)] = path
        by_key.setdefault(slug_for(json.loads(path.read_text(encoding="utf-8")).get("title") or ""), path)
    for raw_path in sorted(raw.glob("*.json")):
        if not any(s in raw_path.stem for s in slugs):
            continue
        key = slug_for(raw_path.stem)
        draft_path = by_key.get(key) or next(
            (p for k, p in by_key.items() if k.startswith(key) or key.startswith(k)), None)
        if draft_path is None:
            continue
        lines = json.loads(draft_path.read_text(encoding="utf-8"))["lyrics"]
        timed, ends, cand = pick_source(json.loads(raw_path.read_text(encoding="utf-8")), lines)
        pairs = align(lines, timed, threshold)
        print(f"\n### {draft_path.stem}  ({len(lines)} lines, {len(pairs)} placed, {cand.get('duration')}s)")
        placed = {i: (j, s) for i, j, s in pairs}
        prev = None
        for i, line in enumerate(lines):
            if i in placed:
                j, s = placed[i]
                mark = "" if prev is None or timed[j][0] > prev else "  <<< ORDER"
                prev = timed[j][0]
                print(f"  {i:3d} {timed[j][0]:7d} {s:.2f}{mark}  {line['text'][:58]}")
            else:
                print(f"  {i:3d}       -      {line['text'][:58]}")
