"""Python port of src/shared/practice.ts (Reedance Studio).

The studio's offline validator runs the original TypeScript; this port only
has to produce semantically-valid content — every rule is re-checked by
`validate-draft --strict`, which is the acceptance authority. Ported:
practiceKey/words/hash, echoWords + teaching lines, evenlySpread,
suggestListeningQuestions, suggestGapLevel/suggestGapFill, suggestEcho.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Dict, List, Optional, Sequence, Set

GAP_LEVELS = ["easy", "medium", "hard"]
GAP_RATIO = {"easy": 0.15, "medium": 0.3, "hard": 0.5}
GAP_MIN_DISTRACTORS = 3
LISTEN_MAX_LINES = 4
ECHO_MIN_WORDS = 3
SUGGESTED_LISTENING = 5

Word = Dict[str, Any]
Line = Dict[str, Any]
Content = Dict[str, Any]


def is_word_surface(surface: str) -> bool:
    return bool(re.search(r"[^\W_]", surface, re.UNICODE))


def practice_key(text: str, locale: str = "") -> str:
    lower = unicodedata.normalize("NFC", text).lower()
    lower = lower.replace("\u2019", "'").replace("\u2018", "'").strip()
    return re.sub(r"^[^\w]+|[^\w]+$", "", lower, flags=re.UNICODE)


def words(text: str) -> List[str]:
    return [w for w in re.split(r"[\s\u00a0\u200f\u200e]+", text.strip()) if w]


def fnv_hash(text: str) -> int:
    value = 2166136261
    for ch in text:
        value ^= ord(ch)
        value = (value * 16777619) & 0xFFFFFFFF
    return value


def is_word_surface_any(surface: str) -> bool:
    return is_word_surface(surface)


def foreign_line_ids(content: Content) -> Set[str]:
    target = content["targetLanguage"]
    return {
        line["id"]
        for line in content["lyrics"]
        if line.get("language") and line["language"] != target
    }


def consecutive_lines(lyrics: Sequence[Line], line_ids: Sequence[str]) -> Optional[List[int]]:
    if not line_ids:
        return None
    first = next((i for i, line in enumerate(lyrics) if line["id"] == line_ids[0]), -1)
    if first < 0:
        return None
    indices = [first + offset for offset in range(len(line_ids))]
    if all(indices[offset] < len(lyrics) and lyrics[indices[offset]]["id"] == line_ids[offset] for offset in range(len(line_ids))):
        return indices
    return None


VOCABLES = {
    "oh", "ohh", "ooh", "oooh", "oo", "ooo", "ah", "aah", "ahh", "aw", "aww", "uh", "uhh",
    "um", "umm", "ehh", "mm", "mmm", "hm", "hmm", "mhm", "mmhmm", "uhuh", "huh", "doo",
    "dum", "bam", "shalala", "yeah", "yeh", "yea", "hey", "heyy", "ayy", "ayo", "whoa",
    "woah", "woo", "whoo", "hah", "hoo", "yay", "oop",
}
SOMETIMES_VOCABLES = {
    "o", "la", "na", "da", "di", "dee", "de", "ba", "ra", "sha", "ha", "ho", "ay", "ey",
    "eh", "er", "yo", "wo", "ow", "yah", "haha", "lala", "nana", "dada",
}
REPEATED_SYLLABLE = re.compile(
    r"^(na|la|da|di|du|do|ba|ha|he|ho|oh|ah|uh|oo|mm|yeah|hey|whoa|woah|sha)\1{2,}$"
)


def echo_words(text: str, target_language: str) -> List[str]:
    english = target_language == "en"
    plist = [practice_key(w) for w in words(text)]
    out: List[str] = []
    for index, word in enumerate(plist):
        if not word or not is_word_surface(word):
            continue
        squeezed = re.sub(r"(.)\1+", r"\1", word)
        if word in VOCABLES or squeezed in VOCABLES or REPEATED_SYLLABLE.match(word):
            continue
        if word in SOMETIMES_VOCABLES or squeezed in SOMETIMES_VOCABLES:
            repeated = (index > 0 and plist[index - 1] == word) or (
                index + 1 < len(plist) and plist[index + 1] == word
            )
            if english or repeated:
                continue
        out.append(word)
    return out


def teaching_lines(content: Content) -> List[Line]:
    foreign = foreign_line_ids(content)
    return [
        line
        for line in content["lyrics"]
        if line["id"] not in foreign
        and len(set(echo_words(line["text"], content["targetLanguage"]))) >= 2
    ]


def teachable_token(surface: str, target_language: str) -> bool:
    return is_word_surface(surface) and len(echo_words(surface, target_language)) > 0


def word_pool(content: Content) -> List[str]:
    foreign = foreign_line_ids(content)
    pool: List[str] = []
    for line in content["lyrics"]:
        if line["id"] not in foreign:
            pool.extend(tok["surface"] for tok in line["tokens"])
    pool.extend(card["lemma"] for card in content["vocabulary"])
    return [w for w in pool if teachable_token(w, content["targetLanguage"])]


def persian_pool(content: Content) -> List[str]:
    foreign = foreign_line_ids(content)
    out: List[str] = []
    for line in content["lyrics"]:
        if line["id"] not in foreign:
            out.extend(w for w in words(line.get("translationFa", "")) if is_word_surface(w))
    return out


def line_lexemes(content: Content, lines: Sequence[Line]) -> List[str]:
    known = {card["lexemeId"] for card in content["vocabulary"]}
    seen: List[str] = []
    for line in lines:
        for tok in line["tokens"]:
            lex = tok.get("lexemeId")
            if lex and lex in known and lex not in seen:
                seen.append(lex)
    return seen[:20]


def evenly_spread(items: Sequence[Any], count: int) -> List[Any]:
    if count <= 0:
        return []
    if len(items) <= count:
        return list(items)
    return [items[int(((index + 0.5) * len(items)) / count)] for index in range(count)]


def sentence_parts(sentence: Sequence[str]) -> List[str]:
    size = max(1, (len(sentence) + 9) // 10)
    return [
        " ".join(sentence[index : index + size])
        for index in range(0, len(sentence), size)
    ]


def _strip_edges(text: str) -> str:
    return re.sub(r"^[^\w']+|[^\w']+$", "", text, flags=re.UNICODE)


def pick_wrong(
    pool: Sequence[str],
    exclude: Sequence[str],
    seed: str,
    count: int,
    locale: str,
    near: Optional[str] = None,
) -> List[str]:
    excluded = {practice_key(t, locale) for t in exclude}
    seen: Set[str] = set()
    candidates: List[str] = []
    for text in pool:
        cleaned = _strip_edges(text)
        key = practice_key(cleaned, locale)
        if not key or key in excluded or key in seen:
            continue
        seen.add(key)
        candidates.append(cleaned)
    target_len = len(near) if near else 0
    ranked = sorted(
        candidates,
        key=lambda t: (
            abs(len(t) - target_len) if near else 0,
            fnv_hash(f"{seed}|{t}"),
        ),
    )
    return ranked[:count]


def _unique_id(base: str, used: Set[str]) -> str:
    if base not in used:
        used.add(base)
        return base
    index = 2
    while f"{base}-{index}" in used:
        index += 1
    used.add(f"{base}-{index}")
    return f"{base}-{index}"


def suggest_listening_questions(content: Content, count: int = SUGGESTED_LISTENING) -> List[Word]:
    used = {q["id"] for q in content.get("questions", [])}
    taken: Set[str] = set()
    for q in content.get("questions", []):
        taken.update((q.get("listen") or {}).get("lineIds") or [])
    lines = [
        line
        for line in teaching_lines(content)
        if line["id"] not in taken and 2 <= len(words(line["text"])) <= 12
    ]
    pool = word_pool(content)
    fa_pool = persian_pool(content)
    highlighted = {
        e.get("lexemeId")
        for e in (content.get("highlights") or {}).get("vocabulary") or []
        if e.get("lexemeId")
    }
    out: List[Word] = []
    for ordinal, line in enumerate(evenly_spread(lines, count)):
        sentence = words(line["text"])
        meaning = words(line.get("translationFa", ""))
        base: Word = {
            "skillFa": "شنیداری",
            "skillEn": "Listening",
            "lineId": line["id"],
            "listen": {"lineIds": [line["id"]]},
            "relatedLexemeIds": line_lexemes(content, [line]),
        }
        kind = ordinal % 3
        if kind == 1 and len(meaning) >= 2:
            question: Word = {
                "id": _unique_id(f"listen-fa-{line['id']}", used),
                "type": "order",
                **base,
                "chunksLanguage": "fa",
                "promptFa": "به آهنگ گوش کن و معنی فارسی جمله رو با قطعه‌های درست بساز.",
                "promptEn": "Listen to the song and build the Persian meaning with the right pieces.",
                "explanationFa": f"«{line['text'].strip()}» یعنی «{line['translationFa'].strip()}»",
                "explanationEn": f"\"{line['text'].strip()}\" means \"{line['translationEn'].strip()}\"",
                "chunks": [{"id": f"part-{i + 1}", "text": t} for i, t in enumerate(sentence_parts(meaning))],
            }
            extras = pick_wrong(fa_pool, meaning, line["id"], 2, "fa")
            if extras:
                question["extraChunks"] = [
                    {"id": f"extra-{i + 1}", "text": t} for i, t in enumerate(extras)
                ]
            out.append(question)
            continue
        if kind == 2:
            candidates = [
                (index, tok)
                for index, tok in enumerate(line["tokens"])
                if teachable_token(tok["surface"], content["targetLanguage"])
            ]
            candidates.sort(
                key=lambda pair: (
                    -int(pair[1].get("lexemeId") in highlighted),
                    -int(bool(pair[1].get("lexemeId"))),
                    -len(pair[1]["surface"]),
                    pair[0],
                )
            )
            if candidates:
                pick_index, pick = candidates[0]
                answer = _strip_edges(pick["surface"])
                if answer:
                    context = " ".join(
                        tok["surface"].replace(answer, "____", 1) if i == pick_index else tok["surface"]
                        for i, tok in enumerate(line["tokens"])
                    )
                    out.append(
                        {
                            "id": _unique_id(f"dictation-{line['id']}", used),
                            "type": "typing",
                            **base,
                            "promptFa": "گوش کن و واژهٔ جاافتاده رو بنویس.",
                            "promptEn": "Listen and write the missing word.",
                            "explanationFa": f"{line['text'].strip()} — {line['translationFa'].strip()}",
                            "explanationEn": f"{line['text'].strip()} — {line['translationEn'].strip()}",
                            "context": context,
                            "translationFa": line["translationFa"].strip(),
                            "accepted": [answer],
                        }
                    )
                    continue
        question = {
            "id": _unique_id(f"listen-{line['id']}", used),
            "type": "order",
            **base,
            "promptFa": "به آهنگ گوش کن و جمله رو با قطعه‌های درست بساز.",
            "promptEn": "Listen to the song and build the sentence with the right pieces.",
            "explanationFa": line["translationFa"].strip(),
            "explanationEn": line["translationEn"].strip(),
            "translationFa": line["translationFa"].strip(),
            "chunks": [{"id": f"part-{i + 1}", "text": t} for i, t in enumerate(sentence_parts(sentence))],
        }
        extras = pick_wrong(pool, sentence, line["id"], 2, content.get("locale", ""))
        if extras:
            question["extraChunks"] = [
                {"id": f"extra-{i + 1}", "text": t} for i, t in enumerate(extras)
            ]
        out.append(question)
    return out


def suggest_gap_level(content: Content, level: str) -> List[Dict[str, Any]]:
    highlighted = {
        e.get("lexemeId")
        for e in (content.get("highlights") or {}).get("vocabulary") or []
        if e.get("lexemeId")
    }
    pool = word_pool(content)
    rows: List[Dict[str, Any]] = []
    for line in teaching_lines(content):
        word_tokens = [
            (index, tok)
            for index, tok in enumerate(line["tokens"])
            if teachable_token(tok["surface"], content["targetLanguage"])
        ]
        if not word_tokens:
            continue
        count = min(len(word_tokens), max(1, round(len(word_tokens) * GAP_RATIO[level])))

        def score(pair: Any) -> Any:
            index, tok = pair
            return (
                (100 if tok.get("lexemeId") in highlighted else 0)
                + (50 if tok.get("lexemeId") else 0)
                + min(12, sum(1 for ch in tok["surface"] if ch.isalnum()))
            )

        chosen = sorted(
            [index for index, _ in sorted(word_tokens, key=lambda p: (-score(p), p[0]))[:count]]
        )
        row: Dict[str, Any] = {"lineId": line["id"], "tokens": chosen}
        if level != "hard":
            line_words = [tok["surface"] for tok in line["tokens"]]
            near = line["tokens"][chosen[0]]["surface"]
            distractors = pick_wrong(
                pool, line_words, f"{line['id']}|{level}", GAP_MIN_DISTRACTORS, content.get("locale", ""), near
            )
            if distractors:
                row["distractors"] = distractors
        rows.append(row)
    return rows


def suggest_gap_fill(content: Content) -> Dict[str, Any]:
    levels: Dict[str, List[Dict[str, Any]]] = {}
    for level in GAP_LEVELS:
        rows = suggest_gap_level(content, level)
        if rows:
            levels[level] = rows
    return {"version": 1, "levels": levels}


def suggest_echo(content: Content) -> Dict[str, Any]:
    seen: Set[str] = set()
    line_ids: List[str] = []
    for line in teaching_lines(content):
        elist = echo_words(line["text"], content["targetLanguage"])
        if len(set(elist)) < ECHO_MIN_WORDS:
            continue
        key = " ".join(elist)
        if key in seen:
            continue
        seen.add(key)
        line_ids.append(line["id"])
    return {"version": 1, "lineIds": line_ids}
