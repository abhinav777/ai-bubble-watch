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
        for name, obj in dict({BRIEF: BRIEF_TEXT, 'cds.json': NO_CDS}, **files).items():
            if isinstance(obj, str):  # a text file, addressed from the repository root
                with open(os.path.join(tmp, name), 'w') as f:
                    f.write(obj)
                continue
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
BRIEF = os.path.join('briefs', DAY + '.md')
BRIEF_TEXT = '## AI Bubble Check\n\n## Evidence against deflation\nNone found. Searched: supplier results, capex guidance.\n'
NO_CDS = {'fetched': DAY, 'rate': 0.046, 'rate_fitted': '2026-12-04', 'days': []}  # an empty trade record: the real data/cds.json changes daily, so no case leans on it
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import validate as V  # noqa: E402  (only for the base row: the cases below state their own expectations)
HOLIDAYS = set(load('framework.json').get('market_holidays', []))
STAGE3 = ('D1', 'D3', 'B3', 'G2', 'G3', 'G4')


def sessions_between(a, b):
    x, end, n = datetime.date.fromisoformat(a), datetime.date.fromisoformat(b), 0
    while x < end:
        x += datetime.timedelta(days=1)
        n += x.weekday() < 5 and x.isoformat() not in HOLIDAYS
    return n


def sessions_back(n):
    """The date n trading days before the synthetic row."""
    x = datetime.date.fromisoformat(DAY)
    while n:
        x -= datetime.timedelta(days=1)
        n -= x.weekday() < 5 and x.isoformat() not in HOLIDAYS
    return x.isoformat()


def restage(row):
    """Stage and stress flags as the Dec 11 rule gives them for the row's colors."""
    c = lambda k: row['signals'][k]['c']  # noqa: E731
    fresh = lambda k: c(k) == 'R' and not row['signals'][k].get('stale')  # noqa: E731
    s = 1 if any(fresh(k) for k in row['signals'] if k[0] == 'A') else 0
    s = 2 if any(fresh(k) for k in ('D2', 'E4', 'G1')) else s
    three = sum(1 for k in STAGE3 if fresh(k)) >= 2
    paused = len({str(p.get('company')).lower() for p in row.get('pauses') or [] if isinstance(p, dict)})
    four = fresh('B1') or (fresh('B2') and fresh('B4')) or (fresh('B2') and paused >= 2)
    row.update(stage=4 if four else 3 if three else s,
               revenue_stress=not three and any(c(k) == 'R' for k in STAGE3),
               capex_stress=not four and (c('B2') == 'R' or c('B4') == 'R'),
               credit_stress=any(c(k) == 'R' for k in ('C1', 'C4', 'C5')))


def paint(row, runs, **colors):
    """Give signals these colors on opened sources, then make the changed list, counts, stage and flags follow."""
    prev = runs[-2]['signals']
    for k, c in colors.items():
        row['signals'][k].update(c=c, basis='opened')
    row['changed'] = [{'signal': k, 'from': prev[k]['c'], 'to': s['c']} for k, s in row['signals'].items() if k[0] != 'F' and k in prev and prev[k]['c'] != s['c']]
    recount(row)
    restage(row)


