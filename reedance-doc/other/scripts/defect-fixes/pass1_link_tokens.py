#!/usr/bin/env python3
"""Pass 1 — link lyric tokens to vocabulary lexemes (raises lexeme coverage,
fixes bold gaps and 'not linked' highlights). Only fills empty lexemeIds;
never touches lyrics text, never overwrites an existing link."""
import json, glob, re, unicodedata, sys

IRREG = {
    'was': 'be', 'were': 'be', 'is': 'be', 'are': 'be', 'been': 'be', 'am': 'be',
    'did': 'do', 'does': 'do', 'done': 'do', 'doing': 'do',
    'had': 'have', 'has': 'have',
    'went': 'go', 'gone': 'go', 'goes': 'go',
    'got': 'get', 'gets': 'get',
    'said': 'say', 'says': 'say',
    'saw': 'see', 'seen': 'see', 'sees': 'see',
    'knew': 'know', 'known': 'know', 'knows': 'know',
    'came': 'come', 'comes': 'come',
    'took': 'take', 'taken': 'take', 'takes': 'take',
    'gave': 'give', 'given': 'give', 'gives': 'give',
    'made': 'make', 'makes': 'make',
    'found': 'find', 'finds': 'find',
    'felt': 'feel', 'feels': 'feel',
    'kept': 'keep', 'keeps': 'keep',
    'left': 'leave', 'leaves': 'leave',
    'met': 'meet', 'meets': 'meet',
    'ran': 'run', 'runs': 'run',
    'sold': 'sell', 'sells': 'sell',
    'sent': 'send', 'sends': 'send',
    'stood': 'stand', 'stands': 'stand',
    'heard': 'hear', 'hears': 'hear',
    'held': 'hold', 'holds': 'hold',
    'lost': 'lose', 'loses': 'lose',
    'paid': 'pay', 'pays': 'pay',
    'built': 'build', 'builds': 'build',
    'bought': 'buy', 'buys': 'buy',
    'brought': 'bring', 'brings': 'bring',
    'began': 'begin', 'begins': 'begin', 'begun': 'begin',
    'forgot': 'forget', 'forgets': 'forget', 'forgotten': 'forget',
    'wrote': 'write', 'written': 'write', 'writes': 'write',
    'chose': 'choose', 'chosen': 'choose', 'chooses': 'choose',
    'caught': 'catch', 'catches': 'catch',
    'taught': 'teach', 'teaches': 'teach',
    'fought': 'fight', 'fights': 'fight',
    'won': 'win', 'wins': 'win',
    'wore': 'wear', 'worn': 'wear', 'wears': 'wear',
    'drove': 'drive', 'driven': 'drive', 'drives': 'drive',
    'drank': 'drink', 'drunk': 'drink', 'drinks': 'drink',
    'ate': 'eat', 'eaten': 'eat', 'eats': 'eat',
    'slept': 'sleep', 'sleeps': 'sleep',
    'spoke': 'speak', 'spoken': 'speak', 'speaks': 'speak',
    'broke': 'break', 'broken': 'break', 'breaks': 'break',
    'flew': 'fly', 'flown': 'fly', 'flies': 'fly',
    'grew': 'grow', 'grown': 'grow', 'grows': 'grow',
    'hid': 'hide', 'hidden': 'hide', 'hides': 'hide',
    'rose': 'rise', 'risen': 'rise', 'rises': 'rise',
    'sat': 'sit', 'sits': 'sit',
    'put': 'put', 'puts': 'put', 'cut': 'cut', 'cuts': 'cut',
    'let': 'let', 'lets': 'let', 'hit': 'hit', 'hits': 'hit',
    'reads': 'read', 'sets': 'set',
    'lies': 'lie',
    'meant': 'mean', 'means': 'mean',
    'told': 'tell', 'tells': 'tell',
    'better': 'good', 'best': 'good', 'worse': 'bad', 'worst': 'bad',
    'could': 'can', 'would': 'will', 'should': 'shall',
    "'cause": 'because', 'gonna': 'go', 'wanna': 'want',
}

CONTRACTION_BASE = {
    'don': 'do', 'does': 'do', 'didn': 'do', 'doesn': 'do',
    'won': 'will', 'can': 'can', 'couldn': 'can', 'wouldn': 'will',
    'shouldn': 'shall', 'isn': 'be', 'aren': 'be', 'wasn': 'be',
    'weren': 'be', 'haven': 'have', 'hasn': 'have', 'hadn': 'have',
    'mustn': 'may', 'ain': 'be', 'let': 'let',
}


