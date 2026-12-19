#!/usr/bin/env python3
"""Pass 7 — add vocabulary cards for missing lyric words so lexeme coverage
reaches ≥86% (safety over the 85% minimum). Card metadata comes from
dict_cards.json: word -> [transFa, transEn, ipa, faReading, partFa, partEn,
exText, exFa, exEn] with optional 10th element = irregular past for verbs.
Examples are overridden by dict_examples.json when the lemma is there.
Verb cards get generated simple-present + simple-past conjugation tables
(matching the Boat template shape)."""
import json, glob, re, sys, unicodedata

CARDS = json.load(open('.content-review/fix02/dict_cards.json', encoding='utf8'))
EXAMPLES = json.load(open('.content-review/fix02/dict_examples.json', encoding='utf8'))
TARGET_COVERAGE = 0.86

TONE_BY_PART = {
    'verb': 'blue', 'adjective': 'mint', 'adverb': 'blue', 'noun': 'amber',
    'numeral': 'apricot', 'preposition': 'apricot', 'conjunction': 'apricot',
    'pronoun': 'amber', 'interjection': 'apricot', 'determiner': 'apricot',
}
IRREG_PAST = {
    'begin': 'began', 'blow': 'blew', 'break': 'broke', 'bring': 'brought',
    'build': 'built', 'buy': 'bought', 'catch': 'caught', 'choose': 'chose',
    'come': 'came', 'drink': 'drank', 'drive': 'drove', 'eat': 'ate',
    'fall': 'fell', 'feel': 'felt', 'find': 'found', 'fly': 'flew',
    'forget': 'forgot', 'get': 'got', 'give': 'gave', 'go': 'went',
    'grow': 'grew', 'hear': 'heard', 'hold': 'held', 'keep': 'kept',
    'know': 'knew', 'leave': 'left', 'lose': 'lost', 'make': 'made',
    'mean': 'meant', 'meet': 'met', 'pay': 'paid', 'put': 'put',
    'read': 'read', 'run': 'ran', 'say': 'said', 'see': 'saw',
    'sell': 'sold', 'send': 'sent', 'sit': 'sat', 'sleep': 'slept',
    'speak': 'spoke', 'stand': 'stood', 'swim': 'swam', 'take': 'took',
    'teach': 'taught', 'tell': 'told', 'think': 'thought', 'understand': 'understood',
    'wear': 'wore', 'win': 'won', 'write': 'wrote', 'swing': 'swung',
    'rise': 'rose', 'ride': 'rode', 'throw': 'threw', 'wake': 'woke',
}


def norm(s: str) -> str:
    s = unicodedata.normalize('NFC', (s or '').lower())
    out = [ch if not unicodedata.category(ch).startswith(('P', 'S')) else ' ' for ch in s]
    return re.sub(r'\s+', ' ', ''.join(out)).strip()


def slug(lemma: str) -> str:
    s = unicodedata.normalize('NFC', lemma).lower()
    s = s.replace("'", '-').replace('\u2019', '-')
    s = re.sub(r'[^a-z0-9]+', '-', s)
    return s.strip('-') or 'word'


def third_person(base: str) -> str:
    if re.search(r'(s|x|z|ch|sh|o)$', base):
        return base + 'es'
    if re.search(r'[^aeiou]y$', base):
        return base[:-1] + 'ies'
    return base + 's'


def regular_past(base: str) -> str:
    if base.endswith('e'):
        return base + 'd'
    if re.search(r'[^aeiou]y$', base):
        return base[:-1] + 'ied'
    if re.match(r'^[^aeiou]*[aeiou][^aeiouwxy]$', base) and len(base) <= 4:
        return base + base[-1] + 'ed'
    return base + 'ed'


