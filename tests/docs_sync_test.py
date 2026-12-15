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

# age limits: the prompt and the framework document list one per signal, and they are the numbers in framework.json
want_ages = {sid: ('none' if s.get('max_age') is None else str(s.get('max_age'))) for sid, s in signals.items()}
for name, text in (('the prompt', next((l for l in prompt if l.startswith('Age limits (added Dec 11)')), '')),
                   ('the framework document', next((l for l in doc.split('\n') if l.startswith('Age limits (added 2026-12-11)')), ''))):
    listed = dict(re.findall(r'\b([A-G]\d) (\d+|none)\b', text.split(' (the same numbers')[0].split('. "none" marks')[0]))
    check('%s lists the age limits that framework.json holds' % name, listed == want_ages, sorted(set(listed.items()) ^ set(want_ages.items())))
check('every signal in framework.json has an age limit', all('max_age' in s for s in signals.values()))

# the stage tests: the same sets in all three places
stage_rule = next((l for l in prompt if l.startswith('Stage rule:')), '')
stages = {s['n']: s['rule'] for s in fw['stages']}
for name, text in (('the prompt', stage_rule), ('framework.json', stages.get(3, '') + ' ' + stages.get(4, '')), ('the framework document', doc)):
    check('%s: Stage 3 needs two of its six signals' % name, re.search(r'[Tt]wo or more of D1, D3, B3, G2, G3, G4 red', text) is not None)
    check('%s: Stage 4 needs B1, or B2 and B4 together' % name, re.search(r'B1 red, or B2 and B4 both red', text) is not None)
    check('%s: Stage 4 has the third path, two top-tier pauses inside 20 trading days' % name, re.search(r'pauses at two or more different top-tier companies inside 20 trading days', text) is not None)
check('the prompt asks for the counter-evidence section by the name the checker looks for', sum('## Evidence against deflation' in l for l in prompt) >= 3)
check('the prompt puts the pauses list in the row', '"pauses":[{"company"' in '\n'.join(prompt))
check("the prompt states C1's provider rule and puts the provider in the row", 'Provider rule (added Dec 15)' in in_prompt.get('C1', '') and '"provider":"<the data provider' in '\n'.join(prompt))
check("Stage 5 lets C1's provider rule count, in the prompt, framework.json and the framework document",
      "a print that meets C1's provider rule counts as read at source" in '\n'.join(prompt) and 'the data provider' in stages[5]
      and 'a print that meets the provider rule above counts as read at source' in doc)
check("the prompt, framework.json and the framework document read C1 from DTCC's trade record first",
      'Trade record (added Dec 15)' in in_prompt.get('C1', '') and '`python3 scripts/cds.py`' in '\n'.join(prompt) and '"DTCC trades"' in in_prompt.get('C1', '')
      and 'Trade record (added 2026-12-15)' in fw['scoring']['rule'] and "DTCC's public record of trades" in stages[5] and 'scripts/cds.py' in doc)
check('the prompt and the script agree on the provider name, the edge and the bands',
      all(x in read('scripts', 'cds.py') for x in ("PROVIDER = 'DTCC trades'", 'EDGE = 10', 'BANDS = (150, 250)', 'MIN_TRADES = 3')) and 'within 10bp of 150 or 250' in in_prompt.get('C1', '')
      and all(x in read('scripts', 'validate.py') for x in ("CDS_PROVIDER = 'DTCC trades'", 'CDS_EDGE = 10', 'CDS_MIN_TRADES = 3')))
check('the Feeds line has a place for DTCC', 'DTCC ok|kept|failed' in '\n'.join(prompt))
check('the prompt names the three stress flags in the row', all(('"%s"' % f) in '\n'.join(prompt) for f in ('credit_stress', 'revenue_stress', 'capex_stress')))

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