def norm_tok(t: str) -> str:
    """Exact replica of the validator's norm(): NFC + lowercase + strip
    unicode punctuation/symbols to spaces + collapse."""
    t = unicodedata.normalize('NFC', (t or '').lower())
    out = []
    for ch in t:
        if unicodedata.category(ch).startswith(('P', 'S')):
            out.append(' ')
        else:
            out.append(ch)
    return re.sub(r'\s+', ' ', ''.join(out)).strip()


def contraction_base(tok: str):
    m = re.match(r"^([a-z]+)'(s|t|m|re|ve|ll|d)$", tok)
    if not m:
        return None
    first, suf = m.group(1), m.group(2)
    if suf == 't':
        return CONTRACTION_BASE.get(first)
    return first


def lookup(tok: str, by_lemma: dict):
    # tok is validator-normed (apostrophes became spaces); recover contraction
    # spellings so IRREG/contraction tables still apply.
    variants = [tok]
    if ' ' in tok:
        variants.append(tok.replace(' ', "'"))
    for n in variants:
        hit = _lookup_one(n, by_lemma)
        if hit:
            return hit
    return None


def _lookup_one(tok: str, by_lemma: dict):
    if tok in by_lemma:
        return by_lemma[tok]
    if tok in IRREG and IRREG[tok] in by_lemma:
        return by_lemma[IRREG[tok]]
    base = contraction_base(tok)
    if base and base in by_lemma:
        return by_lemma[base]
    # possessive / contracted 's
    if tok.endswith("'s") and len(tok) > 3:
        cand = tok[:-2]
        if cand in by_lemma:
            return by_lemma[cand]
    # informal -in' forms: dancin' → dance, bringin' → bring
    if tok.endswith("in") and len(tok) > 4:
        stem = tok[:-2]
        for cand in (stem, stem + "e", stem[:-1] if len(stem) > 2 and stem[-1] == stem[-2] else None):
            if cand and cand in by_lemma:
                return by_lemma[cand]
    # regular inflections
    for pat, repl in ((r"es$", ''), (r"s$", ''), (r"ed$", ''), (r"ing$", '')):
        if re.search(pat, tok) and len(tok) > 4:
            cand = re.sub(pat, '', tok)
            if cand in by_lemma:
                return by_lemma[cand]
            # stopped → stop (de-double)
            if len(cand) > 3 and cand[-1] == cand[-2] and cand[-1] not in 'aeioulszfg':
                if cand[:-1] in by_lemma:
                    return by_lemma[cand[:-1]]
            # carrying → carry (ies)
            if cand.endswith('i') and cand + 'y'[:0] == cand:
                pass
            if cand.endswith('i') and (cand + 'y') in by_lemma:
                return by_lemma[cand + 'y']
    if tok.endswith('ying') and len(tok) > 5:
        cand = tok[:-4] + 'ie'
        if cand in by_lemma:
            return by_lemma[cand]
    return None


def main():
    linked = files_touched = 0
    still = {}
    for p in sorted(glob.glob('reedance-doc/reedance/en/02/*/*.rddraft.json')):
        d = json.load(open(p, encoding='utf8'))
        by_lemma = {}
        for w in d['vocabulary']:
            by_lemma[norm_tok(w['lemma'])] = w['lexemeId']
            if w.get('normalizedKey'):
                by_lemma[norm_tok(w['normalizedKey'])] = w['lexemeId']
        changed = 0
        missing = {}
        for line in d['lyrics']:
            if line.get('language') and line.get('language') != d.get('targetLanguage'):
                continue
            for tok in line.get('tokens') or []:
                if tok.get('lexemeId'):
                    continue
                n = norm_tok(tok.get('surface', ''))
                if not any(c.isalpha() for c in n):
                    continue
                lex = lookup(n, by_lemma)
                if lex:
                    tok['lexemeId'] = lex
                    changed += 1
                else:
                    missing[n] = missing.get(n, 0) + 1
        if changed:
            with open(p, 'w', encoding='utf8') as f:
                json.dump(d, f, ensure_ascii=False, indent=2)
                f.write('\n')
            linked += changed
            files_touched += 1
        if missing:
            still[p.split('/')[-2]] = sorted(missing)[:14]
    print(f'linked {linked} tokens in {files_touched} files')
    if '--show-missing' in sys.argv:
        for k, v in still.items():
            print(' ', k, '→', v)


if __name__ == '__main__':
    main()
