#!/usr/bin/env python3
"""Pass 3 — replace examples copied from lyrics with fresh sentences from
dict_examples.json. Replaces only when the current example fails the
validator's copied-from-lyric check. Prints any word whose new example
collides with a lyric line (must be authored differently)."""
import json, glob, re, sys, unicodedata

DICT = json.load(open('.content-review/fix02/dict_examples.json', encoding='utf8'))


def norm(s: str) -> str:
    s = unicodedata.normalize('NFC', (s or '').lower())
    s = re.sub(r"[^\w\s']+", ' ', s)
    s = re.sub(r"\s+", ' ', s).strip()
    return s


replaced = files_touched = 0
collisions = []
unfound = {}
for p in sorted(glob.glob('reedance-doc/reedance/en/02/*/*.rddraft.json') +
                glob.glob('reedance-doc/reedance/en/01/*/*.rddraft.json') +
                glob.glob('reedance-doc/reeview/*/*.reeview.json')):
    d = json.load(open(p, encoding='utf8'))
    lyric_text = [norm(l.get('text', '')) for l in d.get('lyrics') or []]
    changed = False
    for w in d.get('vocabulary') or []:
        ex = w.get('example') or {}
        cur = norm(ex.get('text', ''))
        bad = cur and any(cur == ln or (len(cur) > 12 and ln.find(cur) >= 0) for ln in lyric_text)
        if not bad:
            continue
        key = w.get('lemma') or ''
        entry = DICT.get(key) or DICT.get(key.lower()) or DICT.get(key.capitalize())
        if not entry:
            unfound.setdefault(key, 0)
            unfound[key] += 1
            continue
        w['example'] = {
            'text': entry['text'],
            'translationFa': entry['fa'],
            'translationEn': entry['en'],
        }
        # keep any extra fields the schema allows (e.g. faReading) if present before
        changed = True
        replaced += 1
        # collision check for the NEW example
        new = norm(entry['text'])
        if any(new == ln or (len(new) > 12 and ln.find(new) >= 0) for ln in lyric_text):
            collisions.append((p.split('/')[-2], key, entry['text']))
    if changed:
        with open(p, 'w', encoding='utf8') as f:
            json.dump(d, f, ensure_ascii=False, indent=2)
            f.write('\n')
        files_touched += 1

print(f'replaced {replaced} examples in {files_touched} files')
if unfound:
    print('lemma not in dict (still copied):', unfound)
if collisions:
    print(f'COLLISIONS ({len(collisions)}) — must re-author:')
    for c in collisions:
        print('  ', c)