def base(history=None, day=None):
    """Real history plus one clean synthetic row scored under the Dec 11 rules.

    The row starts as a copy of the latest real row, so every field the checker derives is derived again here:
    a copy is only clean by luck. Whatever the real row carried (stale marks, a cut, a level one close short of
    moving, a red in pillar G), the synthetic row has to stand on its own."""
    runs, events = copy.deepcopy(history) if history is not None else load('runs.json'), load('events.json')
    day = day or DAY
    for h in runs:  # the cases bring their own trade record, which does not hold the real rows' days: here a real reading from it becomes a provider's print
        if isinstance(h.get('signals'), dict) and (h['signals'].get('C1') or {}).get('provider') == V.CDS_PROVIDER:
            h['signals']['C1']['provider'] = 'Markit'
    last = runs[-1]
    row = copy.deepcopy(last)
    row.update(date=day, close_date=day, as_of='close', changed=[])
    row.pop('read_parts', None)                    # no cut to start with; cases add one
    for s in row['signals'].values():
        s['basis'] = 'none' if s['c'] == 'N' else 'opened'
        s['as_of'] = day
        s.pop('stale', None)                       # every reading is observed today
    five_back = (runs + [row])[len(runs) - 5]
    row['trackers'] = copy.deepcopy(five_back.get('trackers') or {})
    row['trackers'].pop('boomorbubble', None)      # retired by its publisher: rows from Dec 11 leave it out
    for t in row['trackers'].values():
        t['carried'] = False
    row['brief'] = os.path.join('briefs', day + '.md')
    row['pauses'] = []
    if row['signals']['C1']['c'] != 'N':            # every reading is fresh, and a fresh Oracle CDS print names its data provider:
        row['signals']['C1']['provider'] = 'Markit'  # never the real row's 'DTCC trades', which would need today's day in the trade record
    want = {}
    # level signals: the same number two closes running gives that number's band, even where the real row was one close short
    for k, (key, fn, lo, hi) in V.LEVELS.items():
        v = last['market'].get(key)
        if isinstance(v, (int, float)) and row['signals'][k]['c'] in V.SEV and min(abs(fn(v) - lo), abs(fn(v) - hi)) >= 0.05:
            want[k] = V.COL[V.band(fn(v), lo, hi)]
    pr = last['market'].get('e2_ratio')
    ratio = pr if isinstance(pr, (int, float)) else 1.1  # the same band two rows running, so the two-close rule gives that band
    row['market']['e2_ratio'] = ratio
    want['E2'] = V.COL[V.band(ratio, 1.5, 3)]
    # E3: the trackers repeat the row five back, so none is deteriorating; fewer than two readable means Not scored
    readable = sum(isinstance((row['trackers'].get(name) or {}).get(key), (int, float)) for name, key, _ in V.TRACKERS)
    want['E3'] = 'G' if readable >= 2 else 'N'
    want['A6'] = V.a6_color(runs + [row], last['signals']['A6']['c'], sessions_between) or row['signals']['A6']['c']
    for k, c in want.items():
        if row['signals'][k]['c'] != c:
            row['signals'][k].update(c=c, basis='none' if c == 'N' else 'opened')
    row['changed'] = [{'signal': k, 'from': last['signals'][k]['c'], 'to': x['c']} for k, x in row['signals'].items()
                      if k[0] != 'F' and k in last['signals'] and last['signals'][k]['c'] != x['c']]
    # the daily check that writes a row also marks the alerts logged since the row before it
    for e in events:
        if isinstance(e.get('date'), str) and last['date'] < e['date'] <= day:
            e.setdefault('h', 'A headline')
            e.setdefault('dir', 'neutral')
    recount(row)
    restage(row)
    return runs + [row], events


def recount(row):
    """Everything that follows from the colors alone: the counts, the amplifier (pillar F) and the circularity level (pillar G)."""
    of = lambda letters: [s['c'] for k, s in row['signals'].items() if k[0] in letters]  # noqa: E731
    ae, f, g = of('ABCDE'), of('F'), of('G')
    row.update(reds=ae.count('R'), yellows=ae.count('Y'), greens=ae.count('G'))
    if f:
        row['amplifier'] = 'HIGH' if f.count('R') >= 2 else 'MEDIUM' if f.count('R') == 1 or f.count('Y') >= 2 else 'LOW'
    if g:
        row['circularity'] = 'BREAKING' if 'R' in g else 'HIGH' if g.count('Y') >= 2 else 'LOW'


def report(name, ok, expect, code, out):
    print(('ok   ' if ok else 'FAIL ') + name)
    if not ok:
        failures.append(name)
        print('     expected ' + (repr(expect) if expect else 'a clean pass') + ', got exit ' + str(code))
        print('     ' + '\n     '.join(l for l in out.splitlines() if l.startswith(('ERROR', 'REFUSED')))[:1500])


