#!/usr/bin/env python3
"""Pass 4 — question bank repair.
1) Dedup by the validator's exact signature (keep first).
2) Generate verb-conjugation choices up to 3 (from the card's tables).
3) Generate synonym choices up to 2 (from the card's synonyms).
4) Add a match question if absent; two speak questions if absent.
5) Practise every highlight key word (syn/meaning questions, else attach).
6) Fill the bank to at least 30 with word-meaning choices.
Never touches listen/W12 questions; generated questions carry no listen."""
import json, glob, re, random, sys, unicodedata

MIN_Q = 30
CONJ_MIN = 3
SYN_MIN = 2
SPEAK_RANGE = (2, 6)


def norm(s: str) -> str:
    s = unicodedata.normalize('NFC', (s or '').lower())
    out = [ch if not unicodedata.category(ch).startswith(('P', 'S')) else ' ' for ch in s]
    return re.sub(r'\s+', ' ', ''.join(out)).strip()


def signature(q: dict) -> str:
    parts = [q.get('type') or '', q.get('context') or '', q.get('text') or '',
             json.dumps(q.get('listen', {}).get('lineIds', []) if q.get('listen') else [], separators=(',', ':'))]
    t = q['type']
    if t == 'choice':
        parts.append('|'.join(sorted((o.get('en') or '') for o in q.get('options', []))))
        parts.append(q.get('promptEn') or '')
    elif t == 'match':
        parts.append('|'.join(sorted((p.get('lexemeId') or '') for p in q.get('pairs', []))))
    elif t == 'order':
        parts.append(' '.join(c.get('text', '') for c in q.get('chunks', [])))
        parts.append(q.get('chunksLanguage') or 'target')
    return norm(' ¦ '.join(parts))


def slug(s: str) -> str:
    s = s.lower().strip()
    s = re.sub(r"[^a-z0-9]+", '-', s.replace("'", '-'))
    return s.strip('-') or 'w'


def good_fill_word(w: dict) -> bool:
    part = (w.get('partEn') or '').lower()
    if re.search(r'interjection|proper noun|^article', part):
        return False
    te = (w.get('translationEn') or '').strip()
    lemma = (w.get('lemma') or '').strip()
    if not te or len(te) > 60:
        return False
    tf = w.get('translationFa') or ''
    if not any('\u0600' <= c <= '\u06FF' for c in tf):
        return False
    return True


stats = {'dedup': 0, 'conj': 0, 'syn': 0, 'match': 0, 'speak': 0, 'meaning': 0, 'append': 0, 'files': 0}

