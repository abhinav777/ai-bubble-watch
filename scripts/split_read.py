#!/usr/bin/env python3
"""Cuts one day's read into labelled points for the dashboard, without retyping a word.

Run from the repository root:  python3 scripts/split_read.py spec.json     (or - to read the spec from standard input)

The spec says where each point starts. The text of every point is sliced from the
row's "read", so the words on the page are the words of the read.

  {"date": "2026-12-11",
   "headline": "One plain sentence naming the day's most important fact.",
   "points": [
     {"part": "happened", "k": "Short label", "a": "First words of the sentence where this point starts"},
     {"part": "changes",  "k": "Another label", "a": "First words of a later sentence"}
   ]}

Points are listed in the order their sentences occur in the read. The first starts at
the read's first word and each runs up to the start of the next, so every sentence
lands in exactly one point. "part" is one of happened, changes, against, net.

On success the row in data/runs.json gains "read_parts". When the spec cannot be cut
cleanly the script prints REFUSED and the reason, changes nothing and exits 1.
Standard library only.
"""
import json
import os
import re
import sys

ROOT = os.environ.get('ABW_ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # ABW_ROOT is for the tests
PARTS = ('happened', 'changes', 'against', 'net')
ENDS_SENTENCE = re.compile(r'[.!?][)\]"\']*\s$')
ABBREVIATION = re.compile(r'(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Gov|Sen|Rep|Inc|Corp|Co|Ltd|vs|No|St|Jr|Sr|approx|est|U\.S|e\.g|i\.e|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.\s$')


def squash(s):
    return re.sub(r'[ \t\r\n]+', ' ', s).strip()


def refuse(msg):
    print('REFUSED: ' + msg)
    sys.exit(1)


def main():
    if len(sys.argv) != 2:
        refuse('usage: python3 scripts/split_read.py spec.json   (or - for standard input)')
    try:
        spec = json.load(sys.stdin if sys.argv[1] == '-' else open(sys.argv[1], encoding='utf-8'))
    except Exception as e:  # noqa: BLE001
        refuse(f'the spec cannot be read as JSON ({e})')
    if not isinstance(spec, dict):
        refuse('the spec must be an object with "date", "headline" and "points"')

    path = os.path.join(ROOT, 'data', 'runs.json')
    raw = open(path, encoding='utf-8').read()
    runs = json.loads(raw)
    row = next((r for r in runs if isinstance(r, dict) and r.get('date') == spec.get('date')), None)
    if row is None:
        refuse(f"data/runs.json has no row dated {spec.get('date')!r}; append the row first")
    read = row.get('read')
    if not isinstance(read, str) or not read.strip():
        refuse(f"the {row['date']} row has no read to cut")
    text = squash(read)

    headline = spec.get('headline')
    if not isinstance(headline, str) or not squash(headline):
        refuse('"headline" must be one plain sentence')
    headline = squash(headline)
    if len(headline) > 200:
        refuse(f'the headline is {len(headline)} characters; keep it to 140 or fewer')

    points = spec.get('points')
    if not isinstance(points, list) or not points:
        refuse('"points" must be a list with at least one point')

    cuts, labels, pos = [], [], 0
    for n, p in enumerate(points):
        where = f'point {n + 1}'
        if not isinstance(p, dict):
            refuse(f'{where} must be an object with "part", "k" and "a"')
        if p.get('part') not in PARTS:
            refuse(f"{where}: \"part\" must be one of {', '.join(PARTS)} (found {p.get('part')!r})")
        k = squash(p['k']).rstrip('.:') if isinstance(p.get('k'), str) else ''
        if not 1 <= len(k.split()) <= 6 or len(k) > 48:
            refuse(f'{where}: the label "k" must be 2 to 5 words (found {p.get("k")!r})')
        if k.lower() in labels:
            refuse(f'{where}: the label {k!r} is used twice; give each point its own label')
        a = squash(p['a']) if isinstance(p.get('a'), str) else ''
        if not a:
            refuse(f'{where}: "a" must be the first words of the sentence where the point starts')
        i = text.find(a, pos)
        if i < 0:
            earlier = text.find(a)
            if earlier >= 0:
                refuse(f'{where}: {a!r} occurs in the read before the previous point; list the points in the order their sentences occur')
            refuse(f'{where}: {a!r} is not in the read; copy the words exactly, punctuation included')
        if n == 0 and i != 0:
            refuse(f'point 1 must start at the first word of the read, which begins {text[:50]!r}')
        if n > 0:
            before = text[:i]
            if not ENDS_SENTENCE.search(before[-4:]) or ABBREVIATION.search(before[-8:]):
                refuse(f'{where}: {a!r} does not start a sentence (it follows {before[-30:]!r}); start the point at a sentence start')
        cuts.append(i)
        labels.append(k.lower())
        pos = i + 1

    parts = {'headline': headline}
    for name in PARTS:
        parts[name] = []
    long = []
    for n, p in enumerate(points):
        t = text[cuts[n]:(cuts[n + 1] if n + 1 < len(cuts) else len(text))].strip()
        k = squash(p['k']).rstrip('.:')
        parts[p['part']].append({'k': k, 't': t})
        if len(t.split()) > 90:
            long.append(f'{k!r} ({len(t.split())} words)')
    if not parts['happened']:
        refuse('no point is filed under "happened"; the facts of the day go there')

    # put read_parts right after the read, and write the file the way it was written
    out = {}
    for key, value in row.items():
        if key != 'read_parts':
            out[key] = value
        if key == 'read':
            out['read_parts'] = parts
    row.clear()
    row.update(out)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(json.dumps(runs, indent=2, ensure_ascii=not any(ord(c) > 127 for c in raw)) + '\n')

    print(f"read_parts written for {row['date']}: {len(points)} points (" + ', '.join(f'{name} {len(parts[name])}' for name in PARTS) + ')')
    if long:
        print('note: these points are long; a cut at a later sentence start would read better: ' + ', '.join(long))


main()