def case(name, expect, mutate, also=(), absent=(), side=None, brief=None, cds=None):
    """expect: text of the ERROR the checker must print, or None for a pass. also / absent: text that must / must not be printed.
    side: a function that edits the default layout's side file of reads before the check."""
    runs, events = base()
    mutate(runs[-1], runs, events)
    files = {'runs.json': runs, 'events.json': events}
    if brief is not None:
        files[BRIEF] = brief
    if cds is not None:
        files[os.path.join('data', 'cds.json') if isinstance(cds, str) else 'cds.json'] = cds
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


# ---- the synthetic row must not lean on the latest real row. Each recent real row takes a turn as "the latest";
#      a failure here means base() copied something it should have derived, and tomorrow's real row could break every case above.
FULL = load('runs.json')
for cut in range(len(FULL) - 1, max(len(FULL) - 11, 5), -1):
    if FULL[cut - 1]['date'] < '2026-12-10':   # the row after it would predate the Dec 11 rules
        break
    then_day = next_trading_day(FULL[cut - 1]['date'])
    runs_then, events_then = base(FULL[:cut], then_day)
    code_then, out_then = run({'runs.json': runs_then, 'events.json': events_then, os.path.join('briefs', then_day + '.md'): BRIEF_TEXT})
    report('the synthetic row stands on the history as of ' + FULL[cut - 1]['date'], code_then == 0, None, code_then, out_then)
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


# ---- the Dec 11 revision: breadth for Stages 3 and 4, age limits, A6 on five sessions, E2 on two closes, the counter-evidence section
CALM = dict(B1='G', B2='G', B4='G', D1='Y', D3='G', B3='G', G2='Y', G3='Y', G4='Y')  # nothing red in the Stage 3 and 4 tests


def expect_row(**want):
    def check(row):
        bad = {k: row.get(k) for k, v in want.items() if row.get(k) != v}
        assert not bad, 'the test itself is wrong: %s, wanted %s' % (bad, want)
    return check


def painted(then=None, **colors):
    def m(row, runs, events):
        paint(row, runs, **dict(CALM, **colors))
        if then:
            then(row)
    return m


def aged(k, sessions, mark):
    """Give signal k an observation `sessions` trading days old, with or without the stale mark."""
    def m(row):
        row['signals'][k]['as_of'] = sessions_back(sessions)
        row['signals'][k].pop('stale', None)
        if mark:
            row['signals'][k]['stale'] = True
        restage(row)
    return m


case('one revenue red is stress, not Stage 3', None, painted(D1='R', then=expect_row(revenue_stress=True, capex_stress=False)))
case('one revenue red scored as Stage 3', 'but the colors give Stage', painted(D1='R', then=lambda row: row.update(stage=3)))
case('two revenue reds make Stage 3', None, painted(D1='R', D3='R', then=expect_row(stage=3, revenue_stress=False)))
case('a revenue-stress flag the colors do not give', 'revenue_stress is True but the colors give false',
     painted(D1='R', D3='R', then=lambda row: row.update(revenue_stress=True)))
case('one paused project is stress, not Stage 4', None, painted(B2='R', then=expect_row(capex_stress=True)))
case('one paused project scored as Stage 4', 'but the colors give Stage', painted(B2='R', then=lambda row: row.update(stage=4)))
case('a pause with falling supply-chain orders makes Stage 4', None, painted(B2='R', B4='R', then=expect_row(stage=4, capex_stress=False)))
case('a hyperscaler cut alone makes Stage 4', None, painted(B1='R', then=expect_row(stage=4)))
case('a row without the stress flags', "missing 'capex_stress'", lambda row, *_: row.pop('capex_stress'))


def pause(company, sessions_ago, **more):
    return dict({'company': company, 'date': sessions_back(sessions_ago), 'url': 'https://example.com/' + company.lower()}, **more)


