#!/usr/bin/env python3
"""The same rules are written in three places: data/framework.json (what the dashboard shows), docs/routine-prompt.md
(what the daily check obeys) and docs/ai-bubble-signal-framework.md (the document for readers). This test fails when
they disagree on the list of signals or on a threshold number, and when the prompt's data items are out of order."""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
read = lambda *p: open(os.path.join(ROOT, *p)).read()
fw = json.loads(read('data', 'framework.json'))
prompt = read('docs', 'routine-prompt.md').split('\n')
doc = read('docs', 'ai-bubble-signal-framework.md')
failures = []


def check(name, cond, detail=''):
    if not cond:
        failures.append(name)
    print(('ok   ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)) if detail and not cond else ''))


def numbers(text):
    return set(re.findall(r'\d+(?:\.\d+)?', text.replace(',', '')))


signals = {s['id']: s for p in fw['pillars'] for s in p['signals']}
start = next(i for i, l in enumerate(prompt) if l.startswith('# Signal framework'))
end = next(i for i, l in enumerate(prompt) if l.startswith('# Baseline'))
in_prompt = {m.group(1): l for l in prompt[start:end] for m in [re.match(r'^([A-G]\d+) ', l)] if m}
in_doc = {m.group(1): l for l in doc.split('\n') for m in [re.match(r'^\|\s*\**([A-G]\d+)\**\s*\|', l)] if m}

check('the prompt lists the same signals as framework.json', set(in_prompt) == set(signals), sorted(set(in_prompt) ^ set(signals)))
check('the framework document lists the same signals as framework.json', set(in_doc) == set(signals), sorted(set(in_doc) ^ set(signals)))
for sid, s in sorted(signals.items()):
    want = numbers(' '.join(str(s.get(k) or '') for k in ('g', 'y', 'r')))
    check('%s thresholds appear in the prompt' % sid, want <= numbers(in_prompt.get(sid, '')), sorted(want - numbers(in_prompt.get(sid, ''))))
    check('%s thresholds appear in the framework document' % sid, want <= numbers(in_doc.get(sid, '')), sorted(want - numbers(in_doc.get(sid, ''))))

counted = sum(1 for sid in signals if sid[0] in 'ABCDE')
readme = read('README.md')
check('the README gives the number of signals', ('%d signals' % len(signals)) in readme, len(signals))
check('the README gives the number counted in pillars A to E', re.search(r'\b%d\b' % counted, readme) is not None, counted)

a = next(i for i, l in enumerate(prompt) if l.startswith('# Data to collect'))
b = next(i for i, l in enumerate(prompt) if i > a and l.startswith('# '))
items = [int(m.group(1)) for l in prompt[a:b] for m in [re.match(r'^(\d+)\. ', l)] if m]
check("the prompt's data items are numbered in order", items == list(range(1, len(items) + 1)) and len(items) >= 8, items)
dates = next(i for i, l in enumerate(prompt) if l.startswith('# Known upcoming dates'))
check('the prompt points to the calendar and keeps no dated list of its own', 'data/framework.json' in prompt[dates + 1] and not re.search(r'\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov) \d', prompt[dates + 1]), prompt[dates + 1][:120])

if failures:
    print('\n%d sync check(s) failed: %s' % (len(failures), ', '.join(failures)))
    sys.exit(1)
print('\nall sync checks passed')
