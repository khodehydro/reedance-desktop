#!/usr/bin/env python3
"""Pass 6 — highlights cleanup: drop interjection/article/proper-noun key
words and key words never linked from a lyric token; top back up to the
editorial [5..10] vocabulary range using linked, learner-useful words that
are (preferably) already practised in the question bank."""
import json, glob, re, sys

BAD_PART = re.compile(r'\b(article|interjection|proper noun)\b', re.I)
GOOD_PART = re.compile(r'\b(adjective|adverb|verb|noun)\b', re.I)
MIN_W, MAX_W = 5, 10


def main():
    dropped = added = 0
    for p in sorted(glob.glob('reedance-doc/reedance/en/02/*/*.rddraft.json') +
                    glob.glob('reedance-doc/reedance/en/01/*/*.rddraft.json') +
                    glob.glob('reedance-doc/reeview/*/*.reeview.json')):
        try:
            d = json.load(open(p, encoding='utf8'))
        except Exception:
            continue
        h = d.get('highlights')
        if not h:
            continue
        # heard = linked token lexemes on main lines
        heard = set()
        for line in d.get('lyrics') or []:
            if line.get('language') and line.get('language') != d.get('targetLanguage'):
                continue
            for tok in line.get('tokens') or []:
                if tok.get('lexemeId'):
                    heard.add(tok['lexemeId'])
        # practised = appears in some question's relatedLexemeIds or match pair
        practised = set()
        for q in d.get('questions') or []:
            practised.update(q.get('relatedLexemeIds') or [])
            if q.get('type') == 'match':
                practised.update(pr.get('lexemeId') for pr in q.get('pairs') or [] if pr.get('lexemeId'))
        vocab_by_id = {w['lexemeId']: w for w in d.get('vocabulary') or []}
        cur = h.get('vocabulary') or []
        keep, changed = [], False
        for e in cur:
            w = vocab_by_id.get(e.get('lexemeId'))
            if w and BAD_PART.search(w.get('partEn') or ''):
                changed = True
                continue
            if e.get('lexemeId') not in heard:
                changed = True
                continue
            keep.append(e)
        # cap at 10
        if len(keep) > MAX_W:
            keep = keep[:MAX_W]
            changed = True
        # top up to 5
        have = {e['lexemeId'] for e in keep}
        if len(keep) < MIN_W:
            candidates = []
            for w in d.get('vocabulary') or []:
                lid = w['lexemeId']
                if lid in have or lid not in heard:
                    continue
                if BAD_PART.search(w.get('partEn') or ''):
                    continue
                if not GOOD_PART.search(w.get('partEn') or ''):
                    continue
                score = 0
                if lid in practised:
                    score += 2
                if re.search(r'\b(adjective|adverb|verb)\b', w.get('partEn') or '', re.I):
                    score += 1
                candidates.append((score, lid))
            candidates.sort(key=lambda x: (-x[0], x[1]))
            for _, lid in candidates[:MIN_W - len(keep)]:
                keep.append({
                    'lexemeId': lid,
                    'reasonFa': 'واژهٔ محوری',
                    'reasonEn': 'key word',
                })
                have.add(lid)
                changed = True
        if changed:
            h['vocabulary'] = keep
            with open(p, 'w', encoding='utf8') as f:
                json.dump(d, f, ensure_ascii=False, indent=2)
                f.write('\n')
    print('highlights pass done')


if __name__ == '__main__':
    main()