def paused(*entries, then=None, **colors):
    def after(row):
        row['pauses'] = list(entries)
        restage(row)
        if then:
            then(row)
    return painted(then=after, **dict({'B2': 'R'}, **colors))


case('pauses at two top-tier companies inside the window make Stage 4', None, paused(pause('Nscale', 1), pause('CoreWeave', 20), then=expect_row(stage=4, capex_stress=False)))
case('one listed pause is stress, not Stage 4', None, paused(pause('Nscale', 1), then=expect_row(capex_stress=True)))
case('two listed pauses scored below Stage 4', 'but the colors give Stage 4', paused(pause('Nscale', 1), pause('CoreWeave', 3), then=lambda row: row.update(stage=1, capex_stress=True)))
case('a pause that has left the 20-day window', 'is more than 20 trading days old', paused(pause('Nscale', 1), pause('CoreWeave', 21)))
case('the same company listed twice does not make two', 'pauses lists nscale twice', paused(pause('Nscale', 1), pause('nscale', 2)))
case('a pause listed while B2 is not red', 'but B2 is G', paused(pause('Nscale', 1), B2='G'))
case('a pause without its source', 'needs a company, the date its pause was confirmed', paused(pause('Nscale', 1, url='')))
case('a pauses field that is not a list', "'pauses' must be a list", lambda row, *_: row.update(pauses='Nscale'))
case('a row without the pauses list', "missing 'pauses'", lambda row, *_: row.pop('pauses'))
case('a reading past its age limit without the mark', "age limit 10: 'stale' must be true", painted(then=aged('C2', 11, False)))
case('a reading past its age limit with the mark passes', None, painted(then=aged('C2', 11, True)))
case('a reading at its age limit is not stale', "'stale' must be absent or false", painted(then=aged('C2', 10, True)))
case('a reading that holds until reversed never ages out', "'stale' must be absent or false", painted(B2='R', then=aged('B2', 200, True)))
case('an old red does not count toward a stage but keeps its flag', None,
     painted(D3='R', B3='R', then=lambda row: (aged('B3', 80, True)(row), expect_row(stage=row['stage'], revenue_stress=True)(row), expect_row(stage=min(row['stage'], 2))(row))))
case('an old red counted toward Stage 3', 'but the colors give Stage',
     painted(D3='R', B3='R', then=lambda row: (aged('B3', 80, True)(row), row.update(stage=3, revenue_stress=False))))
case('a fresh Oracle CDS print without its data provider', 'must name its data provider', lambda row, *_: row['signals']['C1'].pop('provider'))
case('a stale Oracle CDS print needs no provider', None, painted(then=lambda row: (aged('C1', 11, True)(row), row['signals']['C1'].pop('provider'))))
case('a stale Oracle CDS print may keep the provider of its last print', None, painted(then=aged('C1', 11, True)))
case('a provider on a signal other than C1', "'provider' belongs to C1 only", lambda row, *_: row['signals']['C3'].update(provider='FRED'))
case('a provider that is not a name', "'provider' must be the name of the data provider", lambda row, *_: row['signals']['C1'].update(provider=''))


def trade_record(*days):
    """What scripts/cds.py stores: (trading days before the synthetic row, median in bp, number of five-year trades) for each day."""
    out = []
    for back, bp, n in days:
        d = sessions_back(back)
        x = {'date': d, 'maturity': '2031-12-20', 'trades': n, 'rows': 1000, 'oracle_rows': 20,
             'file': 'https://kgc0418-tdw-data-0.s3.amazonaws.com/sec/eod/SEC_CUMULATIVE_CREDITS_%s.zip' % d.replace('-', '_')}
        if n:
            x.update(low=bp - 4, median=bp, high=bp + 6, last=bp + 1, last_time='20:32', stated=[], rate=0.046)
        out.append(x)
    return dict(NO_CDS, days=sorted(out, key=lambda x: x['date']))


