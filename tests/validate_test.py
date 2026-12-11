#!/usr/bin/env python3
"""Proves the checker catches what it claims to catch.

Builds a throwaway copy of the data, adds one synthetic row under the Dec 11 rules,
breaks it in a dozen ways and expects scripts/validate.py to object each time.
The last block does the same for scripts/split_read.py, which cuts a read into points.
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
CUTTER = os.path.join(ROOT, 'scripts', 'split_read.py')
failures = []


def run(files, spec=None):
    """Runs the checker on a throwaway copy of the data. With a spec, runs the cutter on it first and returns both results."""
    tmp = tempfile.mkdtemp(prefix='abw-test-')
    try:
        for d in ('data', 'briefs', 'docs'):
            shutil.copytree(os.path.join(ROOT, d), os.path.join(tmp, d))
        for name, obj in files.items():
            with open(os.path.join(tmp, 'data', name), 'w') as f:
                json.dump(obj, f)
        env = dict(os.environ, ABW_ROOT=tmp)
        cut = None
        if spec is not None:
            runs_file = os.path.join(tmp, 'data', 'runs.json')
            before = open(runs_file).read()
            c = subprocess.run([sys.executable, CUTTER, '-'], env=env, input=json.dumps(spec), capture_output=True, text=True)
            after = open(runs_file).read()
            cut = {'code': c.returncode, 'out': c.stdout + c.stderr, 'untouched': before == after, 'row': json.loads(after)[-1]}
        p = subprocess.run([sys.executable, CHECKER], env=env, capture_output=True, text=True)
        return (p.returncode, p.stdout, cut) if spec is not None else (p.returncode, p.stdout)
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
    row['trackers'].pop('boomorbubble', None)      # retired by its publisher: rows from Dec 11 leave it out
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


def report(name, ok, expect, code, out):
    print(('ok   ' if ok else 'FAIL ') + name)
    if not ok:
        failures.append(name)
        print('     expected ' + (repr(expect) if expect else 'a clean pass') + ', got exit ' + str(code))
        print('     ' + '\n     '.join(l for l in out.splitlines() if l.startswith(('ERROR', 'REFUSED')))[:1500])


def case(name, expect, mutate, also=(), absent=(), side=None):
    """expect: text of the ERROR the checker must print, or None for a pass. also / absent: text that must / must not be printed.
    side: a function that edits the default layout's side file of reads before the check."""
    runs, events = base()
    mutate(runs[-1], runs, events)
    files = {'runs.json': runs, 'events.json': events}
    if side:
        reads = load(os.path.join('extra', 'reads.json'))
        side(reads)
        files[os.path.join('extra', 'reads.json')] = reads
    code, out = run(files)
    ok = (code == 0) if expect is None else (code == 1 and expect in out)
    ok = ok and all(a in out for a in also) and not any(a in out for a in absent)
    report(name, ok, expect, code, out)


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


def bad_event(url=None, basis='opened', date=None, **more):
    def m(row, runs, events):
        e = {'date': date or DAY, 'type': 'hard', 'tier': 'T1', 'signals': ['C1'], 't': 'Synthetic event', 'url': url or 'https://example.com/x', 'tag': None}
        if basis:
            e['basis'] = basis
        e.update(more)
        events.append(e)
    return m


def whole(row, **change):
    """The simplest valid cut of a read: one point that holds all of it."""
    rp = {'headline': 'A headline', 'happened': [{'k': 'Whole read', 't': row['read']}], 'changes': [], 'against': [], 'net': []}
    rp.update(change)
    return rp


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


# ---- the presentation fields: read_parts on a row, h and dir on an event. Wrong is an error; missing is only a warning.
MARKED = {'h': 'A headline', 'dir': 'toward'}
case('a read cut into points that give it back word for word passes', None,
     lambda row, *_: row.update(read_parts=whole(row)), absent=[f'runs.json {DAY}: no read_parts'])
case('a day with no cut and an unmarked event still passes, with warnings', None, bad_event(),
     also=[f'WARN: runs.json {DAY}: no read_parts', "no 'h' or 'dir'"])
case('a marked event passes without a warning', None, bad_event(**MARKED), absent=["no 'h' or 'dir'"])


def carries_retired(row, runs, events):
    row['trackers']['boomorbubble'] = {'v': 0, 'label': 'Boom', 'date': '2026-11-03', 'carried': True}


case('a new row that still carries the retired tracker passes, with a warning', None, carries_retired,
     also=[f"WARN: runs.json {DAY}: trackers still carries 'boomorbubble'"])
case('a new row without the retired tracker draws no such warning, and the older rows that hold it draw none', None, lambda row, runs, events: None,
     absent=["trackers still carries 'boomorbubble'"])
case('an alert logged after the latest row is not yet due its marks', None,
     bad_event(date=next_trading_day(DAY), type='overnight'), absent=["no 'h' or 'dir'"])
case('a point that changes a word of the read', 'is not in the read word for word',
     lambda row, *_: row.update(read_parts=whole(row, happened=[{'k': 'Whole read', 't': row['read'] + ' And one more thing.'}])))
