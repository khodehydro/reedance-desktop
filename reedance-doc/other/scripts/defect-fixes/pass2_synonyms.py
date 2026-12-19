#!/usr/bin/env python3
"""Pass 2 — fill missing synonyms/antonyms for eligible words (adj/adv/lex verb)
from dict_synonyms.json until related-coverage >= 70% per file. Also sets
member.lexemeId when the member text has its own card in the same file."""
import json, glob, re, sys, os, unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pass1_link_tokens import IRREG  # noqa: E402

DICT = json.load(open('.content-review/fix02/dict_synonyms.json', encoding='utf8'))
THRESHOLD = 0.70


def norm(s: str) -> str:
    s = unicodedata.normalize('NFC', (s or '').lower())
    s = re.sub(r"[^\w\s']+", ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def eligible(word) -> bool:
    part = (word.get('partEn') or '').lower()
    if re.search(r'\b(adjective|adverb)\b', part):
        return True
    if re.search(r'\bverb\b', part) and not re.search(r'auxiliary|modal', part):
        return True
    return False


def candidates(lemma: str):
    """lemma itself plus inflected/irregular bases that may be dict keys."""
    n = norm(lemma)
    seen = set()
    for c in (n, lemma):
        if c and c not in seen:
            seen.add(c)
            yield c
    if n in IRREG:
        yield IRREG[n]
    for pat in (r'es$', r's$', r'ed$', r'ing$'):
        c = re.sub(pat, '', n)
        if len(c) > 2 and c not in seen:
            seen.add(c)
            yield c
            if len(c) > 3 and c[-1] == c[-2] and c[-1] not in 'aeioulszfg':
                yield c[:-1]
            if c.endswith('i'):
                yield c[:-1] + 'y'
    if n.endswith('in') and len(n) > 3:
        yield n[:-2]
        yield n[:-2] + 'e'


def lookup(lemma: str, nkey: str):
    for c in candidates(lemma):
        if c in DICT and DICT[c]:
            return DICT[c]
    for c in candidates(nkey):
        if c in DICT and DICT[c]:
            return DICT[c]
    return None


added = files_touched = 0
report = {}
for p in sorted(glob.glob('reedance-doc/reedance/en/02/*/*.rddraft.json') +
                glob.glob('reedance-doc/reedance/en/01/*/*.rddraft.json') +
                glob.glob('reedance-doc/reeview/*/*.reeview.json')):
    d = json.load(open(p, encoding='utf8'))
    vocab = d.get('vocabulary') or []
    by_lemma = {norm(w['lemma']): w['lexemeId'] for w in vocab}
    changed = False

    # (a) fix member.lexemeId where the member has its own card
    for w in vocab:
        for kind in ('synonyms', 'antonyms'):
            for item in w.get(kind) or []:
                own = by_lemma.get(norm(item.get('text', '')))
                if own and own != w['lexemeId'] and not item.get('lexemeId'):
                    item['lexemeId'] = own
                    changed = True

    # (b) fill uncovered eligible words from the dictionary
    elig = [w for w in vocab if eligible(w)]
    if elig:
        cov = sum(1 for w in elig if (w.get('synonyms') or w.get('antonyms') or []))
        missing = [w for w in elig if not (w.get('synonyms') or w.get('antonyms') or [])]
        for w in missing:
            if cov / len(elig) >= THRESHOLD:
                break
            entries = lookup(w['lemma'], norm(w.get('normalizedKey', '')))
            if not entries:
                continue
            for e in entries:
                item = {'text': e['text'], 'translationFa': e['fa'], 'translationEn': e['en']}
                own = by_lemma.get(norm(e['text']))
                if own and own != w['lexemeId']:
                    item['lexemeId'] = own
                if e.get('antonym'):
                    w.setdefault('antonyms', []).append(item)
                else:
                    w.setdefault('synonyms', []).append(item)
                added += 1
            changed = True
            cov += 1
        final = cov / len(elig)
        if final < THRESHOLD:
            unm = [w['lemma'] for w in elig if not (w.get('synonyms') or w.get('antonyms') or [])]
            report[p.split('/')[-2] if '/02/' in p or '/01/' in p else p.split('/')[-2]] = (round(final * 100), unm[:16])

    if changed:
        with open(p, 'w', encoding='utf8') as f:
            json.dump(d, f, ensure_ascii=False, indent=2)
            f.write('\n')
        files_touched += 1

print(f'added {added} synonym members in {files_touched} files')
if report:
    print('still below 70%:')
    for k, (pct, words) in report.items():
        print(f'  {k}: {pct}% need: {words}')
if '--check-only' in sys.argv:
    pass