def oracle(back, color='R', provider='DTCC trades'):
    """C1 in this color, observed `back` trading days before the row, from this provider."""
    def m(row, runs, events):
        paint(row, runs, **dict(CALM, C1=color))
        row['signals']['C1'].update(as_of=sessions_back(back), provider=provider)
        restage(row)
    return m


def broken(record, **fields):
    record['days'][-1].update(fields)
    return record


case('Oracle CDS scored from the trade record', None, oracle(1), cds=trade_record((2, 394, 5), (1, 384, 8)))
case('a trade-record reading on a day the record does not hold', 'has no day', oracle(0), cds=trade_record((2, 394, 5), (1, 384, 8)))
case('a trade-record reading on a day with too few trades', 'or more five-year trades', oracle(1), cds=trade_record((2, 394, 5), (1, 384, 2)))
case('a thin newest day does not bind the row', None, oracle(2), cds=trade_record((2, 394, 5), (1, 300, 2)))
case('a trade-record reading scored outside its band', 'which is R under the bands', oracle(1, 'Y'), cds=trade_record((1, 384, 8)))
case('a yellow level scored yellow', None, oracle(1, 'Y'), cds=trade_record((1, 190, 8)))
case('a yellow level scored red', 'which is Y under the bands', oracle(1, 'R'), cds=trade_record((1, 190, 8)))
case('near the red line the level may stay yellow', None, oracle(1, 'Y'), cds=trade_record((1, 256, 8)))
case('near the red line the level may be red', None, oracle(1, 'R'), cds=trade_record((1, 256, 8)))
case('near the red line the level is not green', 'which is R/Y under the bands', oracle(1, 'G'), cds=trade_record((1, 256, 8)))
case('near the green line the level may stay green', None, oracle(1, 'G'), cds=trade_record((1, 157, 8)))
case('clear of both lines by more than 10bp only one color stands', 'which is Y under the bands', oracle(1, 'G'), cds=trade_record((1, 161, 8)))
case('an older trade-record day while the record holds a newer one', 'holds a newer one', oracle(3), cds=trade_record((3, 394, 5), (1, 384, 8)))
case('an older provider print while the record holds a newer reading', 'holds a newer one', oracle(3, provider='Markit'), cds=trade_record((3, 394, 5), (1, 384, 8)))
case('a stale print while the record holds a fresh reading', 'holds a newer one', painted(then=aged('C1', 11, True)), cds=trade_record((1, 384, 8)))
case('a provider print on the day of the newest reading stands', None, oracle(1, provider='Markit'), cds=trade_record((1, 384, 8)))
case('a provider print dated after the newest reading stands', None, oracle(0, provider='Markit'), cds=trade_record((2, 394, 5)))
case('a stale trade-record reading keeps its mark and its provider', None, lambda row, runs, events: (oracle(11)(row, runs, events), aged('C1', 11, True)(row)),
     cds=trade_record((11, 394, 5)))
case('a trade record edited by hand', 'cds.json: the entry for', oracle(1), cds=broken(trade_record((1, 384, 8)), median=500))
case('a trade record whose file is not DTCC\'s daily file', 'cds.json: the entry for', oracle(1), cds=broken(trade_record((1, 384, 8)), file='https://example.com/x.zip'))
case('a trade record out of date order', 'cds.json: the entry for', oracle(1), cds=dict(NO_CDS, days=trade_record((2, 394, 5), (1, 384, 8))['days'][::-1]))
case('a trade record that is not JSON', 'cds.json: not valid JSON', lambda row, *_: None, cds='{"fetched": ')
case('a brief without the counter-evidence section', "has no '## Evidence against deflation' section", lambda row, *_: None, brief='## AI Bubble Check\n')


def a6_wrong(row, runs, events):
    want = V.a6_color(runs, runs[-2]['signals']['A6']['c'], sessions_between)
    assert want, 'the stored closes do not settle A6, so this case proves nothing'
    paint(row, runs, A6='G' if want != 'G' else 'R')


