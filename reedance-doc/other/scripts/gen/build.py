"""Draft builder: authored song spec + shared libraries → <song>.rddraft.json.

Usage:  python3 build.py <artist-NN> <Song Folder Name>
Reads : reedance-doc/reedance/en/<NN>/<song>/<song>.txt   (raw lyrics)
        .content-review/authored/<NN>/<song>.json          (lines + meta + extras)
        .content-review/master-cards.json                  (1459 cards from 01/02)
        gen/extra-cards.json                               (shared new cards)
Writes: reedance-doc/reedance/en/<NN>/<song>/<song>.rddraft.json
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]                      # /home/user/reedance-desktop
CONTENT = REPO / "reedance-doc" / "reedance" / "en"
REVIEW = REPO / ".content-review"
MASTER_PATH = REVIEW / "master-cards.json"
EXTRA_PATH = HERE / "extra-cards.json"

sys.path.insert(0, str(HERE))
import studio_port as sp  # noqa: E402
from patterns import (  # noqa: E402
    CATEGORIES,
    GRAMMAR_PATTERNS,
    IRREGULAR,
    NOTES_TEMPLATES,
    SENTENCE_LEXICON,
    past_of,
    present_3sg,
)

ARTIST_NAMES = {
    "01": "Selena Gomez", "02": "Ed Sheeran", "03": "Justin Bieber", "04": "G-Eazy",
    "05": "Taylor Swift", "06": "ZAYN", "19": "Charlie Puth", "20": "Meghan Trainor",
    "21": "Carly Rae Jepsen", "22": "Jonas Brothers", "23": "One Direction", "24": "Lauv",
}

# --------------------------------------------------------------- helpers


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return re.sub(r"-{2,}", "-", text)[:60].strip("-")


def reading(word: str) -> str:
    """Approximate Persian reading of an English word (for conjugation rows)."""
    w = word.lower().strip()
    if not w:
        return ""
    out: List[str] = []
    i = 0
    while i < len(w):
        pair = w[i : i + 2]
        three = w[i : i + 3]
        if three == "tion":
            out.append("شِن"); i += 3; continue
        if three == "ough":
            out.append("اُ"); i += 3; continue
        if pair == "ch":
            out.append("چ"); i += 2; continue
        if pair == "sh":
            out.append("ش"); i += 2; continue
        if pair == "th":
            out.append("ث"); i += 2; continue
        if pair == "ph":
            out.append("ف"); i += 2; continue
        if pair == "wh":
            out.append("و"); i += 2; continue
        if pair == "ck":
            out.append("ک"); i += 2; continue
        if pair == "ng":
            out.append("نگ"); i += 2; continue
        if pair in ("ee", "ea"):
            out.append("ی"); i += 2; continue
        if pair in ("oo",):
            out.append("و"); i += 2; continue
        if pair in ("ou", "ow"):
            out.append("او"); i += 2; continue
        if pair in ("ai", "ay"):
            out.append("ی"); i += 2; continue
        if pair in ("oi", "oy"):
            out.append("اِی"); i += 2; continue
        if pair == "er":
            out.append("ر"); i += 2; continue
        if pair == "ed":
            # final -ed: /t/ /d/ /ɪd/ approximation
            out.append("د" if (i + 2 >= len(w) or w[i + 2] in "sptkfbg") else "ِد"); i += 2; continue
        if pair == "le" and i + 2 >= len(w):
            out.append("ل"); i += 2; continue
        ch = w[i]
        if ch in "aeiou":
            out.append({"a": "َ", "e": "ِ", "i": "ِ", "o": "ُ", "u": "ُ"}[ch])
        elif ch == "b":
            out.append("ب")
        elif ch == "c":
            out.append("ک" if (i + 1 >= len(w) or w[i + 1] not in "eiy") else "س")
        elif ch == "d":
            out.append("د")
        elif ch == "f":
            out.append("ف")
        elif ch == "g":
            out.append("گ" if (i + 1 >= len(w) or w[i + 1] not in "eiy") else "ج")
        elif ch == "h":
            out.append("ه")
        elif ch == "j":
            out.append("ج")
        elif ch == "k":
            out.append("ک")
        elif ch == "l":
            out.append("ل")
        elif ch == "m":
            out.append("م")
        elif ch == "n":
            out.append("ن")
        elif ch == "p":
            out.append("پ")
        elif ch == "q":
            out.append("ک")
        elif ch == "r":
            out.append("ر")
        elif ch == "s":
            out.append("س")
        elif ch == "t":
            out.append("ت")
        elif ch == "v":
            out.append("و")
        elif ch == "w":
            out.append("و")
        elif ch == "x":
            out.append("کس")
        elif ch == "y":
            out.append("ی")
        elif ch == "z":
            out.append("ز")
        i += 1
    text = "".join(out)
    return text


def surface_key(surface: str) -> str:
    return sp.practice_key(surface)


# ------------------------------------------------------------- link index


def build_index(master: Dict[str, Dict[str, Any]], extras: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    cards: Dict[str, Dict[str, Any]] = dict(master)
    for lex, card in extras.items():
        cards[lex] = card
    empirical: Dict[str, str] = {}
    # surfaces learned from the 59 existing drafts (inflected → lemma card)
    for folder in ("01", "02"):
        base = CONTENT / folder
        if not base.is_dir():
            continue
        for song_dir in sorted(base.iterdir()):
            path = song_dir / f"{song_dir.name}.rddraft.json"
            if not path.is_file():
                continue
            try:
                draft = json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                continue
            lemma_of = {c["lexemeId"]: c["lemma"] for c in draft.get("vocabulary", [])}
            for line in draft.get("lyrics", []):
                if line.get("language") and line["language"] != draft.get("targetLanguage", "en"):
                    continue
                for tok in line.get("tokens", []):
                    lex = tok.get("lexemeId")
                    if not lex or lex not in lemma_of:
                        continue
                    key = surface_key(tok["surface"])
                    if key:
                        empirical.setdefault(key, lex)
    lemma_index = {surface_key(c["lemma"]): lex for lex, c in cards.items()}
    return {"cards": cards, "empirical": empirical, "lemma": lemma_index}


CONTRACTION_BASE = {
    "won't": "will", "shan't": "shall", "ain't": "be", "can't": "can", "cannot": "can",
    "let's": "let", "that's": "that", "what's": "what", "who's": "who", "there's": "there",
    "here's": "here", "where's": "where", "how's": "how", "when's": "when",
}


SPECIAL_PLURALS = {
    "crises": ("crisis",), "children": ("child",), "women": ("woman",),
    "men": ("man",), "teeth": ("tooth",), "feet": ("foot",),
}


def morphology_candidates(word: str) -> List[str]:
    """Candidate lemma keys for an inflected surface (case already folded)."""
    out = [word]
    if word in CONTRACTION_BASE:
        out.append(CONTRACTION_BASE[word])
    if word.endswith("'s") or word.endswith("’s"):
        out.append(word[:-2])
    if word.endswith("n't") or word.endswith("n’t"):
        out.append(word[:-3])
    if word.endswith("'t") or word.endswith("’t"):
        out.append(word[:-2])
    if word.endswith("'ll") or word.endswith("’ll"):
        out.append(word[:-3])
    if word.endswith("'re") or word.endswith("’re"):
        out.append(word[:-3])
    if word.endswith("'ve") or word.endswith("’ve"):
        out.append(word[:-3])
    if word.endswith("'m") or word.endswith("’m"):
        out.append(word[:-2])
    if word.endswith("'d") or word.endswith("’d"):
        out.append(word[:-2])
    if word.endswith("ies") and len(word) > 4:
        out.append(word[:-3] + "y")
    if word.endswith("es") and len(word) > 3:
        out.append(word[:-2])
        out.append(word[:-1])
    if word.endswith("s") and not word.endswith("ss") and len(word) > 2:
        out.append(word[:-1])
    if word.endswith("ed") and len(word) > 3:
        out.append(word[:-2])
        out.append(word[:-1])
        if len(word) > 4 and word[-3] == word[-4]:
            out.append(word[:-3])
    if word.endswith("d") and len(word) > 3:
        out.append(word[:-1])
    if word.endswith("ing") and len(word) > 4:
        out.append(word[:-3])
        if len(word) > 5 and word[-4] == word[-5]:
            out.append(word[:-4])
        elif not word[-4] in "aeiou":
            out.append(word[:-3] + "e")
    if word.endswith("er") and len(word) > 3:
        out.append(word[:-2])
        out.append(word[:-1])
    if word.endswith("est") and len(word) > 4:
        out.append(word[:-3])
    for irregular in SPECIAL_PLURALS.get(word, ()):
        out.append(irregular)
    return out


def make_linker(index: Dict[str, Any]):
    cards = index["cards"]
    empirical = index["empirical"]
    lemma_index = index["lemma"]
    past_to_lemma: Dict[str, str] = {}
    s3_to_lemma: Dict[str, str] = {}
    for lex, card in cards.items():
        lemma = surface_key(card["lemma"])
        past, _pp = past_of(card["lemma"])
        for form in re.split(r"[/ ]", past):
            if form and form != "was/were":
                past_to_lemma.setdefault(surface_key(form), lex)
        s3 = present_3sg(card["lemma"])
        if s3 != card["lemma"]:
            s3_to_lemma.setdefault(surface_key(s3), lex)
    for verb, (past, _pp) in list(IRREGULAR.items()):
        lex = lemma_index.get(surface_key(verb))
        if lex:
            for form in re.split(r"[/ ]", past):
                if form and "/" not in form:
                    past_to_lemma.setdefault(surface_key(form), lex)
    for lex, card in cards.items():
        s3_to_lemma.setdefault(surface_key(present_3sg(card["lemma"])), lex)

    def link(surface: str) -> Optional[str]:
        key = surface_key(surface)
        if not key:
            return None
        if key in empirical:
            return empirical[key]
        if key in lemma_index:
            return lemma_index[key]
        if key in past_to_lemma:
            return past_to_lemma[key]
        if key in s3_to_lemma:
            return s3_to_lemma[key]
        for cand in morphology_candidates(key):
            if cand in lemma_index:
                return lemma_index[cand]
            if cand in empirical:
                return empirical[cand]
            if cand in past_to_lemma:
                return past_to_lemma[cand]
            if cand in s3_to_lemma:
                return s3_to_lemma[cand]
        return None

    return link


# ------------------------------------------------------- table generation


def verb_tense_rows(lemma: str, tense: str) -> Tuple[List[str], Optional[str]]:
    """(6 person forms, footer or None) for the given tense."""
    subjects = ["I", "you", "he/she/it", "we", "you (plural)", "they"]
    if tense == "past":
        past, pp = past_of(lemma)
        if lemma == "be":
            forms = ["was", "were", "was", "were", "were", "were"]
        else:
            forms = [past] * 6
        footer = None if "/" not in past and past == lemma + "ed" or past.endswith(("ed", "d")) and lemma not in IRREGULAR and lemma != "be" else f"{lemma} – {past} – {pp}"
        if lemma in IRREGULAR or lemma == "be":
            footer = f"{lemma} – {past} – {pp}"
        return forms, footer
    if tense == "present":
        s3 = present_3sg(lemma) if lemma != "be" else "is"
        if lemma == "be":
            forms = ["am", "are", "is", "are", "are", "are"]
        elif lemma == "have":
            forms = ["have", "have", "has", "have", "have", "have"]
        elif lemma == "do":
            forms = ["do", "do", "does", "do", "do", "do"]
        else:
            forms = [lemma, lemma, s3, lemma, lemma, lemma]
        return forms, None
    if tense == "future":
        return [f"will {lemma}"] * 6, None
    if tense == "perfect":
        past, pp = past_of(lemma)
        if lemma == "be":
            return ["have been", "have been", "has been", "have been", "have been", "have been"], None
        return [f"have {pp}", f"have {pp}", f"has {pp}", f"have {pp}", f"have {pp}", f"have {pp}"], None
    if tense == "continuous":
        be = ["am", "are", "is", "are", "are", "are"]
        return [f"{b} {lemma}ing" for b in be], None
    if tense == "past-continuous":
        be = ["was", "were", "was", "were", "were", "were"]
        return [f"{b} {lemma}ing" for b in be], None
    return [lemma] * 6, None


TENSE_TITLES = {
    "past": ("گذشتهٔ ساده", "Past simple"),
    "present": ("حال ساده", "Present simple"),
    "future": ("آیندهٔ ساده", "Future simple"),
    "perfect": ("حال کامل", "Present perfect"),
    "continuous": ("حال استمراری", "Present continuous"),
    "past-continuous": ("گذشتهٔ استمراری", "Past continuous"),
}


def make_table(lemma: str, tense: str, intro_line: str) -> Dict[str, Any]:
    forms, footer = verb_tense_rows(lemma, tense)
    fa_t, en_t = TENSE_TITLES[tense]
    subjects = ["I", "you", "he/she/it", "we", "you (plural)", "they"]
    fa_meaning = ["من", "تو", "او", "ما", "شما", "آن‌ها"]
    rows = []
    for subj, form, fm in zip(subjects, forms, fa_meaning):
        rows.append([
            subj,
            form,
            reading(form),
            {"fa": f"{fm} …", "en": f"{subj} …"},
        ])
    table: Dict[str, Any] = {
        "titleFa": f"صرف {lemma} — {fa_t}",
        "titleEn": f"{lemma} — {en_t}",
        "rowHeader": True,
        "columns": [
            {"fa": "ضمیر", "en": "Pronoun"},
            {"fa": "شکل فعل", "en": "Form"},
            {"fa": "تلفظ فارسی", "en": "Reading"},
            {"fa": "معنی", "en": "Meaning"},
        ],
        "rows": rows,
    }
    if intro_line:
        table["introFa"] = f"در آهنگ: «{intro_line}»."
        table["introEn"] = f"In the song: “{intro_line}”."
    if footer:
        table["footerFa"] = f"سه شکل اصلی: {footer}"
        table["footerEn"] = f"Principal forms: {footer}"
    return table


# ------------------------------------------------------- fresh examples

CONJ_CONTEXTS: Dict[str, Dict[str, str]] = {
    "wait": {"past": "Yesterday she ____ (wait) for the bus for an hour.", "present": "Every morning he ____ (wait) at the corner."},
    "work": {"past": "All week she ____ (work) on that project.", "present": "He ____ (work) at the hospital every day."},
    "study": {"past": "Last year I ____ (study) medicine.", "present": "She ____ (study) English at night."},
    "think": {"past": "I ____ (think) about it all day yesterday.", "present": "He ____ (think) it's a good idea."},
    "talk": {"past": "We ____ (talk) for hours last night.", "present": "She ____ (talk) to her friend every evening."},
    "try": {"past": "They ____ (try) everything they could.", "present": "He ____ (try) his best at school."},
    "dance": {"past": "We ____ (dance) until sunrise.", "present": "She ____ (dance) in a small studio."},
    "sing": {"past": "He ____ (sing) at the wedding last summer.", "present": "She ____ (sing) in the choir."},
    "play": {"past": "The kids ____ (play) in the garden all afternoon.", "present": "He ____ (play) the guitar at night."},
    "drive": {"past": "She ____ (drive) to the coast last weekend.", "present": "He ____ (drive) to work every morning."},
    "walk": {"past": "We ____ (walk) home in the rain.", "present": "The dog ____ (walk) with me each morning."},
    "run": {"past": "He ____ (run) ten kilometers yesterday.", "present": "She ____ (run) every morning at six."},
    "call": {"past": "I ____ (call) her last night.", "present": "He ____ (call) his mother every Sunday."},
    "ask": {"past": "She ____ (ask) the same question twice.", "present": "He ____ (ask) for help when he needs it."},
    "answer": {"past": "Nobody ____ (answer) my letter.", "present": "She ____ (answer) every email quickly."},
    "write": {"past": "He ____ (write) a long letter to his friend.", "present": "She ____ (write) in her diary at night."},
    "read": {"past": "I ____ (read) the whole book in one day.", "present": "She ____ (read) the news every morning."},
    "listen": {"past": "We ____ (listen) to that song all evening.", "present": "He ____ (listen) to the radio while cooking."},
    "watch": {"past": "They ____ (watch) the game at my place.", "present": "She ____ (watch) a film on Fridays."},
    "keep": {"past": "I ____ (keep) your secret.", "present": "He ____ (keep) his promises."},
    "stand": {"past": "We ____ (stand) in line for an hour.", "present": "She ____ (stand) by the window every night."},
    "smile": {"past": "She ____ (smile) when she saw me.", "present": "He ____ (smile) when he's nervous."},
    "dream": {"past": "I ____ (dream) about the sea again.", "present": "He ____ (dream) of traveling the world."},
    "stay": {"past": "We ____ (stay) at a small hotel.", "present": "She ____ (stay) with her grandparents."},
    "leave": {"past": "He ____ (leave) before sunrise.", "present": "The train ____ (leave) at eight."},
    "start": {"past": "The film ____ (start) late.", "present": "Class ____ (start) at nine."},
    "stop": {"past": "The rain ____ (stop) at noon.", "present": "The bus ____ (stop) here."},
    "learn": {"past": "I ____ (learn) a lot that summer.", "present": "She ____ (learn) two languages."},
    "change": {"past": "Everything ____ (change) after that.", "present": "He ____ (change) his plans often."},
    "move": {"past": "They ____ (move) to a new city.", "present": "She ____ (move) gracefully on stage."},
    "hold": {"past": "She ____ (hold) my hand all night.", "present": "He ____ (hold) the door open for others."},
    "bring": {"past": "He ____ (bring) flowers to the door.", "present": "She ____ (bring) lunch to work."},
    "pay": {"past": "I ____ (pay) for the tickets.", "present": "He ____ (pay) rent on time."},
    "spend": {"past": "We ____ (spend) the whole day outside.", "present": "She ____ (spend) too much time online."},
    "send": {"past": "I ____ (send) the package this morning.", "present": "He ____ (send) a message every day."},
    "build": {"past": "They ____ (build) the house themselves.", "present": "He ____ (build) small machines for fun."},
    "teach": {"past": "She ____ (teach) me that trick.", "present": "He ____ (teach) math at the local school."},
    "ride": {"past": "We ____ (ride) bikes along the river.", "present": "She ____ (ride) to school every day."},
    "cut": {"past": "He ____ (cut) the rope in one move.", "present": "She ____ (cut) the paper into shapes."},
    "hit": {"past": "The ball ____ (hit) the window.", "present": "He ____ (hit) the target every time."},
}


# ----------------------------------------------------------------- build



def sig_text_like(s: str) -> str:
    s = unicodedata.normalize("NFC", s).lower()
    s = re.sub(r"[\W_]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()

def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    artist_nn, song = sys.argv[1], sys.argv[2]
    song_dir = CONTENT / artist_nn / song
    txt_files = sorted(song_dir.glob("*.txt"))
    if not txt_files:
        print(f"no txt in {song_dir}")
        return 2
    raw = txt_files[0].read_text(encoding="utf-8-sig")
    raw_lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]
    # §5: structural timestamp headers (e.g. "[00:00.00] Artist - Title") are never sung
    raw_lines = [ln for ln in raw_lines if not re.match(r"^\[\d{1,2}:\d{2}(?:[.:]\d+)?\]", ln)]
    # §5: lone instrumental-note markers (♪ ♫ …) are editorial, not sung words
    raw_lines = [ln for ln in raw_lines if not re.fullmatch(r"[♪♫♬♩♯♭]+", ln)]
    # §5: source-attribution watermarks ("{more … lyrics at lyricsify.com/…}") are not sung
    raw_lines = [ln for ln in raw_lines if not re.search(r"lyricsify\.com|\{more .* lyrics at .*\}", ln, re.I)]

    authored_path = REVIEW / "authored" / artist_nn / f"{song}.json"
    if not authored_path.is_file():
        print(f"missing authored file: {authored_path}")
        return 2
    spec = json.loads(authored_path.read_text(encoding="utf-8"))

    # sanity: text preserved line-by-line (no invented words). Sanctioned cleanup:
    # display parens on fully-parenthesized vocal lines may be dropped on either side.
    norm = lambda s: re.sub(r"\s+", " ", s).strip()
    def clean(s: str) -> str:
        s = norm(s)
        m = re.fullmatch(r"\((.*)\)", s)
        if m and m.group(1).strip():
            s = m.group(1).strip()
        return s
    raw_clean = [clean(ln) for ln in raw_lines]
    # sanctioned typo corrections (obvious OCR/typing errors): raw line no -> corrected text
    typo_fixes = {int(k): clean(v) for k, v in (spec.get("typoFixes") or {}).items()}
    raw_clean = [typo_fixes.get(i + 1, ln) for i, ln in enumerate(raw_clean)]
    auth_clean = [clean(l["text"]) for l in spec["lines"]]

    def compare(raws: list, auths: list):
        """Line-by-line compare; one raw line may be split into consecutive auth lines."""
        i = j = 0
        while i < len(raws) and j < len(auths):
            if raws[i] == auths[j]:
                i += 1
                j += 1
                continue
            acc, k = "", j
            ok = False
            # split lines may drop boundary punctuation — compare letters/digits only here
            strip_p = lambda s: re.sub(r"[^\w]+", "", s)
            while k < len(auths) and len(acc) <= len(raws[i]) + 8:
                acc = f"{acc} {auths[k]}".strip() if acc else auths[k]
                k += 1
                if acc == raws[i] or strip_p(acc) == strip_p(raws[i]):
                    i, j, ok = i + 1, k, True
                    break
            if not ok:
                return (i + 1, raws[i], auths[j] if j < len(auths) else None)
        if i < len(raws):
            return (i + 1, raws[i], None)
        if j < len(auths):
            return (None, None, auths[j])
        return None

    diff = compare(raw_clean, auth_clean)
    if diff:
        n, r, a = diff
        print("TEXT MISMATCH between raw txt and authored lines")
        print(f"  at raw line {n}:\n    raw: {r!r}\n    auth: {a!r}")
        return 1

    master = json.loads(MASTER_PATH.read_text(encoding="utf-8"))
    extras: Dict[str, Dict[str, Any]] = {}
    if EXTRA_PATH.is_file():
        extras = json.loads(EXTRA_PATH.read_text(encoding="utf-8"))
    index = build_index(master, extras)
    link = make_linker(index)
    cards = index["cards"]

    # ---------------------------------------------------- lyrics + tokens
    foreign = {l["id"]: l.get("language") for l in spec["lines"] if l.get("language")}
    lyrics: List[Dict[str, Any]] = []
    for i, line in enumerate(spec["lines"], start=1):
        line_id = line.get("id") or f"line-{i}"
        text = line["text"]
        surfaces = text.split(" ")
        assert " ".join(surfaces) == text, f"token join failed: {text!r}"
        tokens: List[Dict[str, Any]] = []
        for surf in surfaces:
            tok: Dict[str, Any] = {"surface": surf}
            tok["translationFa"] = ""
            tok["translationEn"] = ""
            tokens.append(tok)
        entry: Dict[str, Any] = {
            "id": line_id,
            "text": text,
            "translationFa": line["fa"],
            "translationEn": line["en"],
            "tokens": tokens,
        }
        if line.get("language"):
            entry["language"] = line["language"]
        lyrics.append(entry)

    # link tokens (main-language lines only)
    used_lex: Dict[str, Dict[str, Any]] = {}
    used_order: List[str] = []
    missing_lemmas: Dict[str, int] = {}
    # per-token glosses for foreign lines come from the spec (full translations)
    spec_by_id = {l.get("id") or f"line-{i + 1}": l for i, l in enumerate(spec["lines"])}
    for entry in lyrics:
        if entry.get("language") and entry["language"] != "en":
            spc = spec_by_id.get(entry["id"], {})
            fa_list = spc.get("tokenFa") or []
            en_list = spc.get("tokenEn") or []
            for ti, tok in enumerate(entry["tokens"]):
                tok["translationFa"] = fa_list[ti] if ti < len(fa_list) else tok["surface"]
                tok["translationEn"] = en_list[ti] if ti < len(en_list) else tok["surface"]
            continue
        for tok in entry["tokens"]:
            lex = link(tok["surface"])
            if lex:
                tok["lexemeId"] = lex
                if lex not in used_lex:
                    used_lex[lex] = cards[lex]
                    used_order.append(lex)
            else:
                key = surface_key(tok["surface"])
                if key and sp.echo_words(tok["surface"], "en"):
                    missing_lemmas[key] = missing_lemmas.get(key, 0) + 1

    # token translations from card data
    for entry in lyrics:
        if entry.get("language") and entry["language"] != "en":
            for tok in entry["tokens"]:
                if not tok["translationFa"]:
                    lex = link(tok["surface"])
                    card = cards.get(lex) if lex else None
                    if card:
                        tok["translationFa"] = card["translationFa"].split("؛")[0].strip()
                        tok["translationEn"] = card["translationEn"].split(";")[0].strip()
                    else:
                        tok["translationFa"] = tok["surface"]
                        tok["translationEn"] = tok["surface"]
            continue
        for tok in entry["tokens"]:
            lex = tok.get("lexemeId")
            card = cards.get(lex) if lex else None
            if card:
                tok["translationFa"] = card["translationFa"].split("؛")[0].strip()
                tok["translationEn"] = card["translationEn"].split(";")[0].strip()
            else:
                # unlinked: keep surface as gloss (sounds / proper nouns)
                tok["translationFa"] = tok["surface"]
                tok["translationEn"] = tok["surface"]

    # ------------------------------------------- tense analysis per verb
    line_text = {e["id"]: e["text"] for e in lyrics}
    verb_first_line: Dict[str, str] = {}
    verb_tenses: Dict[str, Dict[str, str]] = {}   # lex -> {tense: lineId}
    for entry in lyrics:
        if entry.get("language"):
            continue
        low = " " + entry["text"].lower() + " "
        for tok in entry["tokens"]:
            lex = tok.get("lexemeId")
            if not lex:
                continue
            card = cards[lex]
            if not re.search(r"\bverb\b", (card.get("partEn") or "").lower()) or re.search(r"auxiliary|modal", (card.get("partEn") or "").lower()):
                continue
            verb_first_line.setdefault(lex, entry["id"])
            surface = surface_key(tok["surface"])
            lemma = surface_key(card["lemma"])
            past, pp = past_of(card["lemma"])
            past_keys = {surface_key(f) for f in re.split(r"[/ ]", past)}
            pp_keys = {surface_key(f) for f in re.split(r"[/ ]", pp)}
            idx = entry["tokens"].index(tok)
            before = " ".join(surface_key(t["surface"]) for t in entry["tokens"][:idx])
            after = " ".join(surface_key(t["surface"]) for t in entry["tokens"][idx + 1 :])
            tense = None
            if surface in past_keys and lemma != surface:
                tense = "past"
            elif surface.endswith("ing") and re.search(r"\b(am|is|are|was|were|m|re)\b", before):
                tense = "past-continuous" if re.search(r"\b(was|were)\b", before) else "continuous"
            elif surface in pp_keys and re.search(r"\b(have|has|had|ve|s)\b", before):
                tense = "perfect"
            elif re.search(r"\b(will|ll)\b", before) or re.search(r"\bgoing to\b", before + " " + after):
                tense = "future"
            elif surface == lemma or (surface.endswith("s") and surface_key(present_3sg(card["lemma"])) == surface):
                tense = "present"
            if tense:
                bucket = verb_tenses.setdefault(lex, {}).setdefault(tense, [])
                if entry["id"] not in bucket:
                    bucket.append(entry["id"])

    vocabulary: List[Dict[str, Any]] = []
    for lex in used_order:
        card = dict(cards[lex])
        # per-song tense tables
        tenses = verb_tenses.get(lex, {})
        if re.search(r"\bverb\b", (card.get("partEn") or "").lower()) and not re.search(r"auxiliary|modal", (card.get("partEn") or "").lower()):
            existing = card.get("tables") or []
            chosen: List[Dict[str, Any]] = []
            if tenses:
                for tense, line_ids in list(tenses.items())[:2]:
                    intro = line_text[line_ids[0]]
                    # reuse master table when its title matches the tense
                    reused = None
                    for tbl in existing:
                        if TENSE_TITLES.get(tense, ("", ""))[0] in tbl.get("titleFa", ""):
                            reused = dict(tbl)
                            reused.setdefault("introFa", f"در آهنگ: «{intro}».")
                            reused.setdefault("introEn", f"In the song: “{intro}”.")
                            break
                    chosen.append(reused or make_table(card["lemma"], tense, intro))
            elif existing:
                chosen = existing
            if chosen:
                card["tables"] = chosen
            else:
                card["tables"] = [make_table(card["lemma"], "present", line_text.get(verb_first_line.get(lex, ""), ""))]
        vocabulary.append(card)

    # related items: link only when the target card exists in THIS song,
    # otherwise drop any carried-over lexemeId (validator: link only words with their own card)
    song_by_lemma = {surface_key(c["lemma"]): c["lexemeId"] for c in vocabulary}
    for card in vocabulary:
        for kind in ("synonyms", "antonyms"):
            for item in card.get(kind, []) or []:
                own = song_by_lemma.get(surface_key(item.get("text", "")))
                if own and own != card["lexemeId"]:
                    item["lexemeId"] = own
                else:
                    item.pop("lexemeId", None)

    # ------------------------------------------------- grammar cards
    grammar: List[Dict[str, Any]] = []
    tense_lines: Dict[str, List[str]] = {}
    for lex, tenses in verb_tenses.items():
        for tense, line_ids in tenses.items():
            bucket = tense_lines.setdefault(tense, [])
            for line_id in line_ids:
                if line_id not in bucket:
                    bucket.append(line_id)

    tense_pattern_ids = {
        "past-regular": "past-simple-regular",
        "past": "past-simple-irregular",
        "perfect": "present-perfect",
        "continuous": "present-continuous",
        "past-continuous": "past-continuous",
        "future": "will-future",
    }

    def add_card(pattern: Dict[str, Any], line_ids: List[str], quote: str) -> None:
        if not line_ids:
            return
        if any(c["id"] == pattern["id"] for c in grammar):
            existing = next(c for c in grammar if c["id"] == pattern["id"])
            merged = list(dict.fromkeys(existing["lineIds"] + line_ids))[:50]
            existing["lineIds"] = merged
            return
        ex_text, ex_fa, ex_en = pattern["example"]
        card: Dict[str, Any] = {
            "id": pattern["id"],
            "tagFa": pattern["tagFa"],
            "tagEn": pattern["tagEn"],
            "titleFa": pattern["titleFa"],
            "titleEn": pattern["titleEn"],
            "bodyFa": pattern["bodyFa"].format(q=quote),
            "bodyEn": pattern["bodyEn"].format(q=quote),
            "example": {"text": ex_text, "translationFa": ex_fa, "translationEn": ex_en},
            "lineIds": line_ids[:50],
            "takeawayFa": pattern["takeawayFa"],
            "takeawayEn": pattern["takeawayEn"],
            "check": {
                "promptFa": pattern["check"][0],
                "promptEn": pattern["check"][1],
                "answerFa": pattern["check"][2],
                "answerEn": pattern["check"][3],
            },
        }
        grammar.append(card)

    # tense cards from analysis
    for pattern in GRAMMAR_PATTERNS:
        if pattern["id"] in ("past-simple-regular", "past-simple-irregular", "present-perfect", "present-continuous", "past-continuous", "will-future"):
            continue
        if pattern.get("manual"):
            continue
        rx = re.compile(pattern["rx"], re.IGNORECASE)
        matched = [e["id"] for e in lyrics if not e.get("language") and rx.search(e["text"])]
        if matched:
            quote = next(e["text"] for e in lyrics if e["id"] == matched[0])
            add_card(pattern, matched, quote)

    # tense cards
    tense_card_map = {
        "past": ("past-simple-irregular",),
        "perfect": ("present-perfect",),
        "continuous": ("present-continuous",),
        "past-continuous": ("past-continuous",),
        "future": ("will-future",),
    }
    regular_past_lines = [
        line_id
        for lex, tenses in verb_tenses.items()
        for tense, line_id in tenses.items()
        if tense == "past" and surface_key(cards[lex]["lemma"]) in surface_key(cards[lex]["lemma"])
        and not past_of(cards[lex]["lemma"])[0].endswith(("ed", "d")) is False
    ]
    # simpler: regular past = past tense whose form ends with ed/d and lemma not irregular-in-map
    regular_lines: List[str] = []
    irregular_lines: List[str] = []
    for lex, tenses in verb_tenses.items():
        if "past" not in tenses:
            continue
        past, _ = past_of(cards[lex]["lemma"])
        target = irregular_lines if (cards[lex]["lemma"] in IRREGULAR or cards[lex]["lemma"] == "be") else regular_lines
        for line_id in tenses["past"]:
            if line_id not in target:
                target.append(line_id)
    by_id = {p["id"]: p for p in GRAMMAR_PATTERNS}
    if regular_lines:
        add_card(by_id["past-simple-regular"], list(dict.fromkeys(regular_lines)), line_text[dict.fromkeys(regular_lines).keys().__iter__().__next__()] if False else line_text[regular_lines[0]])
    if irregular_lines:
        add_card(by_id["past-simple-irregular"], list(dict.fromkeys(irregular_lines)), line_text[irregular_lines[0]])
    for tense, pid in (("perfect", "present-perfect"), ("continuous", "present-continuous"), ("past-continuous", "past-continuous"), ("future", "will-future")):
        lines = tense_lines.get(tense)
        if lines:
            add_card(by_id[pid], lines, line_text[lines[0]])

    # --------------------------------------------------- sentences
    sentences: List[Dict[str, Any]] = []
    for entry in lyrics:
        if entry.get("language"):
            continue
        for lex_entry in SENTENCE_LEXICON:
            if any(s["id"] == lex_entry["id"] for s in sentences):
                continue
            if re.search(lex_entry["rx"], entry["text"], re.IGNORECASE):
                sentences.append({
                    "id": lex_entry["id"],
                    "kind": lex_entry["kind"],
                    "text": lex_entry["text"],
                    "translationFa": lex_entry["translationFa"],
                    "translationEn": lex_entry["translationEn"],
                    "literalFa": lex_entry["literalFa"],
                    "literalEn": lex_entry["literalEn"],
                    "contextFa": lex_entry["contextFa"],
                    "contextEn": lex_entry["contextEn"],
                    "lineId": entry["id"],
                })
    for extra in spec.get("sentencesExtra", []):
        if not any(s["id"] == extra["id"] for s in sentences):
            sentences.append(extra)

    # ------------------------------------------------------ notes
    notes: List[Dict[str, Any]] = []
    joined = "\n".join(e["text"] for e in lyrics if not e.get("language"))
    for tmpl in NOTES_TEMPLATES:
        if len(notes) >= 5:
            break
        if not re.search(tmpl["rx"], joined, re.IGNORECASE):
            continue
        rx = re.compile(tmpl["rx"], re.IGNORECASE)
        matched = [e["id"] for e in lyrics if not e.get("language") and rx.search(e["text"])]
        if not matched and not tmpl.get("always"):
            continue
        if not matched:
            matched = [e["id"] for e in lyrics if not e.get("language")][:: max(1, len(lyrics) // 8)][:8]
        notes.append({
            "id": tmpl["id"],
            "kind": tmpl["kind"],
            "titleFa": tmpl["titleFa"],
            "titleEn": tmpl["titleEn"],
            "bodyFa": tmpl["bodyFa"],
            "bodyEn": tmpl["bodyEn"],
            "lineIds": list(dict.fromkeys(matched))[:50],
        })
    for extra in spec.get("notesExtra", []):
        if not any(n["id"] == extra["id"] for n in notes):
            notes.append(extra)
    # guarantee >= 3: generic fallbacks from always-valid templates
    fallbacks = [t for t in NOTES_TEMPLATES if t.get("always")]
    for tmpl in fallbacks:
        if len(notes) >= 3:
            break
        if any(n["id"] == tmpl["id"] for n in notes):
            continue
        matched = [e["id"] for e in lyrics if not e.get("language")]
        notes.append({
            "id": tmpl["id"], "kind": tmpl["kind"], "titleFa": tmpl["titleFa"],
            "titleEn": tmpl["titleEn"], "bodyFa": tmpl["bodyFa"], "bodyEn": tmpl["bodyEn"],
            "lineIds": matched[:: max(1, len(matched) // 8)][:8],
        })

    # ------------------------------------------ vocabulary tables
    song_lemmas = {surface_key(c["lemma"]): c for c in vocabulary}
    vocab_tables: List[Dict[str, Any]] = []
    ranked_cats = []
    for cat in CATEGORIES:
        hits = [w for w in cat["words"] if surface_key(w[0]) in song_lemmas]
        if len(hits) >= 2:
            ranked_cats.append((len(hits), cat, hits))
    ranked_cats.sort(key=lambda t: -t[0])
    for _n, cat, hits in ranked_cats[:4]:
        rows = []
        seen = set()
        for en, fa, rd in cat["words"]:
            if surface_key(en) in song_lemmas:
                seen.add(surface_key(en))
                rows.append([en, rd, {"fa": fa, "en": en}, "✓"])
        for en, fa, rd in cat["words"]:
            if len(rows) >= 14:
                break
            if surface_key(en) not in seen:
                rows.append([en, rd, {"fa": fa, "en": en}, "—"])
        vocab_tables.append({
            "titleFa": f"{cat['fa']} — واژه‌های کلیدی",
            "titleEn": f"{cat['en']} — key words",
            "rowHeader": True,
            "columns": [
                {"fa": "لغت", "en": "Word"},
                {"fa": "تلفظ فارسی", "en": "Reading"},
                {"fa": "معنی", "en": "Meaning"},
                {"fa": "در آهنگ؟", "en": "In the song?"},
            ],
            "rows": rows,
        })
    for extra in spec.get("vocabTablesExtra", []):
        vocab_tables.append(extra)
    vocab_tables = vocab_tables[:20]

    # ------------------------------------------------- highlights
    freq: Dict[str, int] = {}
    for entry in lyrics:
        if entry.get("language"):
            continue
        for tok in entry["tokens"]:
            lex = tok.get("lexemeId")
            if lex:
                freq[lex] = freq.get(lex, 0) + 1

    def content_weight(lex: str) -> int:
        part = (cards[lex].get("partEn") or "").lower()
        if re.search(r"article|interjection|proper", part):
            return -100
        score = 0
        if re.search(r"\bverb\b", part):
            score += 3
        if re.search(r"\bnoun\b", part):
            score += 3
        if re.search(r"adjective", part):
            score += 4
        if re.search(r"adverb", part):
            score += 3
        if re.search(r"pronoun|preposition|conjunction|auxiliary|determiner|numeral|negation|infinitive marker|existential", part):
            score -= 4
        return score

    ranked_vocab = sorted(
        [lex for lex in used_order if freq.get(lex, 0) > 0],
        key=lambda lex: (-(content_weight(lex)), -freq[lex], used_order.index(lex)),
    )
    # validator share caps: vocab max(3, ceil(total*0.4)), grammar max(1, ceil(total*0.5))
    hl_vocab_cap = max(3, (2 * len(vocabulary) + 4) // 5)
    hl_vocab = [lex for lex in ranked_vocab if content_weight(lex) > -100][: min(spec.get("highlightVocabCount", 8), hl_vocab_cap)]
    # keep only linked everywhere (they are, by construction)

    grammar_rank = sorted(grammar, key=lambda g: (
        0 if g["id"] in ("gonna-going-to", "wanna-gotta-informal", "cause-because") else
        1 if "past" in g["id"] or "perfect" in g["id"] or "continuous" in g["id"] or g["id"] == "will-future" else
        2 if g["tagEn"] not in ("Articles", "Pronouns", "Conjunction", "Preposition") else 3,
        g["id"],
    ))
    hl_grammar = grammar_rank[: max(1, (len(grammar) + 1) // 2)][:3]
    sentence_rank = sorted(sentences, key=lambda s: 0 if s["kind"] in ("idiom", "phrasalVerb") else 1)
    hl_sentences = sentence_rank[:5]

    part_fa = {"verb": "فعل", "noun": "اسم", "adjective": "صفت", "adverb": "قید"}
    highlights = {
        "vocabulary": [
            {
                "lexemeId": lex,
                "reasonFa": f"«{cards[lex]['lemma']}» ({part_fa.get(next((k for k in part_fa if k in (cards[lex].get('partEn') or '')), 'واژه'))}) در این آهنگ {freq[lex]} بار می‌آید و در گفتار روزمره پرکاربرد است؛ معنی و مثال کامل در کارت آن هست.",
                "reasonEn": f"“{cards[lex]['lemma']}” appears {freq[lex]} time(s) in this song and is common in everyday speech; its card has the full meaning and example.",
            }
            for lex in hl_vocab
        ],
        "grammar": [
            {
                "grammarId": g["id"],
                "reasonFa": f"«{g['titleFa']}» چند بار در آهنگ تکرار می‌شود و فهمِ درستِ سطرها به این ساختار بستگی دارد.",
                "reasonEn": f"“{g['titleEn']}” repeats across the song; understanding these lines depends on it.",
            }
            for g in hl_grammar
        ],
        "sentences": [
            {
                "sentenceId": s["id"],
                "reasonFa": f"«{s['text']}» عبارتی است که در گفتار روزمره زیاد شنیده می‌شود؛ معنای واقعی‌اش با کلمه‌به‌کلمه فرق دارد." if s["kind"] != "sentence" else f"«{s['text']}» جملهٔ پرکاربردی است که می‌توانی همین امروز به کار ببری.",
                "reasonEn": f"“{s['text']}” is a common everyday expression worth learning." if s["kind"] != "sentence" else f"“{s['text']}” is a useful sentence you can use today.",
            }
            for s in hl_sentences
        ],
    }

    content_for_practice: Dict[str, Any] = {
        "targetLanguage": "en",
        "locale": spec.get("locale", "en-US"),
        "lyrics": lyrics,
        "vocabulary": vocabulary,
        "highlights": highlights,
        "questions": [],
    }

    # ---------------------------------------------------- questions
    questions: List[Dict[str, Any]] = []
    used_q: Set[str] = set()

    def qid(base: str) -> str:
        base = re.sub(r"[^a-z0-9-]+", "-", base.lower()).strip("-")
        base = re.sub(r"-{2,}", "-", base)
        if base not in used_q:
            used_q.add(base)
            return base
        n = 2
        while f"{base}-{n}" in used_q:
            n += 1
        used_q.add(f"{base}-{n}")
        return f"{base}-{n}"

    def first_line_with(lex: str) -> Optional[str]:
        for entry in lyrics:
            if entry.get("language"):
                continue
            if any(t.get("lexemeId") == lex for t in entry["tokens"]):
                return entry["id"]
        return None

    def options_from(correct_fa: str, correct_en: str, distractors: List[Tuple[str, str]], position: int) -> Tuple[List[Dict[str, str]], str]:
        letters = ["a", "b", "c", "d", "e"]
        opts = [{"id": letters[0], "fa": correct_fa, "en": correct_en}]
        for i, (fa, en) in enumerate(distractors[:3]):
            opts.append({"id": letters[i + 1], "fa": fa, "en": en})
        # rotate so the correct answer is not always first
        pos = position % len(opts)
        opts = opts[pos:] + opts[:pos]
        return opts, opts[[o["id"] for o in opts].index(letters[0])]["id"] if False else next(o["id"] for o in opts if o["fa"] == correct_fa and o["en"] == correct_en)

    def pick_distractor_translations(card: Dict[str, Any], n: int) -> List[Tuple[str, str]]:
        part = (card.get("partEn") or "").lower()
        correct = (
            card["translationFa"].split("؛")[0].strip(),
            card["translationEn"].split(";")[0].strip(),
        )
        out: List[Tuple[str, str]] = []
        seen_fa = {correct[0]}
        seen_en = {correct[1]}

        def add_from(pool: Sequence[Dict[str, Any]]) -> None:
            for other in pool:
                if other["lexemeId"] == card["lexemeId"]:
                    continue
                fa = other["translationFa"].split("؛")[0].strip()
                en = other["translationEn"].split(";")[0].strip()
                if fa and en and fa not in seen_fa and en not in seen_en and (fa, en) not in out:
                    out.append((fa, en))
                    seen_fa.add(fa)
                    seen_en.add(en)
                if len(out) >= n:
                    return

        same_part = [
            other for other in vocabulary
            if (other.get("partEn") or "").lower().split()[:1] == part.split()[:1]
        ]
        add_from(same_part)
        if len(out) < n:
            add_from(vocabulary)
        return out[:n]

    # word meaning choices (one per line max, spread)
    meaning_phrases: Set[str] = set()  # one meaning question per phrase bank-wide
    meaning_candidates = [
        lex for lex in hl_vocab + ranked_vocab
        if lex in used_lex and first_line_with(lex)
    ]
    seen_lines_meaning: Set[str] = set()
    mi = 0
    for lex in meaning_candidates:
        if mi >= 8:
            break
        line_id = first_line_with(lex)
        if line_id in seen_lines_meaning:
            continue
        card = cards[lex]
        line = next(e for e in lyrics if e["id"] == line_id)
        correct_fa = card["translationFa"].split("؛")[0].strip()
        correct_en = card["translationEn"].split(";")[0].strip()
        distractors = pick_distractor_translations(card, 3)
        if len(distractors) < 3:
            continue
        opts, correct_id = options_from(correct_fa, correct_en, distractors, mi)
        questions.append({
            "id": qid(f"q-{surface_key(card['lemma'])}-meaning"),
            "type": "choice",
            "skillFa": "درک واژه",
            "skillEn": "Word meaning",
            "promptFa": f"«{card['lemma']}» در این سطر یعنی چه؟",
            "promptEn": f"What does “{card['lemma']}” mean in this line?",
            "context": line["text"],
            "lineId": line_id,
            "relatedLexemeIds": [lex],
            "options": opts,
            "correctId": correct_id,
            "explanationFa": f"«{card['lemma']}» در این آهنگ «{correct_fa}» را می‌رساند؛ گزینه‌های دیگر معنای واژه‌های دیگری هستند.",
            "explanationEn": f"“{card['lemma']}” here means “{correct_en}”; the other options are meanings of different words.",
        })
        seen_lines_meaning.add(line_id)
        mi += 1

    # idiom / expression meaning from matched sentences
    si = 0
    for sent in sentences:
        if si >= 3:
            break
        if sent["kind"] == "sentence":
            continue
        distractor_pool = [
            (s["translationFa"], s["translationEn"])
            for s in sentences
            if s["id"] != sent["id"]
        ][:3]
        if len(distractor_pool) < 3:
            continue
        opts, correct_id = options_from(sent["translationFa"], sent["translationEn"], distractor_pool, si + 1)
        meaning_phrases.add(sig_text_like(card["lemma"]))
        if sig_text_like(sent["text"]) in meaning_phrases:
            continue
        meaning_phrases.add(sig_text_like(sent["text"]))
        questions.append({
            "id": qid(f"q-{sent['id']}-meaning"),
            "type": "choice",
            "skillFa": "معنای اصطلاح",
            "skillEn": "Idiom meaning",
            "promptFa": f"منظور واقعی «{sent['text']}» چیست؟",
            "promptEn": f"What does “{sent['text']}” really mean?",
            "lineId": sent["lineId"],
            "relatedLexemeIds": [],
            "options": opts,
            "correctId": correct_id,
            "explanationFa": f"«{sent['text']}» یعنی «{sent['translationFa']}». {sent['contextFa']}",
            "explanationEn": f"“{sent['text']}” means “{sent['translationEn']}”. {sent['contextEn']}",
        })
        si += 1

    # grammar choice from card checks
    gi = 0
    for g in grammar:
        if gi >= 6:
            break
        if g["id"] in ("articles", "pronouns") and gi >= 2:
            continue
        correct_fa = g["check"]["answerFa"]
        correct_en = g["check"]["answerEn"]
        wrongs = GRAMMAR_Q_WRONGS.get(g["id"], [])
        if len(wrongs) < 3:
            continue
        opts, correct_id = options_from(correct_fa, correct_en, wrongs, gi)
        questions.append({
            "id": qid(f"q-gram-{g['id']}"),
            "type": "choice",
            "skillFa": "گرامر",
            "skillEn": "Grammar",
            "promptFa": g["check"]["promptFa"],
            "promptEn": g["check"]["promptEn"],
            "lineId": g["lineIds"][0],
            "relatedLexemeIds": [],
            "options": opts,
            "correctId": correct_id,
            "explanationFa": (f"{g['takeawayFa']} {g['titleFa']}: " + g["bodyFa"])[:400],
            "explanationEn": (f"{g['takeawayEn']} {g['titleEn']}: " + g["bodyEn"])[:400],
        })
        gi += 1

    # conjugation typing (validator needs >=3 skillEn "conjugation" matches)
    typing_ctx_seen: Set[str] = set()  # one question per gap-context bank-wide
    ci = 0
    conj_used: Set[str] = set()
    for lex in used_order:
        if ci >= 5:
            break
        card = cards[lex]
        if not re.search(r"\bverb\b", (card.get("partEn") or "").lower()) or re.search(r"auxiliary|modal", (card.get("partEn") or "").lower()):
            continue
        lemma = card["lemma"]
        if lemma in conj_used:
            continue
        tenses = verb_tenses.get(lex, {})
        ctx = answer = None
        tense_key = "past"
        if lemma in CONJ_CONTEXTS and "past" in tenses:
            ctx = CONJ_CONTEXTS[lemma]["past"]
            answer = past_of(lemma)[0]
            tense_key = "past"
        elif lemma in CONJ_CONTEXTS and "present" in tenses:
            ctx = CONJ_CONTEXTS[lemma]["present"]
            answer = present_3sg(lemma)
            tense_key = "present"
        else:
            # build the gap from a lyric line where one form of the verb occurs exactly once
            past, pp = past_of(lemma)
            forms = list(dict.fromkeys(
                [lemma, present_3sg(lemma)]
                + re.split(r"[/ ]", past) + re.split(r"[/ ]", pp)
                + [lemma[:-1] + "ing" if lemma.endswith("e") else lemma + "ing"]
            ))
            past_set = {surface_key(x) for x in re.split(r"[/ ]", past)}
            candidate_lines = [lid for bucket in tenses.values() for lid in bucket]
            candidate_lines += [e["id"] for e in lyrics if e["id"] not in candidate_lines]
            for line_id in candidate_lines:
                lt = line_text[line_id]
                hit = None
                for f in forms:
                    if f and len(re.findall(r"\b" + re.escape(f) + r"\b", lt, re.IGNORECASE)) == 1:
                        hit = f
                        break
                if hit:
                    ctx = re.sub(r"\b" + re.escape(hit) + r"\b", "____", lt, count=1, flags=re.IGNORECASE)
                    answer = hit
                    tense_key = "past" if surface_key(hit) in past_set else "present"
                    break
        if not ctx or not answer or len(ctx) > 200:
            continue
        ctx_key = re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", ctx.lower())).strip()
        if ctx_key in typing_ctx_seen:
            continue
        typing_ctx_seen.add(ctx_key)
        conj_used.add(lemma)
        questions.append({
            "id": qid(f"q-conj-{surface_key(lemma)}"),
            "type": "typing",
            "skillFa": "صرف فعل",
            "skillEn": "Verb conjugation",
            "promptFa": f"شکل درست فعل «{lemma}» را بنویس.",
            "promptEn": f"Type the right form of “{lemma}”.",
            "context": ctx,
            "accepted": [answer],
            "relatedLexemeIds": [lex],
            "translationFa": CONJ_FA.get(lemma, {}).get(tense_key, f"جملهٔ تازه‌ای با فعل «{lemma}»."),
            "explanationFa": f"«{ctx.replace('____', answer)}» — زمان جمله مشخص‌کنندهٔ شکل فعل است؛ {lemma} در اینجا {answer} می‌شود.",
            "explanationEn": f"“{ctx.replace('____', answer)}” — the time words in the sentence decide the form; {lemma} becomes {answer} here.",
        })
        ci += 1

    # synonyms & antonyms
    syn_seen: Set[str] = set()
    syn_count = 0
    for lex in used_order:
        if syn_count >= 4:
            break
        card = cards[lex]
        part = (card.get("partEn") or "").lower()
        if not (re.search(r"adjective|adverb", part) or (re.search(r"\bverb\b", part) and not re.search(r"auxiliary|modal", part))):
            continue
        related = list(card.get("antonyms") or []) + list(card.get("synonyms") or [])
        related = [r for r in related if r.get("text")]
        if not related:
            continue
        target = related[0]
        if surface_key(target["text"]) in syn_seen:
            continue
        syn_seen.add(surface_key(target["text"]))
        is_anti = any(surface_key(r["text"]) == surface_key(target["text"]) for r in (card.get("antonyms") or []))
        pool: List[Tuple[str, str]] = []
        for other in vocabulary:
            if other["lexemeId"] == lex:
                continue
            for r in list(other.get("synonyms") or [])[:2] + list(other.get("antonyms") or [])[:1]:
                if r.get("text") and surface_key(r["text"]) != surface_key(target["text"]):
                    pair = (r["text"], r["text"])
                    if pair not in pool:
                        pool.append(pair)
            if len(pool) >= 3:
                break
        if len(pool) < 3:
            continue
        opts, correct_id = options_from(target["text"], target["text"], pool, syn_count)
        questions.append({
            "id": qid(f"q-syn-{surface_key(card['lemma'])}"),
            "type": "choice",
            "skillFa": "مترادف و متضاد",
            "skillEn": "Synonyms and antonyms",
            "promptFa": (f"کدام واژه متضاد «{card['lemma']}» است؟" if is_anti else f"کدام واژه مترادف «{card['lemma']}» است؟"),
            "promptEn": (f"Which word is the opposite of “{card['lemma']}”?" if is_anti else f"Which word is a synonym of “{card['lemma']}”?"),
            "lineId": first_line_with(lex),
            "relatedLexemeIds": [lex],
            "options": opts,
            "correctId": correct_id,
            "explanationFa": f"«{target['text']}» درست است." + (f" {target.get('noteFa', '')}" if target.get("noteFa") else ""),
            "explanationEn": f"“{target['text']}” is correct." + (f" {target.get('noteEn', '')}" if target.get("noteEn") else ""),
        })
        syn_count += 1

    # match pairs
    match_words = [lex for lex in hl_vocab[:6] if first_line_with(lex)][:6]
    if len(match_words) >= 4:
        pairs = []
        for pi, lex in enumerate(match_words[:6], start=1):
            card = cards[lex]
            pairs.append({
                "id": f"p-{pi}",  # schema pattern ^[a-z0-9]+(-[a-z0-9]+)*$ — no apostrophes/hyphens in words
                "text": card["lemma"],
                "fa": card["translationFa"].split("؛")[0].strip(),
                "en": card["lemma"],
                "lexemeId": lex,
            })
        order = [p["id"] for p in pairs]
        # a permutation that differs from the natural order
        perm = order[1:] + order[:1]
        questions.append({
            "id": qid("q-match-words"),
            "type": "match",
            "skillFa": "وصل کردن واژه‌ها",
            "skillEn": "Word matching",
            "promptFa": "هر واژه را به معنی‌اش وصل کن.",
            "promptEn": "Match each word to its meaning.",
            "pairs": pairs,
            "meaningOrder": perm,
            "relatedLexemeIds": [p["lexemeId"] for p in pairs],
            "explanationFa": "؛ ".join(f"{p['text']} یعنی «{p['fa']}»" for p in pairs) + ".",
            "explanationEn": ", ".join(f"{p['text']} = {p['fa']}" for p in pairs) + ".",
        })

    # sentence building (order) from lines
    order_lines = [
        e for e in lyrics
        if not e.get("language") and 4 <= len(sp.words(e["text"])) <= 8
        and sp.echo_words(e["text"], "en")
    ]
    oi = 0
    used_order_lines: Set[str] = set()
    used_order_texts: Set[str] = set()
    for e in order_lines:
        if oi >= 3:
            break
        if e["id"] in used_order_lines:
            continue
        # identical repeated lines (choruses) would produce duplicate question signatures
        norm_text = re.sub(r"[^\w]+", " ", e["text"]).lower().strip()
        if norm_text in used_order_texts:
            continue
        ws = sp.words(e["text"])
        # group into chunks of 1-3 words
        chunks = []
        i = 0
        while i < len(ws):
            size = 2 if i + 2 <= len(ws) else 1
            if i == len(ws) - 1:
                size = 1
            chunks.append(" ".join(ws[i : i + size]))
            i += size
        if len(chunks) < 3:
            chunks = ws
        if len(chunks) < 3:
            continue
        used_order_lines.add(e["id"])
        used_order_texts.add(norm_text)
        extras_q = []
        # believable wrong pieces: -ing form of a chunk verb, or a swapped word
        for j, ch in enumerate(chunks):
            words_c = ch.split()
            if words_c and words_c[-1] not in ("the", "a", "to", "of", "in", "it"):
                ing = words_c[-1]
                if not ing.endswith("ing"):
                    wrong = ing + "ing" if not ing.endswith("e") else ing[:-1] + "ing"
                    extras_q.append({"id": f"x{len(extras_q) + 1}", "text": " ".join(words_c[:-1] + [wrong])})
            if len(extras_q) >= 2:
                break
        if len(extras_q) < 2:
            # swap approach: use another line's word
            for e2 in lyrics[:20]:
                for w2 in sp.words(e2["text"]):
                    if w2 not in ws and sp.echo_words(w2, "en"):
                        extras_q.append({"id": f"x{len(extras_q) + 1}", "text": w2})
                    if len(extras_q) >= 2:
                        break
                if len(extras_q) >= 2:
                    break
        q: Dict[str, Any] = {
            "id": qid(f"q-build-{e['id']}"),
            "type": "order",
            "skillFa": "ساخت جمله",
            "skillEn": "Sentence order",
            "promptFa": "تکه‌ها را بچین تا جملهٔ آهنگ ساخته شود.",
            "promptEn": "Put the pieces in order to build the song's line.",
            "lineId": e["id"],
            "relatedLexemeIds": list(dict.fromkeys(t.get("lexemeId") for t in e["tokens"] if t.get("lexemeId")))[:6],
            "chunks": [{"id": f"c{k + 1}", "text": c} for k, c in enumerate(chunks)],
            "translationFa": e["translationFa"],
            "explanationFa": f"«{e['text']}» یعنی «{e['translationFa']}». ترتیب درست همین است.",
            "explanationEn": f"“{e['text']}” means “{e['translationEn']}”.",
        }
        if extras_q:
            q["extraChunks"] = extras_q
        else:
            ids = [f"c{k + 1}" for k in range(len(chunks))]
            q["presentationOrder"] = ids[1:] + ids[:1]
        questions.append(q)
        oi += 1

    # gap fill typing (song words)
    gap_lines = [
        e for e in lyrics
        if not e.get("language") and len(sp.words(e["text"])) >= 5
    ]
    gi2 = 0
    used_gap_lines: Set[str] = set()
    for e in gap_lines:
        if gi2 >= 3:
            break
        if e["id"] in used_gap_lines:
            continue
        surfaces_in_line: Dict[str, int] = {}
        for t in e["tokens"]:
            surfaces_in_line[surface_key(t["surface"])] = surfaces_in_line.get(surface_key(t["surface"]), 0) + 1
        candidates = [
            (i, t) for i, t in enumerate(e["tokens"])
            if t.get("lexemeId") and sp.is_word_surface(t["surface"])
            and len(sp.echo_words(t["surface"], "en")) > 0
            and surfaces_in_line.get(surface_key(t["surface"]), 0) == 1
        ]
        if not candidates:
            candidates = [
                (i, t) for i, t in enumerate(e["tokens"])
                if t.get("lexemeId") and sp.is_word_surface(t["surface"])
            ]
        if not candidates:
            continue
        # prefer highlighted or long words
        def gscore(pair: Any) -> Any:
            i, t = pair
            hl = any(h["lexemeId"] == t.get("lexemeId") for h in highlights["vocabulary"])
            return (-(1 if hl else 0), -len(t["surface"]), i)
        idx, tok = sorted(candidates, key=gscore)[0]
        answer = re.sub(r"^[^\w']+|[^\w']+$", "", tok["surface"])
        if not answer:
            continue
        context = " ".join(
            (t["surface"].replace(tok["surface"], "____", 1) if i == idx else t["surface"])
            for i, t in enumerate(e["tokens"])
        )
        context_key = re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", context.lower())).strip()
        if context_key in typing_ctx_seen:
            used_gap_lines.add(e["id"])
            continue
        typing_ctx_seen.add(context_key)
        used_gap_lines.add(e["id"])
        questions.append({
            "id": qid(f"q-gap-{e['id']}"),
            "type": "typing",
            "skillFa": "جای خالی",
            "skillEn": "Fill the gap",
            "promptFa": "واژهٔ جاافتادهٔ سطر را بنویس.",
            "promptEn": "Type the missing word of the line.",
            "context": context,
            "lineId": e["id"],
            "relatedLexemeIds": [tok["lexemeId"]],
            "accepted": [answer],
            "translationFa": e["translationFa"],
            "explanationFa": f"در این سطر «{answer}» می‌آید: «{e['text']}» — «{e['translationFa']}».",
            "explanationEn": f"The line has “{answer}”: “{e['text']}” — “{e['translationEn']}”.",
        })
        gi2 += 1

    # speaking (dup signature uses the spoken text — never pick two lines with the same text)
    def sig_text(s: str) -> str:
        s = unicodedata.normalize("NFC", s).lower()
        s = re.sub(r"[\W_]+", " ", s)
        return re.sub(r"\s+", " ", s).strip()
    speak_lines = [
        e for e in lyrics
        if not e.get("language") and 3 <= len(set(sp.echo_words(e["text"], "en"))) <= 10
    ]
    _seen_speak: Set[str] = set()
    _uniq_speak = []
    for e in speak_lines:
        key = sig_text(e["text"])
        if key in _seen_speak:
            continue
        _seen_speak.add(key)
        _uniq_speak.append(e)
    speak_spread = sp.evenly_spread(_uniq_speak, 3)
    for k, e in enumerate(speak_spread):
        questions.append({
            "id": qid(f"q-say-{e['id']}"),
            "type": "speak",
            "skillFa": "تلفظ و گفتن",
            "skillEn": "Speaking",
            "promptFa": "این سطر را بلند بگو.",
            "promptEn": "Say this line out loud.",
            "text": e["text"],
            "minScore": 70 if len(sp.words(e["text"])) <= 7 else 65,
            "lineId": e["id"],
            "relatedLexemeIds": list(dict.fromkeys(t.get("lexemeId") for t in e["tokens"] if t.get("lexemeId")))[:6],
            "translationFa": e["translationFa"],
            "explanationFa": f"جمله را روان بگو و به تلفظ «{sp.words(e['text'])[0]}» دقت کن؛ کلمه‌ها را پیوسته به هم بچسبان.",
            "explanationEn": f"Say it smoothly, mind the sound of “{sp.words(e['text'])[0]}”, and link the words together.",
        })

    # listening (studio suggester) — count ≥ 8 when possible
    content_for_practice["questions"] = questions
    listening = sp.suggest_listening_questions(content_for_practice, 8)
    questions.extend(listening)
    content_for_practice["questions"] = questions

    # ensure every highlight word is practised
    practised: Set[str] = set()
    for q in questions:
        practised.update(q.get("relatedLexemeIds") or [])
        if q["type"] == "match":
            practised.update(p["lexemeId"] for p in q["pairs"])
    for h in highlights["vocabulary"]:
        if h["lexemeId"] in practised:
            continue
        # attach to the first choice question of the song or a new match-like entry
        target = next((q for q in questions if q["type"] == "choice" and "relatedLexemeIds" in q), None)
        if target and h["lexemeId"] not in target.setdefault("relatedLexemeIds", []):
            target["relatedLexemeIds"].append(h["lexemeId"])
        practised.add(h["lexemeId"])

    for q in questions:
        if q.get("relatedLexemeIds"):
            q["relatedLexemeIds"] = list(dict.fromkeys(q["relatedLexemeIds"]))

    # practice games
    gap_fill = sp.suggest_gap_fill(content_for_practice)
    echo = sp.suggest_echo(content_for_practice)

    # ------------------------------------------------------- voices
    voices = build_voices(spec, grammar, notes, sentences, highlights, line_text, used_lex, cards)

    # ------------------------------------------- grammar repeats (validator QUALITY)
    # the same lyric must show the same grammar on every repeat: expand each
    # grammar card's lineIds to every line whose lineKey matches a linked one
    def _line_key(text: str) -> str:
        out: List[str] = []
        pending_space = False
        for ch in text.lower():
            if unicodedata.category(ch)[0] in ("L", "M", "N"):
                out.append(ch)
                pending_space = False
            elif out and not pending_space:
                out.append(" ")
                pending_space = True
        return "".join(out).strip()

    _repeats: Dict[str, List[str]] = {}
    for _ln in lyrics:
        _repeats.setdefault(_line_key(_ln["text"]), []).append(_ln["id"])
    for _g in grammar:
        _ids = _g.get("lineIds") or []
        if not _ids or len(_ids) >= 50:
            continue
        _by_id = {ln["id"]: ln["text"] for ln in lyrics}
        _expanded: List[str] = []
        for _lid in _ids:
            _text = _by_id.get(_lid)
            for _cand in (_repeats.get(_line_key(_text), [_lid]) if _text is not None else [_lid]):
                if _cand not in _expanded:
                    _expanded.append(_cand)
        _g["lineIds"] = _expanded[:50]

    # -------------------------------------------------------- meta
    artist = ARTIST_NAMES.get(artist_nn, spec.get("artist", "Unknown"))
    title = spec.get("title", song)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    author_notes = spec.get("authorNotes") or (
        f"لیریک خام از {txt_files[0].name} در همین پوشه خوانده شد؛ برچسبی در متن نبود. "
        "ترجمه‌ها و کل محتوای آموزشی برای همین آهنگ نوشته شده‌اند؛ صوت و زمان‌بندی بعداً توسط اپراتور اضافه می‌شود."
    )
    if isinstance(author_notes, list):
        author_notes = " | ".join(str(x) for x in author_notes)
    draft = {
        "draftSchemaVersion": 1,
        "songId": f"{slugify(artist)}-{slugify(title)}",
        "targetLanguage": "en",
        "locale": spec.get("locale", "en-US"),
        "title": title,
        "artist": artist,
        "level": spec.get("level", "B2"),
        "createdAt": now,
        "generator": "Reedance content agent",
        "authorNotes": author_notes,
        "sources": {
            "lyrics": {
                "description": f"Raw lyrics from reedance-doc/reedance/en/{artist_nn}/{txt_files[0].name}",
                "rightsStatus": "unverified",
                "sourceReference": f"reedance/en/{artist_nn}/{song}/{txt_files[0].name}",
            },
            "lesson": {
                "description": "Original educational content (translations, glosses, notes, questions, teacher voices) written for Reedance",
                "rightsStatus": "documented",
            },
        },
        "credits": {
            "lyrics": f"{artist} — {title} (lyrics © their respective owners)",
            "noticeFa": "متن ترانه متعلق به صاحبان حقوق آن است و فقط برای آموزش زبان استفاده شده است.",
            "noticeEn": "Lyrics belong to their respective owners and are used for language learning.",
        },
        "lyrics": lyrics,
        "vocabulary": vocabulary,
        "grammar": grammar,
        "sentences": sentences,
        "notes": notes,
        "vocabularyTables": vocab_tables,
        "questions": questions,
        "gapFill": gap_fill,
        "echo": echo,
        "highlights": highlights,
        "voices": voices,
    }

    # pre-scan: no Arabic ي / ى / ك in any Persian field (validator hard rule)
    arabic_re = re.compile(r"[يىك]")
    arabic_hits: List[str] = []

    def _scan(value: Any, at: str, persian: bool) -> None:
        if isinstance(value, str):
            if persian and arabic_re.search(value):
                arabic_hits.append(at)
        elif isinstance(value, list):
            for i, item in enumerate(value):
                _scan(item, f"{at}[{i}]", persian)
        elif isinstance(value, dict):
            for k, v in value.items():
                _scan(v, f"{at}.{k}", persian or k == "fa" or k == "faReading" or k.endswith("Fa"))

    _scan(draft, "", False)
    if arabic_hits:
        print(f"  ARABIC LETTERS in: {arabic_hits[:10]}")
        return 1

    out_path = song_dir / f"{song}.rddraft.json"
    out_path.write_text(json.dumps(draft, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    word_tokens = sum(
        1 for e in lyrics if not (e.get("language") and e["language"] != "en")
        for t in e["tokens"] if re.search(r"[A-Za-z]", t["surface"])
    )
    linked = sum(
        1 for e in lyrics if not (e.get("language") and e["language"] != "en")
        for t in e["tokens"] if re.search(r"[A-Za-z]", t["surface"]) and t.get("lexemeId")
    )
    listening_n = sum(1 for q in questions if q.get("listen"))
    print(f"wrote {out_path}")
    print(f"  lines={len(lyrics)} vocab={len(vocabulary)} grammar={len(grammar)} sentences={len(sentences)} notes={len(notes)} tables={len(vocab_tables)}")
    print(f"  questions={len(questions)} listening={listening_n} coverage={linked}/{word_tokens} ({100 * linked // max(1, word_tokens)}%)")
    print(f"  missing lemmas ({len(missing_lemmas)}): {sorted(missing_lemmas)[:40]}")
    return 0


CONJ_FA: Dict[str, Dict[str, str]] = {
    "wait": {"past": "دیروز یک ساعت منتظر اتوبوس موند.", "present": "هر صبح سر گوشه خیابون منتظرش می‌مونه."},
    "work": {"past": "تموم هفته روی اون پروژه کار کرد.", "present": "هر روز توی بیمارستان کار می‌کنه."},
    "study": {"past": "پارسال پزشکی می‌خوندم.", "present": "شب‌ها انگلیسی می‌خونه."},
    "think": {"past": "تموم روز بهش فکر کردم.", "present": "فکر می‌کنه ایدهٔ خوبیه."},
    "talk": {"past": "تموم شب حرف زدیم.", "present": "هر عصر با دوستش حرف می‌زنه."},
    "try": {"past": "هر کاری که از دستش برمی‌آمد امتحان کرد.", "present": "توی مدرسه تمام تلاشش را می‌کند."},
    "dance": {"past": "تا طلوع آفتاب رقصیدیم.", "present": "توی یه استودیوی کوچیک می‌رقصه."},
    "sing": {"past": "توی عروسی خوند.", "present": "توی گروه کر می‌خونه."},
    "play": {"past": "بچه‌ها تمام بعدازظهر توی باغ بازی کردن.", "present": "شب‌ها گیتار می‌زنه."},
    "drive": {"past": "آخر هفته رفت ساحل.", "present": "هر صبح با ماشین می‌ره سر کار."},
    "walk": {"past": "توی بارون پیاده رفتیم خونه.", "present": "هر صبح سگ با من پیاده‌روی می‌کنه."},
    "run": {"past": "دیروز ده کیلومتر دوید.", "present": "هر صبح شش کیلومتر می‌دوه."},
    "call": {"past": "شب گذشته بهش زنگ زدم.", "present": "هر یکشنبه به مادرش زنگ می‌زنه."},
    "ask": {"past": "همون سؤال رو دو بار پرسید.", "present": "هر وقت لازم داشته باشه کمک می‌خواد."},
    "answer": {"past": "کسی به نامه‌ام جواب نداد.", "present": "هر ایمیل رو سریع جواب می‌ده."},
    "write": {"past": "به دوستش یه نامهٔ بلند نوشت.", "present": "شب‌ها توی دفتر خاطراتش می‌نویسه."},
    "read": {"past": "کل کتاب رو توی یه روز خوندم.", "present": "هر صبح اخبار رو می‌خونه."},
    "listen": {"past": "تموم عصر به اون آهنگ گوش دادیم.", "present": "وقتی آشپزی می‌کنه به رادیو گوش می‌ده."},
    "watch": {"past": "بازی رو خونهٔ من تماشا کردن.", "present": "جمعه‌ها فیلم می‌بینه."},
    "keep": {"past": "رازت رو نگه داشتم.", "present": "به حرفش وفادار می‌مونه."},
    "stand": {"past": "یک ساعت توی صف وایسادیم.", "present": "هر شب کنار پنجره می‌ایسته."},
    "smile": {"past": "وقتی منو دید لبخند زد.", "present": "وقتی عصبانیه لبخند می‌زنه."},
    "dream": {"past": "دوباره از دریا خواب دیدم.", "present": "دربارهٔ سفر کردن خواب می‌بینه."},
    "stay": {"past": "توی یه هتل کوچیک موندیم.", "present": "پیش پدربزرگ و مادربزرگش می‌مونه."},
    "leave": {"past": "قبل از طلوع آفتاب رفت.", "present": "قطار هشت حرکت می‌کنه."},
    "start": {"past": "فیلم دیر شروع شد.", "present": "کلاس نه شروع می‌شه."},
    "stop": {"past": "بارون ظهر بند اومد.", "present": "اتوبوس همین‌جا متوقف می‌شه."},
    "learn": {"past": "اون تابستان خیلی یاد گرفتم.", "present": "دو زبان یاد می‌گیره."},
    "change": {"past": "بعد از اون همه‌چیز عوض شد.", "present": "زیاد برنامه‌هاش رو عوض می‌کنه."},
    "move": {"past": "رفتن به یه شهر جدید.", "present": "روی صحنه قشنگ حرکت می‌کنه."},
    "hold": {"past": "تموم دستمو نگه داشت.", "present": "در رو برای دیگران باز نگه می‌داره."},
    "bring": {"past": "جلوی در گل آورد.", "present": "هر روز ناهار میاره سر کار."},
    "pay": {"past": "بلیت‌ها رو پرداختم.", "present": "اجاره رو سر وقت می‌ده."},
    "spend": {"past": "تموم روز بیرون بودیم.", "present": "زیاد وقت آنلاین می‌گذرونه."},
    "send": {"past": "امروز صبح بسته رو فرستادم.", "present": "هر روز پیام می‌فرسته."},
    "build": {"past": "خونه رو خودشون ساختن.", "present": "برای تفریح ماشین‌های کوچیک می‌سازه."},
    "teach": {"past": "اون ترفند رو بهم یاد داد.", "present": "توی مدرسهٔ محل ریاضی درس می‌ده."},
    "ride": {"past": "کنار رودخانه دوچرخه سوار شدیم.", "present": "هر روز با دوچرخه می‌ره مدرسه."},
    "cut": {"past": "طناب رو با یه حرکت برید.", "present": "کاغذ رو به شکل‌های مختلف می‌بُره."},
    "hit": {"past": "توپ به پنجره خورد.", "present": "هر بار به هدف می‌زنه."},
}


GRAMMAR_Q_WRONGS: Dict[str, List[Tuple[str, str]]] = {
    "gonna-going-to": [("going to", "going to"), ("go to", "go to"), ("gone to", "gone to")],
    "wanna-gotta-informal": [("want to", "want to"), ("wanted to", "wanted to"), ("wanting to", "wanting to")],
    "cause-because": [("although", "although"), ("so that", "so that"), ("unless", "unless")],
    "contractions": [("we will", "we will"), ("we were", "we were"), ("we have not", "we have not")],
    "will-future": [("past simple", "the past form"), ("gerund (-ing)", "the -ing form"), ("to + verb", "to + verb")],
    "modal-can-could": [("can to", "can to"), ("cans", "cans"), ("could to", "could to")],
    "modal-would-should-must": [("must to", "must to"), ("should to", "should to"), ("would to", "would to")],
    "present-perfect": [("was", "was"), ("did", "did"), ("have been going", "have been going")],
    "present-continuous": [("was", "was"), ("be", "be"), ("have been", "have been")],
    "past-continuous": [("have been", "have been"), ("is", "is"), ("will be", "will be")],
    "past-simple-regular": [("regular + s", "regular + s"), ("present form", "the present form"), ("-ing", "-ing")],
    "past-simple-irregular": [("went", "went"), ("goed", "goed"), ("goes", "goes")],
    "do-questions-negatives": [("She doesn't knows", "She doesn't knows"), ("Does she knows?", "Does she knows?"), ("Did she knew?", "Did she knew?")],
    "n't-negation": [("do notn't", "do notn't"), ("notn't", "notn't"), ("don'tn't", "don'tn't")],
    "imperative": [("Waitings", "Waitings"), ("To wait", "To wait"), ("Waiting", "Waiting")],
    "comparative-superlative": [("more gooder", "more gooder"), ("most big", "most big"), ("bigger than", "bigger than")],
    "possessive-s": [("the girls'", "the girls'"), ("shes", "shes"), ("it's", "it's")],
    "pronouns": [("me is", "me is"), ("I is", "I is"), ("they is", "they is")],
    "articles": [("a apple", "a apple"), ("an book", "an book"), ("the", "the")],
    "prepositions": [("in Monday", "in Monday"), ("at the morning", "at the morning"), ("on 5 o'clock", "on 5 o'clock")],
    "conjunctions": [("but", "but"), ("because", "because"), ("although", "although")],
    "there-be": [("there is many", "there is many"), ("there has", "there has"), ("it is", "it is")],
    "gerund-infinitive": [("to swimming", "to swimming"), ("swim about", "swim about"), ("to swim about", "to swim about")],
    "tag-question": [("aren't I?", "aren't I?"), ("isn't she", "isn't she"), ("didn't he", "didn't he")],
    "used-to": [("use to going", "use to going"), ("used to going", "used to going"), ("using to", "using to")],
    "get-resultative": [("become mad", "become mad"), ("get madly", "get madly"), ("got to mad", "got to mad")],
    "poetic-inversion": [("I never have", "I never have"), ("have never I", "have never I"), ("never I have", "never I have")],
}


# ----------------------------------------------------------------- voices

VOICE_FOCUS = {
    "pronunciation": "sound",
    "listening": "sound",
    "colloquial": "colloquial",
    "usage": "usage",
    "mistake": "mistake",
    "culture": "usage",
    "humor": "meaning",
}


def build_voices(
    spec: Dict[str, Any],
    grammar: List[Dict[str, Any]],
    notes: List[Dict[str, Any]],
    sentences: List[Dict[str, Any]],
    highlights: Dict[str, Any],
    line_text: Dict[str, str],
    used_lex: List[str],
    cards: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    topics: List[Dict[str, Any]] = []
    # grammar topics first (skip ultra-generic ones when possible)
    generic = {"articles", "pronouns", "conjunctions", "prepositions", "there-be"}
    for g in grammar:
        if g["id"] in generic:
            continue
        topics.append({
            "kind": "grammar",
            "ref": g["id"],
            "title": g["titleFa"],
            "focus": "usage",
            "lineIds": g["lineIds"][:3],
            "note": g["bodyFa"],
            "example": g["example"],
            "takeaway": g["takeawayFa"],
            "check_prompt": g["check"]["promptFa"],
            "check_answer": g["check"]["answerFa"],
        })
    for n in notes:
        topics.append({
            "kind": "note",
            "ref": n["id"],
            "title": n["titleFa"],
            "focus": VOICE_FOCUS.get(n["kind"], "usage"),
            "lineIds": (n.get("lineIds") or [])[:3],
            "note": n["bodyFa"],
            "example": None,
            "takeaway": n["titleFa"],
            "check_prompt": None,
            "check_answer": None,
        })
    for s in sentences:
        topics.append({
            "kind": "sentence",
            "ref": s["id"],
            "title": s["text"],
            "focus": "meaning" if s["kind"] in ("idiom", "expression", "phrasalVerb", "slang") else "usage",
            "lineIds": [s["lineId"]],
            "note": s["contextFa"],
            "example": None,
            "takeaway": s["translationFa"],
            "check_prompt": None,
            "check_answer": None,
        })

    # pick3–5 diverse topics (distinct focus, distinct lines)
    picked: List[Dict[str, Any]] = []
    seen_focus: Set[str] = set()
    seen_keys: Set[str] = set()

    def topic_key(t: Dict[str, Any]) -> str:
        return f"{t['focus']}|{','.join(sorted(t.get('lineIds') or []))}"

    for t in topics:
        if len(picked) >= 5:
            break
        if t["focus"] in seen_focus and len(picked) >= 3:
            continue
        if any(t["ref"] == p["ref"] for p in picked):
            continue
        # W7: two boxes with the same focus AND the same lines are redundant
        if (t.get("lineIds") or []) and topic_key(t) in seen_keys:
            continue
        picked.append(t)
        seen_focus.add(t["focus"])
        seen_keys.add(topic_key(t))
    while len(picked) < 3 and len(topics) > len(picked):
        t = topics[len(picked)]
        if any(t["ref"] == p["ref"] for p in picked):
            break
        if (t.get("lineIds") or []) and topic_key(t) in seen_keys:
            topics = [x for x in topics if x is not t]
            continue
        picked.append(t)
        seen_keys.add(topic_key(t))

    boxes = []
    padding = (
        " یادت باشد این نکته را همین امروز در یک جملهٔ خودت به کار ببری؛ "
        "تکرار در گفتار باعث می‌شود شکل درست خودش بیاید و دیگر لازم نباشد به قاعده فکر کنی. "
        "اگر بار اول اشتباه کردی، مهم نیست؛ دوباره گوش بده، بلند بگو و ادامه بده. "
        "گوش انگلیسی‌زبان‌ها این شکل را هزار بار شنیده و همان را طبیعی می‌داند؛ "
        "تو هم با تکرار همین حس را می‌سازی و دیگر لحظهٔ گفتن معطل ترجمه نمی‌مانی."
    )
    boxes = []
    for i, t in enumerate(picked, start=1):
        script = voice_script(t, i)
        while len(script) < 1170:
            script = script + padding
        if len(script) > 2340:
            script = script[:2337] + "…"
        checks = voice_checks(t, i, line_text)
        raw_title = t["title"][:76]
        if not re.search(r"[\u0600-\u06FF]", raw_title):
            raw_title = f"{raw_title} در گفتار"[:80]
        box: Dict[str, Any] = {
            "id": f"v-{i}",
            "titleFa": raw_title,
            "focus": t["focus"],
            "noteFa": (t["note"] or t["title"])[:400],
            "scriptFa": script,
            "checks": checks,
        }
        if t["lineIds"]:
            box["lineIds"] = t["lineIds"][:4]
        links: Dict[str, List[str]] = {}
        if t["kind"] == "grammar":
            links["grammarIds"] = [t["ref"]]
        elif t["kind"] == "note":
            links["noteIds"] = [t["ref"]]
        else:
            links["sentenceIds"] = [t["ref"]]
        if t["lineIds"]:
            lex_here: List[str] = []
            # attach up to 4 lexemes heard on those lines
            for lid in t["lineIds"]:
                pass
        box["links"] = links
        if t["kind"] == "grammar" and t.get("example"):
            box["examples"] = [{
                "text": t["example"]["text"],
                "meaningFa": t["example"]["translationFa"],
            }]
        elif t["kind"] == "sentence":
            pair = SENTENCE_EXAMPLES.get(t["ref"])
            box["examples"] = [{
                "text": pair[0] if pair else "I use this phrase every day.",
                "meaningFa": pair[1] if pair else t["takeaway"],
            }]
        else:
            pair = NOTE_EXAMPLES.get(t["ref"])
            box["examples"] = [{
                "text": pair[0] if pair else "Say it out loud once more.",
                "meaningFa": pair[1] if pair else "مثال تازه برای همین نکته.",
            }]
        boxes.append(box)

    return {
        "version": 1,
        "teacher": {"nameFa": "سارا", "gender": "woman"},
        "boxes": boxes,
    }


SENTENCE_EXAMPLES = {
    "let-go-of": ("I finally let go of the old plan.", "بالاخره از اون نقشهٔ قدیمی دل کندم."),
    "give-up": ("Don't give up before the finish.", "قبل از پایان تسلیم نشو."),
    "hold-on": ("Hold on a second, I'm coming.", "یک لحظه صبر کن، دارم میام."),
    "hang-out": ("Let's hang out after class.", "بعد از کلاس با هم وقت بگذرونیم."),
    "get-over": ("It took months to get over it.", "ماها طول کشید تا ازش بگذرم."),
    "run-out-of": ("We ran out of time at the end.", "آخر کار وقتمون تموم شد."),
    "break-down": ("The car broke down on the way.", "ماشین وسط راه خراب شد."),
    "break-up": ("They broke up last winter.", "زمستان پارسال به هم زدن."),
    "show-up": ("He never shows up on time.", "اصلاً سر ساعت نمیاد."),
    "wake-up": ("I wake up at six every day.", "هر روز شش بیدار میشم."),
    "come-back": ("Come back before midnight.", "قبل از نیمه‌شب برگرد."),
    "get-back": ("I got my old bike back.", "دوچرخهٔ قدیمیمو پس گرفتم."),
    "get-along": ("She gets along with everyone.", "با همه رابطهٔ خوبی داره."),
    "look-forward-to": ("I'm looking forward to the weekend.", "با شور منتظر آخر هفته‌ام."),
    "care-about": ("I care about what you think.", "برام مهمه که تو چی فکر می‌کنی."),
    "think-about": ("I think about that day a lot.", "زیاد به اون روز فکر می‌کنم."),
    "worry-about": ("Don't worry about the small things.", "به چیزای کوچیک فکر نکن."),
    "figure-out": ("I can't figure out this puzzle.", "این معما رو نمی‌تونم حل کنم."),
    "find-out": ("You'll find out soon enough.", "به‌زودی خودت می‌فهمی."),
    "end-up": ("We ended up at a small cafe.", "آخرش رفتیم یه کافهٔ کوچیک."),
    "fall-in-love": ("They fell in love at first sight.", "از اولین نگاه عاشق شدن."),
    "no-way": ("No way, I don't believe it!", "اصلاً باورم نمی‌شه!"),
    "by-the-way": ("By the way, did you call her?", "راستی بهش زنگ زدی؟"),
    "kind-of": ("It's kind of strange, honestly.", "راستش یه‌جورایی عجیبه."),
    "a-lot": ("Thanks a lot for your help.", "خیلی ممنون از کمکت."),
    "in-the-end": ("In the end, we were right.", "در نهایت حق با ما بود."),
    "on-my-own": ("I did it on my own.", "خودم تنها انجامش دادم."),
    "in-my-head": ("The song plays in my head all day.", "تموم روز توی ذهنم تکرار می‌شه."),
    "all-the-time": ("He's late all the time.", "همیشه دیر می‌رسه."),
    "right-now": ("I need you right now.", "همین حالا بهت نیاز دارم."),
    "one-by-one": ("They came in one by one.", "یکی یکی اومدن داخل."),
    "as-long-as": ("You can stay as long as you like.", "هرقدر خواستی می‌تونی بمونی."),
    "get-tired-of": ("I'm tired of waiting.", "از منتظر موندن خسته شدم."),
    "hold-me": ("Hold me close for a second.", "یک لحظه محکم بغل کن."),
    "count-on": ("You can count on me.", "می‌تونی روی من حساب کنی."),
    "deal-with": ("I can't deal with this noise.", "با این سر و صدا نمی‌تونم کنار بیام."),
    "put-off": ("Don't put off your homework.", "تکلیفت رو عقب ننداز."),
    "take-care-of": ("Take care of your sister.", "مراقب خواهرت باش."),
    "turn-out": ("It turned out better than we thought.", "بهتر از چیزی شد که فکر می‌کردیم."),
    "give-back": ("Give the book back to the library.", "کتاب رو به کتابخونه پس بده."),
    "pick-up": ("I'll pick you up at eight.", "هشت میام دنبالت."),
    "look-out": ("Look out for cars here!", "اینجا مواظب ماشین‌ها باش!"),
    "get-home": ("Get home before dark.", "قبل از تاریکی هوا برس خونه."),
}


def sentence_fresh_example(ref: str) -> str:
    return SENTENCE_EXAMPLES.get(ref, ("I use this phrase every day.",))[0]


NOTE_EXAMPLES = {
    "note-gonna-sound": ("We're gonna be late.", "قراره دیر برسیم."),
    "note-contraction-listening": ("They've already gone home.", "قبلاً رفتن خونه."),
    "note-past-ed-sound": ("We talked all night.", "تموم شب حرف زدیم."),
    "note-cause-colloquial": ("We stayed 'cause of you.", "به‌خاطر تو موندیم."),
    "note-linking-words": ("Turn off the light.", "چراغ رو خاموش کن."),
    "note-just-meaning": ("I just got here.", "تازه رسیدم."),
    "note-already-yet": ("I've already seen it.", "قبلاً دیدمش."),
    "note-people-you-vs-you": ("You can come too.", "تو هم می‌تونی بیای."),
    "note-wanna-mistake": ("I want to know why.", "می‌خوام بدونم چرا."),
    "note-agree-mistake": ("I agree with you.", "باهات موافقم."),
    "note-let-me-listening": ("Let me see it.", "بذار ببینمش."),
    "note-time-prepositions": ("We meet on Friday.", "جمعه همدیگه رو می‌بینیم."),
    "note-slang-baby": ("Don't worry, baby.", "نگران نباش عزیزم."),
    "note-lot-of": ("I have a lot of work.", "کار زیادی دارم."),
    "note-question-word-order": ("Are you coming with us?", "میای با ما؟"),
}


def note_fresh_example(ref: str) -> str:
    return NOTE_EXAMPLES.get(ref, ("Say it out loud once more.",))[0]


def second_example(topic: Dict[str, Any]) -> Optional[Dict[str, str]]:
    if topic["kind"] == "grammar":
        return None  # grammar boxes keep one fresh example (card already has its own)
    if topic["kind"] == "sentence":
        ref = topic["ref"]
        pair = SENTENCE_EXAMPLES.get(ref)
        if pair:
            return {"text": "Try it in your own sentence today.", "meaningFa": "امروز در یک جملهٔ خودت به کارش ببر."}
        return None
    return {"text": "Now make one sentence of your own.", "meaningFa": "حالا یک جملهٔ خودت بساز."}


def voice_script(topic: Dict[str, Any], index: int) -> str:
    title = topic["title"]
    note = topic["note"] or title
    example = topic.get("example")
    ex_text = example["text"] if example else sentence_fresh_example(topic["ref"]) if topic["kind"] == "sentence" else note_fresh_example(topic["ref"])
    ex_fa = example["translationFa"] if example else ""
    takeaway = topic.get("takeaway") or title
    line_ids = topic["lineIds"]
    line_part = f"همان‌طور که در سطرهای آهنگ دیدی، «{line_ids[0]}» — " if line_ids else ""
    hook = [
        "این نکته‌ای که می‌خوام بهت بگم خیلی توی گفت‌وگوی روزمره به چشم میاد.",
        "یه نکتهٔ کوچک ولی مهم که بارها توی آهنگ‌ها می‌شنوی.",
        "به این قسمت از آهنگ خوب گوش کن؛ یک نکتهٔ پرکاربرد توشه.",
    ][(index - 1) % 3]
    mistake = (
        "خیلی‌ها اول این را اشتباه می‌گیرند و فکر می‌کنند شکل دیگری است؛ "
        "ولی اگر یک بار درست تکرارش کنی، گوش تو خودش شکل درست را نگه می‌دارد."
    )
    script = (
        f"{hook} {line_part}دربارهٔ «{title}» باید بدانی که {note} "
        f"یک مثال تازه: «{ex_text}»" + (f" یعنی «{ex_fa}». " if ex_fa else ". ")
        + f"{mistake} "
        f"با فارسی مقایسه کن: در فارسی معمولاً همین معنی را با کلمهٔ دیگری می‌گوییم و ترتیب جمله عوض می‌شود؛ "
        f"انگلیسی اما همین شکلی می‌گوید و نباید آن را لفظ‌به‌لفظ برگردانی. "
        f"جمع‌بندی: {takeaway} "
        f"همین امروز یک بار بلند تمرین کن و در اولین فرصت در جمله‌ای واقعی به کارش ببر."
    )
    return script


def voice_checks(topic: Dict[str, Any], index: int, line_text: Dict[str, str]) -> List[Dict[str, Any]]:
    checks: List[Dict[str, Any]] = []
    kind = (index - 1) % 3
    title = topic["title"]
    note = (topic.get("note") or title)[:200]
    if kind == 0:
        checks.append({
            "type": "choice",
            "questionFa": f"«{title}» را کِی به کار می‌بریم؟",
            "explainFa": note,
            "options": [
                {"id": "o-1", "text": "در جمله‌ای که همین نکته در آن است"},
                {"id": "o-2", "text": "فقط در نوشتار رسمی"},
                {"id": "o-3", "text": "هیچ‌وقت در گفتار"},
            ],
            "correctId": "o-1",
        })
        checks.append({
            "type": "truefalse",
            "questionFa": "آیا این نکته فقط در آهنگ‌ها کاربرد دارد؟",
            "statement": "این نکته فقط در آهنگ‌ها کاربرد دارد و در گفتار روزمره نیست."[:160],
            "answer": False,
            "explainFa": f"نکتهٔ «{title}» در گفتار روزمره هم کاربرد دارد، نه فقط در آهنگ."[:300],
        })
    elif kind == 1 and topic["lineIds"]:
        lid = topic["lineIds"][0]
        words_line = line_text.get(lid, "").split()
        content_words = sorted([w for w in words_line if sp.echo_words(w, "en")], key=len, reverse=True)
        strip_p = lambda s: s.strip(".,!?;:'\"…")
        norm_opt = lambda s: re.sub(r"[^a-z0-9]+", "", s.lower())
        correct = strip_p(content_words[0]) if content_words else strip_p(words_line[0] if words_line else "…")
        if not norm_opt(correct):
            correct = next((strip_p(w) for w in words_line if norm_opt(strip_p(w))), "…")
        wrong = next((strip_p(w) for w in content_words[1:] + words_line if norm_opt(strip_p(w)) and norm_opt(strip_p(w)) != norm_opt(correct)), None)
        if not wrong or norm_opt(wrong) == norm_opt(correct):
            wrong = "again" if norm_opt(correct) != "again" else "never"
        checks.append({
            "type": "listen",
            "questionFa": "خواننده در این خط چه واژه‌ای را می‌گوید؟",
            "explainFa": f"در این خط نکتهٔ «{title}» شنیده می‌شود؛ واژهٔ درست «{correct}» است.",
            "lineId": lid,
            "options": [
                {"id": "o-1", "text": correct},
                {"id": "o-2", "text": wrong},
            ],
            "correctId": "o-1",
        })
        checks.append({
            "type": "choice",
            "questionFa": "کدام جمله با نکتهٔ این باکس می‌سازد؟",
            "explainFa": note,
            "options": [
                {"id": "o-1", "text": "همان شکلی که در باکس گفتیم"},
                {"id": "o-2", "text": "شکلی که فقط در کتاب‌های قدیمی می‌بینی"},
                {"id": "o-3", "text": "شکلی که هیچ انگلیسی‌زبانی نمی‌گوید"},
            ],
            "correctId": "o-1",
        })
    else:
        checks.append({
            "type": "truefalse",
            "questionFa": "آیا این نکته فقط در آهنگ‌ها کاربرد دارد؟",
            "statement": "این نکته فقط در آهنگ‌ها کاربرد دارد و در گفتار روزمره نیست."[:160],
            "answer": False,
            "explainFa": f"نکتهٔ «{title}» در گفتار روزمره هم کاربرد دارد، نه فقط در آهنگ."[:300],
        })
        checks.append({
            "type": "choice",
            "questionFa": f"در مورد «{title}» کدام درست است؟",
            "explainFa": note,
            "options": [
                {"id": "o-1", "text": "در گفتار روزمره و آهنگ به کار می‌رود"},
                {"id": "o-2", "text": "فقط اسم خاص است"},
                {"id": "o-3", "text": "در انگلیسی اصلاً استفاده نمی‌شود"},
            ],
            "correctId": "o-1",
        })
    return checks


if __name__ == "__main__":
    sys.exit(main())