case('a cut that leaves part of the read out', 'leaves out part of the read',
     lambda row, *_: row.update(read_parts=whole(row, happened=[{'k': 'First half', 't': row['read'][:len(row['read']) // 2]}])))
case('a read that gained text after it was cut', 'leaves out part of the read',
     lambda row, *_: (row.update(read_parts=whole(row)), row.update(read=row['read'] + ' Addendum: a late filing.')))
case('a label that is a sentence', 'must be 1 to 6 words',
     lambda row, *_: row.update(read_parts=whole(row, happened=[{'k': 'This label goes on for far too many words', 't': row['read']}])))
case('a part that is prose instead of a list of points', 'must be a list of points',
     lambda row, *_: row.update(read_parts=whole(row, net='The bottom line.')))
case('an event with an unknown direction', "'dir' must be toward, against or neutral", bad_event(h='A headline', dir='sideways'))
case('an event with a paragraph for a headline', "'h' must be a one-line headline", bad_event(h='x' * 91, dir='toward'))


def reword(reads):
    day = load('runs.json')[-1]['date']
    reads[day]['happened'][0]['t'] += ' Unprecedented.'


def renumber(reads):
    day = load('runs.json')[-1]['date']
    reads[day]['happened'][0]['t'] += ' 99.9'


case('a side-file split that adds a word to the read', 'words that are not in the read', lambda row, *_: None, side=reword)
case('a side-file split that adds a number to the read', 'numbers in the points are not the numbers in the read', lambda row, *_: None, side=renumber)

# ---- scripts/split_read.py: the cutter the daily check runs
READ = 'Nscale paused its build. Mr. Smith said talks continue. Spreads held at 365 bp. Net, the stage moves to 4.'


def cut_case(name, points, refusal=None, check=None, headline='Nscale paused its build'):
    runs, events = base()
    runs[-1]['read'] = READ
    code, out, cut = run({'runs.json': runs, 'events.json': events}, spec={'date': DAY, 'headline': headline, 'points': points})
    if refusal is None:
        ok = cut['code'] == 0 and code == 0 and f'runs.json {DAY}: no read_parts' not in out and check(cut['row'].get('read_parts') or {})
    else:
        ok = cut['code'] == 1 and 'REFUSED' in cut['out'] and refusal in cut['out'] and cut['untouched']
    report(name, ok, refusal, cut['code'], cut['out'] + out)


def pt(part, k, a):
    return {'part': part, 'k': k, 'a': a}


GOOD = [pt('happened', 'Build paused', 'Nscale paused'), pt('against', 'Spreads calm', 'Spreads held'), pt('net', 'Stage four', 'Net, the stage')]
cut_case('the cutter slices the read at the named sentence starts and the checker accepts the result', GOOD, check=lambda rp: (
    rp.get('headline') == 'Nscale paused its build'
    and rp.get('happened') == [{'k': 'Build paused', 't': 'Nscale paused its build. Mr. Smith said talks continue.'}]
    and rp.get('changes') == []
    and rp.get('against') == [{'k': 'Spreads calm', 't': 'Spreads held at 365 bp.'}]
    and rp.get('net') == [{'k': 'Stage four', 't': 'Net, the stage moves to 4.'}]))
cut_case('the cutter refuses a start that is not in the read', GOOD[:1] + [pt('against', 'Spreads calm', 'Spreads stayed')], 'is not in the read')
cut_case('the cutter refuses a start in the middle of a sentence', GOOD[:1] + [pt('changes', 'Talks continue', 'Smith said')], 'does not start a sentence')
cut_case('the cutter refuses points listed out of order', [GOOD[0], GOOD[2], GOOD[1]], 'before the previous point')
cut_case('the cutter refuses a first point that skips the start of the read', GOOD[1:], 'must start at the first word')
cut_case('the cutter refuses a label used twice', [GOOD[0], pt('against', 'Build paused', 'Spreads held')], 'is used twice')
cut_case('the cutter refuses a cut with nothing under happened', [pt('net', 'Stage four', 'Nscale paused')], 'no point is filed under "happened"')
cut_case('the cutter refuses a missing headline', GOOD, '"headline" must be one plain sentence', headline='')

# The changelog document is written from the changelog array, so an entry added to the array alone is caught, and the generator repairs it.
fw_more = load('framework.json')
fw_more['changelog'] = fw_more['changelog'] + [{'date': DAY, 't': 'A new entry that the document does not have yet.'}]
runs0, events0 = base()
code, out = run({'runs.json': runs0, 'events.json': events0, 'framework.json': fw_more})
report('a changelog entry missing from docs/CHANGELOG.md', code == 1 and 'run python3 scripts/changelog_md.py' in out, 'run python3 scripts/changelog_md.py', code, out)
tmp = tempfile.mkdtemp(prefix='abw-test-')
try:
    for d in ('data', 'docs'):
        shutil.copytree(os.path.join(ROOT, d), os.path.join(tmp, d))
    with open(os.path.join(tmp, 'data', 'framework.json'), 'w') as f:
        json.dump(fw_more, f)
    gen = [sys.executable, os.path.join(ROOT, 'scripts', 'changelog_md.py')]
    env = dict(os.environ, ABW_ROOT=tmp)
    before = subprocess.run(gen + ['--check'], env=env, capture_output=True, text=True).returncode
    subprocess.run(gen, env=env, capture_output=True, text=True)
    after = subprocess.run(gen + ['--check'], env=env, capture_output=True, text=True).returncode
    text = open(os.path.join(tmp, 'docs', 'CHANGELOG.md')).read()
    good = before == 1 and after == 0 and text.index('A new entry that the document does not have yet.') < text.index('## 2026-11-')
    report('the generator rewrites docs/CHANGELOG.md from the array, newest first', good, None, after, text[:300])
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print(f'{len(failures)} failed' if failures else 'all checker tests passed')
sys.exit(1 if failures else 0)