case('an A6 color that ignores the stored closes', 'A6: the stored NVDA and SOX closes', a6_wrong)


def a6_window():
    """The rule itself, on made-up closes: (date, NVDA, SOX), one row a session."""
    days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']
    def color(nvda, prev, sox=None):
        rows = [{'close_date': d, 'market': {'nvda': n, 'sox': s}} for d, n, s in zip(days, nvda, sox or [100] * len(nvda))]
        return V.a6_color(rows, prev, sessions_between)
    flat = [100, 100, 100, 100, 100, 100]
    return [('no rout day in five sessions is green, whatever came before', color(flat, 'R'), 'G'),
            ('one 5% day is yellow', color([100, 100, 100, 100, 100, 94], 'G'), 'Y'),
            ('two 5% days are red', color([100, 94, 94, 94, 88, 88], 'G'), 'R'),
            ('one 10% day is red', color([100, 100, 100, 100, 100, 89], 'G'), 'R'),
            ('an 8% day in the index is red', color(flat, 'G', sox=[100, 100, 100, 100, 100, 91.5]), 'R'),
            ('red holds while one rout day is still in the window', color([100, 94, 94, 94, 94, 94], 'R'), 'R'),
            ('yellow after green needs no hold', color([100, 94, 94, 94, 94, 94], 'G'), 'Y'),
            ('a rout day six sessions back has left the window', color([100, 94, 94, 94, 94, 94, 94], 'R'), 'G'),
            ('a missing session leaves it undecided', V.a6_color([{'close_date': d, 'market': {'nvda': 100, 'sox': 100}} for d in days[:3] + days[4:]], 'G', sessions_between), None),
            ('fewer than six closes leave it undecided', color([100, 100, 100], 'G'), None)]


for name, got, want in a6_window():
    report('A6: ' + name, got == want, want, 0, 'got %r' % (got,))


def e2_two_closes(agree):
    """Today's ratio sits in a different band from the previous row's: the color may move only as the two-close rule says."""
    def m(row, runs, events):
        prev = runs[-2]
        pc = prev['signals']['E2']['c']
        assert pc in V.SEV, 'the previous row has no E2 color, so this case proves nothing'
        if not isinstance(prev['market'].get('e2_ratio'), (int, float)):
            prev['market']['e2_ratio'] = {'G': 1.0, 'Y': 2.0, 'R': 4.0}[pc]
        b1 = V.band(prev['market']['e2_ratio'], 1.5, 3)
        today = 2.0 if b1 == 0 else 1.0
        b0 = V.band(today, 1.5, 3)
        want = V.COL[max(min(b0, b1), min(V.SEV[pc], max(b0, b1)))]
        wrong = next(c for c in 'GYR' if c != want)
        row['market']['e2_ratio'] = today
        paint(row, runs, E2=want if agree else wrong)
    return m


case('E2 after one reading in a new band keeps to the two-close rule', None, e2_two_closes(True))
case('E2 moved on a single reading', 'in the previous row, previous color', e2_two_closes(False))
case('an amplifier the macro pillar does not give', 'amplifier is',
     lambda row, *_: row.update(amplifier='LOW' if row['amplifier'] != 'LOW' else 'HIGH'))
case('a VIX color that ignores the stored VIX', 'expected',
     lambda row, *_: (row['market'].update(vix=12.0), row['signals']['A5'].update(c='R'), recount(row)))
case('an E2 color that ignores its ratio', 'E2: ratio',
     lambda row, runs, _e: (runs[-2]['market'].pop('e2_ratio', None), row['signals']['E2'].update(c='G'), paint(row, runs), row['market'].update(e2_ratio=4.2)))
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
    day = max(reads)                               # the newest day the side file holds; the latest row may carry its own cut instead
    reads[day]['happened'][0]['t'] += ' Unprecedented.'


def renumber(reads):
    day = max(reads)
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