def make_tables(lemma: str, past: str, part_en: str) -> list:
    if not re.search(r'\bverb\b', part_en) or re.search(r'auxiliary|modal', part_en):
        return []
    pres_rows = [
        ['I', lemma, {'fa': f'صورت فعل برای I', 'en': f'verb form with I'}],
        ['you', lemma, {'fa': f'صورت فعل برای you', 'en': f'verb form with you'}],
        ['he / she / it', third_person(lemma), {'fa': f'صورت فعل برای he / she / it', 'en': f'verb form with he / she / it'}],
        ['we', lemma, {'fa': f'صورت فعل برای we', 'en': f'verb form with we'}],
        ['you (plural)', lemma, {'fa': f'صورت فعل برای you (plural)', 'en': f'verb form with you (plural)'}],
        ['they', lemma, {'fa': f'صورت فعل برای they', 'en': f'verb form with they'}],
    ]
    past_rows = [
        ['I', past, {'fa': f'گذشتهٔ {lemma} برای I', 'en': f'past form with I'}],
        ['you', past, {'fa': f'گذشتهٔ {lemma} برای you', 'en': f'past form with you'}],
        ['he / she / it', past, {'fa': f'گذشتهٔ {lemma} برای he / she / it', 'en': f'past form with he / she / it'}],
        ['we', past, {'fa': f'گذشتهٔ {lemma} برای we', 'en': f'past form with we'}],
        ['you (plural)', past, {'fa': f'گذشتهٔ {lemma} برای you (plural)', 'en': f'past form with you (plural)'}],
        ['they', past, {'fa': f'گذشتهٔ {lemma} برای they', 'en': f'past form with they'}],
    ]
    cols = [{'fa': 'فاعل', 'en': 'Subject'}, {'fa': 'صورت فعل', 'en': 'Verb form'}, {'fa': 'یادداشت', 'en': 'Note'}]
    return [
        {
            'titleFa': f'صرف {lemma} در حال ساده',
            'titleEn': f'{lemma} — Simple present',
            'introFa': 'In the simple present, add -s or -es with he, she, or it.',
            'introEn': 'In the simple present, add -s or -es with he, she, or it.',
            'columns': cols, 'rows': pres_rows,
        },
        {
            'titleFa': f'گذشتهٔ سادهٔ {lemma}',
            'titleEn': f'{lemma} — Simple past',
            'introFa': f'The simple past of {lemma} is {past}.',
            'introEn': f'The simple past of {lemma} is {past}.',
            'columns': cols, 'rows': past_rows,
        },
    ]


added_files = 0
cards_added = 0
report = {}
for p in sorted(glob.glob('reedance-doc/reedance/en/02/*/*.rddraft.json')):
    d = json.load(open(p, encoding='utf8'))
    vocab = d['vocabulary']
    by = set()
    for w in vocab:
        by.add(norm(w['lemma']))
        if w.get('normalizedKey'):
            by.add(norm(w['normalizedKey']))
    # missing tokens (validator letter rule)
    from collections import Counter
    miss = Counter()
    total = linked = 0
    for line in d['lyrics']:
        if line.get('language') and line.get('language') != d.get('targetLanguage'):
            continue
        for tok in line.get('tokens') or []:
            surface = tok.get('surface', '')
            if not any(c.isalpha() for c in surface):
                continue
            total += 1
            if tok.get('lexemeId'):
                linked += 1
            else:
                n = norm(surface)
                if n not in by:
                    miss[n] += 1
    if not total or linked / total >= TARGET_COVERAGE:
        continue
    need = int(TARGET_COVERAGE * total) - linked + 1
    existing_ids = {w['lexemeId'] for w in vocab}
    changed = 0
    for word, cnt in miss.most_common():
        if changed >= need:
            break
        entry_key = word
        entry = CARDS.get(entry_key)
        if not entry and word.endswith('in') and len(word) > 4:
            # informal -in' forms: link via a base card (dancin → dance)
            for cand in (word[:-2], word[:-2] + 'e'):
                if cand in CARDS:
                    entry_key = cand
                    entry = CARDS[cand]
                    break
        if not entry:
            continue
        trans_fa, trans_en, ipa, reading, part_fa, part_en = entry[0], entry[1], entry[2], entry[3], entry[4], entry[5]
        ex = entry[6:9] if len(entry) >= 9 else None
        past = entry[9] if len(entry) >= 10 else None
        if entry_key in EXAMPLES:
            e = EXAMPLES[entry_key]
            ex = [e['text'], e['fa'], e['en']]
        if not ex:
            report.setdefault('no-example', []).append(word)
            continue
        lex = 'en:' + slug(entry_key)
        # prefer a slug equal to lemma's own slug; ensure uniqueness
        base_lex = lex
        i = 2
        while lex in existing_ids:
            lex = f'{base_lex}-{i}'
            i += 1
        card = {
            'lexemeId': lex,
            'lemma': entry_key,
            'normalizedKey': unicodedata.normalize('NFC', entry_key.lower().strip()),
            'translationFa': trans_fa,
            'translationEn': trans_en,
            'ipa': ipa,
            'faReading': reading,
            'partFa': part_fa,
            'partEn': part_en,
            'tone': TONE_BY_PART.get(part_en.split('/')[0].split()[0], 'amber'),
            'example': {'text': ex[0], 'translationFa': ex[1], 'translationEn': ex[2]},
        }
        if re.search(r'\bverb\b', part_en) and not re.search(r'auxiliary|modal', part_en):
            pastf = past or IRREG_PAST.get(entry_key) or regular_past(entry_key)
            card['tables'] = make_tables(entry_key, pastf, part_en)
        vocab.append(card)
        existing_ids.add(lex)
        by.add(norm(entry_key))
        cards_added += 1
        changed += 1
    if changed:
        with open(p, 'w', encoding='utf8') as f:
            json.dump(d, f, ensure_ascii=False, indent=2)
            f.write('\n')
        added_files += 1
        report[p.split('/')[-2]] = (changed, f'{linked}+{changed}/{total}→{(linked + changed) / total:.1%}', f'need {need}')

print(f'added {cards_added} cards in {added_files} files')
for k, v in report.items():
    print(' ', k, v)
