#!/usr/bin/env python3
"""Proves the checker catches what it claims to catch.

Builds a throwaway copy of the data, adds one synthetic row under the Dec 11 rules,
breaks it in a dozen ways and expects scripts/validate.py to object each time.
Run from the repository root:  python3 tests/validate_test.py
"""
import copy
import datetime
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHECKER = os.path.join(ROOT, 'scripts', 'validate.py')
failures = []


def run(files):
    tmp = tempfile.mkdtemp(prefix='abw-test-')
    try:
        for d in ('data', 'briefs', 'docs'):
            shutil.copytree(os.path.join(ROOT, d), os.path.join(tmp, d))
        for name, obj in files.items():
            with open(os.path.join(tmp, 'data', name), 'w') as f:
                json.dump(obj, f)
        p = subprocess.run([sys.executable, CHECKER], env=dict(os.environ, ABW_ROOT=tmp), capture_output=True, text=True)
        return p.returncode, p.stdout
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def load(name):
    with open(os.path.join(ROOT, 'data', name)) as f:
        return json.load(f)


def next_trading_day(after):
    holidays = set(load('framework.json').get('market_holidays', []))
    d = datetime.date.fromisoformat(after)
    while True:
        d += datetime.timedelta(days=1)
        if d.weekday() < 5 and d.isoformat() not in holidays:
            return d.isoformat()


DAY = max(next_trading_day(load('runs.json')[-1]['date']), '2026-12-11')  # the synthetic row's date


def base():
    """Real history plus one clean synthetic row scored under the Dec 11 rules."""
    runs, events = load('runs.json'), load('events.json')
    last = runs[-1]
    row = copy.deepcopy(last)
    row.update(date=DAY, close_date=DAY, as_of='close', changed=[])
    for s in row['signals'].values():
        s['basis'] = 'none' if s['c'] == 'N' else 'opened'
        s['as_of'] = DAY
    five_back = (runs + [row])[len(runs) - 5]
    row['trackers'] = copy.deepcopy(five_back.get('trackers') or {})
    for t in row['trackers'].values():
        t['carried'] = False
    # make E2 and E3 green and consistent with their numbers, whatever the last real row said
    for k, c in (('E2', 'G'), ('E3', 'G')):
        old = row['signals'][k]['c']
        if old != c:
            row['signals'][k].update(c=c, basis='opened')
            row['changed'].append({'signal': k, 'from': old, 'to': c})
    row['market']['e2_ratio'] = 1.1
    recount(row)
    return runs + [row], events


def recount(row):
    ae = [s['c'] for k, s in row['signals'].items() if k[0] in 'ABCDE']
    row.update(reds=ae.count('R'), yellows=ae.count('Y'), greens=ae.count('G'))


def case(name, expect, mutate):
    runs, events = base()
    mutate(runs[-1], runs, events)
    code, out = run({'runs.json': runs, 'events.json': events})
    if expect is None:
        ok = code == 0
    else:
        ok = code == 1 and expect in out
    print(('ok   ' if ok else 'FAIL ') + name)
    if not ok:
        failures.append(name)
        print('     expected ' + (repr(expect) if expect else 'a clean pass') + ', got exit ' + str(code))
        print('     ' + '\n     '.join(l for l in out.splitlines() if l.startswith('ERROR'))[:1500])


def flip(row, k, to, basis):
    old = row['signals'][k]['c']
    row['signals'][k].update(c=to, basis=basis)
    row['changed'].append({'signal': k, 'from': old, 'to': to})
    recount(row)


def e2_not_scored(row, *_):
    old = row['signals']['E2']['c']
    row['signals']['E2'].update(c='N', basis='none')
    row['market']['e2_ratio'] = None
    row['changed'].append({'signal': 'E2', 'from': old, 'to': 'N'})
    recount(row)


def bad_event(url=None, basis='opened'):
    def m(row, runs, events):
        e = {'date': DAY, 'type': 'hard', 'tier': 'T1', 'signals': ['C1'], 't': 'Synthetic event', 'url': url or 'https://example.com/x', 'tag': None}
        if basis:
            e['basis'] = basis
        events.append(e)
    return m


case('clean synthetic row passes', None, lambda row, *_: None)
case('E2 marked Not scored when its feed fails passes', None, e2_not_scored)
case('a signal missing from the row', "missing signals ['F4']", lambda row, *_: row['signals'].pop('F4'))
case('a signal without a basis', 'basis must be opened, carried, snippet or none', lambda row, *_: row['signals']['B1'].pop('basis'))
case('a signal without an observation date', 'as_of must be the observation date', lambda row, *_: row['signals']['B1'].pop('as_of'))
case('counts that do not match the colors', 'counts say', lambda row, *_: row.update(reds=row['reds'] + 1))
case('a color changed on an unopened lead', 'only an opened source may change a color',
     lambda row, *_: flip(row, 'D5', 'R' if row['signals']['D5']['c'] != 'R' else 'Y', 'snippet'))
case('a color change left out of the changed list', "'changed' lists",
     lambda row, *_: (flip(row, 'D5', 'R' if row['signals']['D5']['c'] != 'R' else 'Y', 'opened'), row['changed'].pop()))
case('a stage the colors do not give', 'but the colors give Stage', lambda row, *_: row.update(stage=(row['stage'] + 1) % 5))
case('an amplifier the macro pillar does not give', 'amplifier is',
     lambda row, *_: row.update(amplifier='LOW' if row['amplifier'] != 'LOW' else 'HIGH'))
case('a VIX color that ignores the stored VIX', 'expected',
     lambda row, *_: (row['market'].update(vix=12.0), row['signals']['A5'].update(c='R'), recount(row)))
case('an E2 color that ignores its ratio', 'E2: ratio', lambda row, *_: row['market'].update(e2_ratio=4.2))
case('Not scored outside the allowed signals', 'Not scored is allowed only',
     lambda row, *_: (row['signals']['B1'].update(c='N', basis='none'), recount(row)))
case('a close on a market holiday', 'is not a US trading day', lambda row, *_: row.update(close_date='2026-11-26'))
case('the same close scored twice', 'row already scored', lambda row, runs, _e: row.update(close_date=runs[-2]['close_date']))
case('an event without a basis', "needs basis 'opened' or 'snippet'", bad_event(basis=None))
case('an event with a script link', 'link is neither http(s)', bad_event(url='javascript:alert(1)'))

print(f'{len(failures)} failed' if failures else 'all checker tests passed')
sys.exit(1 if failures else 0)