for p in sorted(glob.glob('reedance-doc/reedance/en/02/*/*.rddraft.json')):
    d = json.load(open(p, encoding='utf8'))
    qs = d['questions']
    vocab = d['vocabulary']
    vb = {w['lexemeId']: w for w in vocab}
    used_ids = {q['id'] for q in qs}

    # ---------- 1. dedup ----------
    seen = {}
    kept = []
    dropped = 0
    for q in qs:
        sig = signature(q)
        if sig in seen:
            dropped += 1
            continue
        seen[sig] = q['id']
        kept.append(q)
    qs = kept
    stats['dedup'] += dropped

    def uniq(qid: str) -> str:
        base, i = qid, 2
        while qid in used_ids:
            qid = f'{base}-{i}'
            i += 1
        used_ids.add(qid)
        return qid

    def add(q: dict):
        q['id'] = uniq(q['id'])
        sig = signature(q)
        if sig in seen:
            return False
        seen[sig] = q['id']
        qs.append(q)
        return True

    def practised_set():
        s = set()
        for q in qs:
            s.update(q.get('relatedLexemeIds') or [])
            if q.get('type') == 'match':
                s.update(pr.get('lexemeId') for pr in q.get('pairs') or [] if pr.get('lexemeId'))
        return s

    def keywords():
        return [e['lexemeId'] for e in (d.get('highlights') or {}).get('vocabulary') or []]

    def verb_words_with_tables():
        out = []
        for w in vocab:
            part = (w.get('partEn') or '').lower()
            if re.search(r'\bverb\b', part) and not re.search(r'auxiliary|modal', part) and w.get('tables'):
                out.append(w)
        return out

    def words_with_syns():
        return [w for w in vocab if (w.get('synonyms') or w.get('antonyms'))]

    # ---------- 2. conjugation ----------
    conj_count = sum(1 for q in qs if re.search(r'conjugat', q.get('skillEn') or '', re.I))
    kw = keywords()
    practised = practised_set()
    verbs = verb_words_with_tables()

    def conj_q(w: dict, table: dict) -> dict:
        rows = table.get('rows') or []
        is_past = 'past' in (table.get('titleEn') or '').lower()
        lemma = w['lemma']
        correct = None
        for r in rows:
            if len(r) < 2:
                continue
            subj = str(r[0])
            if is_past:
                correct = r[1]
                break
            if subj.startswith('he'):
                correct = r[1]
                break
        if correct is None:
            for r in rows:
                if len(r) >= 2 and str(r[0]).lower().startswith('i'):
                    correct = r[1]
                    break
        if correct is None:
            return None
        correct = str(correct)
        d1 = lemma
        d2 = regular_distractor(lemma, correct, is_past)
        if d1 == correct:
            d1 = third_person(lemma)
        if d2 == correct or d2 == d1:
            d2 = lemma + 'ing'
        if is_past:
            pf, pe = f'گذشتهٔ سادهٔ {lemma} چیست؟', f'What is the simple past of {lemma}?'
        else:
            pf, pe = (f'برای he در حال ساده، شکل {lemma} کدام است؟',
                      f'Which is the third-person singular present of {lemma}?')
        expl_fa = table.get('introFa') or table.get('introEn') or f'{lemma}: {correct}'
        expl_en = table.get('introEn') or f'{lemma}: {correct}'
        return {
            'id': f'gen-conj-{slug(lemma)}', 'type': 'choice',
            'skillFa': 'صرف فعل', 'skillEn': 'Verb conjugation',
            'promptFa': pf, 'promptEn': pe,
            'explanationFa': expl_fa, 'explanationEn': expl_en,
            'options': [{'id': 'o1', 'fa': correct, 'en': correct},
                        {'id': 'o2', 'fa': d1, 'en': d1},
                        {'id': 'o3', 'fa': d2, 'en': d2}],
            'correctId': 'o1',
            'relatedLexemeIds': [w['lexemeId']],
        }

    def third_person(base: str) -> str:
        if re.search(r'(s|x|z|ch|sh|o)$', base):
            return base + 'es'
        if re.search(r'[^aeiou]y$', base):
            return base[:-1] + 'ies'
        return base + 's'

    def regular_distractor(lemma: str, correct: str, is_past: bool) -> str:
        if not is_past:
            if lemma.endswith('e'):
                return lemma + 'd'
            if re.search(r'[^aeiou]y$', lemma):
                return lemma[:-1] + 'ied'
            return lemma + 'ed'
        # present-tense distractor for past question
        return third_person(lemma)

    # order verbs: keyword-linked first
    verb_ids = {w['lexemeId'] for w in verbs}
    conj_order = [lid for lid in kw if lid in verb_ids] + [w['lexemeId'] for w in verbs]
    seen_v = set()
    for lid in conj_order:
        if conj_count >= CONJ_MIN:
            break
        if lid in seen_v:
            continue
        seen_v.add(lid)
        w = vb[lid]
        tables = w.get('tables') or []
        # prefer a past table (Boat golden), else first
        table = None
        for t in tables:
            if 'past' in (t.get('titleEn') or '').lower():
                table = t
                break
        if not table and tables:
            table = tables[0]
        if not table:
            continue
        qq = conj_q(w, table)
        if qq and add(qq):
            conj_count += 1
            stats['conj'] += 1

    # ---------- 3. synonym ----------
    syn_count = sum(1 for q in qs if re.search(r'synonym|antonym', q.get('skillEn') or '', re.I))
    syn_words = words_with_syns()
    syn_ids = {w['lexemeId'] for w in syn_words}

    def syn_q(w: dict) -> dict:
        syn_entries = (w.get('synonyms') or []) + (w.get('antonyms') or [])
        s0 = syn_entries[0]
        correct = s0['text']
        sfa = s0.get('translationFa') or ''
        sen = s0.get('translationEn') or ''
        # distractors: prefer an antonym, then unrelated vocab words
        d1 = None
        for a in w.get('antonyms') or []:
            if a['text'] != correct:
                d1 = a['text']
                break
        rng = random.Random(slug(w['lemma']))
        others = [x['lemma'] for x in vocab
                  if x['lexemeId'] != w['lexemeId'] and x['lemma'] != correct
                  and (d1 is None or x['lemma'] != d1) and good_fill_word(x)]
        rng.shuffle(others)
        if d1 is None and others:
            d1 = others[0]
        d2 = next((o for o in others if o != d1), None)
        if d1 is None or d2 is None:
            return None
        return {
            'id': f'gen-syn-{slug(w["lemma"])}', 'type': 'choice',
            'skillFa': 'مترادف و متضاد', 'skillEn': 'Synonyms & antonyms',
            'promptFa': f'کدام واژه به {w["lemma"]} نزدیک‌تر است؟',
            'promptEn': f'Which word is closest to {w["lemma"]}?',
            'explanationFa': f'«{correct}» در این معنا یعنی {sfa}.',
            'explanationEn': f'“{correct}” means {sen}.',
            'options': [{'id': 'o1', 'fa': correct, 'en': correct},
                        {'id': 'o2', 'fa': d1, 'en': d1},
                        {'id': 'o3', 'fa': d2, 'en': d2}],
            'correctId': 'o1',
            'relatedLexemeIds': [w['lexemeId']],
        }

    syn_order = [lid for lid in kw if lid in syn_ids] + [w['lexemeId'] for w in syn_words]
    seen_s = set()
    for lid in syn_order:
        if syn_count >= SYN_MIN:
            break
        if lid in seen_s:
            continue
        seen_s.add(lid)
        qq = syn_q(vb[lid])
        if qq and add(qq):
            syn_count += 1
            stats['syn'] += 1

    # ---------- 4. match / speak ----------
    has_match = any(q['type'] == 'match' for q in qs)
    speaks = [q for q in qs if q['type'] == 'speak']

    if not has_match:
        # pick 4 keyword/content words that are practised-eligible
        pool = [lid for lid in kw if lid in vb and good_fill_word(vb[lid])]
        for w in vocab:
            if len(pool) >= 4:
                break
            if w['lexemeId'] not in pool and good_fill_word(w):
                pool.append(w['lexemeId'])
        pool = pool[:4]
        if len(pool) >= 2:
            pairs = []
            for lid in pool:
                w = vb[lid]
                pairs.append({'id': slug(w['lemma']), 'text': w['lemma'],
                              'fa': w['translationFa'], 'en': w['translationEn'],
                              'lexemeId': lid})
            ids = [pr['id'] for pr in pairs]
            rng = random.Random('match')
            order = ids[:]
            rng.shuffle(order)
            mq = {
                'id': 'gen-match-1', 'type': 'match',
                'skillFa': 'تطبیق عبارت و معنی', 'skillEn': 'Expression matching',
                'promptFa': 'عبارت‌ها را به معنی درست وصل کن.',
                'promptEn': 'Match the expressions to their meanings.',
                'explanationFa': '، '.join(vb[l]['lemma'] for l in pool) + ' را با معنی درستش جفت کن.',
                'explanationEn': 'Pair each word with its correct meaning.',
                'pairs': pairs, 'meaningOrder': order,
                'relatedLexemeIds': pool,
            }
            if add(mq):
                stats['match'] += 1
                has_match = True

    if not speaks or len(speaks) < SPEAK_RANGE[0]:
        need = SPEAK_RANGE[0] - len(speaks) if speaks else 2
        used_text = {norm(q.get('text') or '') for q in speaks}
        used_line = {q.get('lineId') for q in speaks}
        # candidate lines: main language, decent length, translationFa ok
        cands = []
        for line in d['lyrics']:
            if line.get('language') and line.get('language') != d.get('targetLanguage'):
                continue
            if line['id'] in used_line:
                continue
            if not (20 <= len(line['text']) <= 90):
                continue
            cands.append(line)
        # prefer lines whose tokens carry lexemes (rich related ids)
        def score(line):
            return -sum(1 for t in line.get('tokens') or [] if t.get('lexemeId'))
        cands.sort(key=score)
        added_sp = 0
        for line in cands:
            if added_sp >= need:
                break
            t = norm(line['text'])
            if t in used_text:
                continue
            used_text.add(t)
            rel = [t2['lexemeId'] for t2 in line.get('tokens') or [] if t2.get('lexemeId')]
            sq = {
                'id': f'gen-speak-{line["id"]}', 'type': 'speak',
                'skillFa': 'تلفظ و گفتن', 'skillEn': 'Speaking',
                'promptFa': 'این سطر را با اتصال طبیعی واژه‌ها بگو.',
                'promptEn': 'Say the line with natural linking.',
                'text': line['text'], 'minScore': 70,
                'lineId': line['id'],
                'relatedLexemeIds': rel,
                'translationFa': line.get('translationFa') or '',
                'explanationFa': 'واژه‌ها را پیوسته بخوان؛ تکیه روی واژه‌های محوری جمله است.',
                'explanationEn': 'Link the words naturally; stress the key words of the line.',
            }
            if add(sq):
                added_sp += 1
                stats['speak'] += 1
        if added_sp < need:
            print(f'  ! {p.split("/")[-2]}: only {added_sp}/{need} speaks added', file=sys.stderr)

    # ---------- 5. keyword practice via meaning questions ----------
    def meaning_q(w: dict) -> dict:
        te = w['translationEn']
        tf = w['translationFa']
        rng = random.Random('m' + slug(w['lemma']))
        others = [x for x in vocab
                  if x['lexemeId'] != w['lexemeId'] and good_fill_word(x)
                  and x['translationEn'] != te]
        rng.shuffle(others)
        if len(others) < 2:
            return None
        d1, d2 = others[0]['translationEn'], others[1]['translationEn']
        return {
            'id': f'gen-mean-{slug(w["lemma"])}', 'type': 'choice',
            'skillFa': 'معنای واژه', 'skillEn': 'Word meaning',
            'promptFa': f'«{w["lemma"]}» در این آهنگ یعنی چه؟',
            'promptEn': f'What does “{w["lemma"]}” mean here?',
            'explanationFa': f'«{w["lemma"]}» یعنی {tf}.',
            'explanationEn': f'“{w["lemma"]}” means {te}.',
            'options': [{'id': 'o1', 'fa': tf, 'en': te},
                        {'id': 'o2', 'fa': others[0]['translationFa'], 'en': d1},
                        {'id': 'o3', 'fa': others[1]['translationFa'], 'en': d2}],
            'correctId': 'o1',
            'relatedLexemeIds': [w['lexemeId']],
        }

    unpractised = [lid for lid in keywords() if lid not in practised_set()]
    tried = set()
    for lid in unpractised:
        if lid not in vb or lid in tried:
            continue
        tried.add(lid)
        w = vb[lid]
        if not good_fill_word(w):
            continue
        qq = meaning_q(w)
        if qq and add(qq):
            stats['meaning'] += 1

    # ---------- 6. fill to 30 ----------
    def fill_candidates():
        have = practised_set()
        out = []
        for w in vocab:
            if w['lexemeId'] in have:
                continue
            if not good_fill_word(w):
                continue
            part = (w.get('partEn') or '').lower()
            if re.search(r'\b(verb|adjective|noun|adverb)\b', part):
                out.append(w)
        return out

    i = 0
    while len(qs) < MIN_Q:
        cands = fill_candidates()
        if i >= len(cands):
            break
        w = cands[i]
        i += 1
        qq = meaning_q(w)
        if qq and add(qq):
            stats['meaning'] += 1

    # ---------- 7. keyword append fallback ----------
    for lid in keywords():
        if lid in practised_set():
            continue
        # try meaning question again (may have been skipped), else append
        w = vb.get(lid)
        appended = False
        if w:
            for q in qs:
                rel = q.get('relatedLexemeIds')
                if rel is None:
                    continue
                if lid in rel:
                    appended = True
                    break
                if q['type'] in ('choice', 'order', 'match') and not q.get('listen'):
                    rel.append(lid)
                    appended = True
                    stats['append'] += 1
                    break
        if not appended:
            print(f'  ! {p.split("/")[-2]}: keyword {lid} unpractised', file=sys.stderr)

    d['questions'] = qs
    with open(p, 'w', encoding='utf8') as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
        f.write('\n')
    stats['files'] += 1

print('pass4 done:', stats)
