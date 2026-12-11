#!/usr/bin/env python3
"""Checks the published data before it goes out. Standard library only.

Run from the repository root:  python3 scripts/validate.py
Exit code 1 if any ERROR is printed. WARN lines describe older rows that were
scored before a rule existed; they are reported, not enforced.

What it does not do: it cannot tell whether a reading is true. It checks that
every row is complete, that everything computable from the stored colors and
numbers was computed correctly, and that the evidence rule was followed.
"""
import datetime
import json
import os
import re
import sys

ROOT = os.environ.get('ABW_ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # ABW_ROOT is for the tests
STRICT_FROM = '2026-12-11'      # rows and events dated on or after this follow the Dec 11 rules
STAGE_RULES_FROM = '2026-11-11'  # stage rule in its current form
HYSTERESIS_FROM = '2026-11-09'   # first row whose previous row was also scored under the Nov 6 rules
ALL34_FROM = '2026-11-06'
G_FROM = '2026-09-25'

errors, warns = [], []
stats = {'rows': 0, 'levels': 0}


def err(msg):
    errors.append(msg)


def warn(msg):
    warns.append(msg)


def load(name):
    path = os.path.join(ROOT, 'data', name)
    try:
        with open(path) as f:
            return json.load(f)
    except Exception as e:  # noqa: BLE001
        err(f'{name}: cannot be read as JSON ({e})')
        return None


def is_date(s):
    try:
        return isinstance(s, str) and datetime.date.fromisoformat(s).isoformat() == s
    except ValueError:
        return False


def ok_url(u):
    """Empty, an http(s) address, or a file of this repository under briefs/ or docs/."""
    if u is None or u == '':
        return True
    if not isinstance(u, str):
        return False
    if re.match(r'^https?://[^\s<>"]+$', u):
        return True
    return re.match(r'^(briefs|docs)/[A-Za-z0-9._-]+$', u) is not None and os.path.exists(os.path.join(ROOT, u))


SEV = {'G': 0, 'Y': 1, 'R': 2}
COL = 'GYR'


def band(value, lo, hi):
    """Severity 0/1/2 for a level where < lo is green, lo..hi yellow, > hi red."""
    return 0 if value < lo else (2 if value > hi else 1)


# id -> (market key, transform, yellow-from, red-above)
LEVELS = {
    'A1': ('nvda_dd', abs, 15, 25),
    'A2': ('sox_dd', abs, 10, 20),
    'A3': ('ndx_dd', abs, 10, 20),
    'A5': ('vix', float, 20, 30),
    'F1': ('tnx', float, 4.5, 5.25),
    'F2': ('move', float, 100, 130),
}
TRACKERS = (('aibubble_watch', 'v', 3), ('aibubblemonitor', 'v', 3), ('polymarket_burst', 'v2027', 10))


def mech_stage(sig):
    c = lambda k: sig.get(k, {}).get('c')  # noqa: E731
    red = lambda *ks: any(c(k) == 'R' for k in ks)  # noqa: E731
    s = 0
    if any(c(k) == 'R' for k in sig if k[0] == 'A'):
        s = 1
    if red('D2', 'E4', 'G1'):
        s = 2
    if red('D1', 'D3', 'B3', 'G2', 'G3', 'G4'):
        s = 3
    if red('B1', 'B2'):
        s = 4
    return s


def main():
    fw = load('framework.json')
    runs = load('runs.json')
    events = load('events.json')
    concerns = load('concerns.json')
    status = load('status.json')
    if errors:
        return

    # ---------------------------------------------------------------- framework
    ids = [s['id'] for p in fw.get('pillars', []) for s in p.get('signals', [])]
    if len(ids) != 34 or len(set(ids)) != 34:
        err(f'framework.json: expected 34 unique signals, found {len(ids)}')
    ae = [i for i in ids if i[0] in 'ABCDE']
    if len(ae) != 25:
        err(f'framework.json: expected 25 signals in pillars A to E, found {len(ae)}')
    for s in (x for p in fw.get('pillars', []) for x in p.get('signals', [])):
        for k in ('id', 'name', 'g', 'y', 'r'):
            if not isinstance(s.get(k), str) or not s[k]:
                err(f"framework.json: signal {s.get('id')} lacks '{k}'")
    holidays = fw.get('market_holidays', [])
    if not isinstance(holidays, list) or not all(is_date(h) for h in holidays):
        err('framework.json: market_holidays must be a list of YYYY-MM-DD dates')
        holidays = []
    for rc in fw.get('rule_changes', []):
        if not is_date(rc.get('date')) or not rc.get('t'):
            err(f'framework.json: bad rule_changes entry {rc}')
    for c in fw.get('changelog', []):
        if not is_date(c.get('date')) or not c.get('t'):
            err(f'framework.json: bad changelog entry dated {c.get("date")}')

    def trading_day(d):
        return datetime.date.fromisoformat(d).weekday() < 5 and d not in holidays

    # --------------------------------------------------------------------- runs
    if not isinstance(runs, list) or not runs:
        err('runs.json: must be a non-empty list')
        runs = []
    dates = [r.get('date') for r in runs]
    if dates != sorted(dates) or len(set(dates)) != len(dates):
        err('runs.json: rows must be in date order with no date repeated')
    seen_close = {}
    for n, r in enumerate(runs):
        d = r.get('date')
        tag = f'runs.json {d}'
        if not is_date(d):
            err(f'runs.json row {n}: bad date {d!r}')
            continue
        strict = d >= STRICT_FROM
        stats['rows'] += 1
        prev = runs[n - 1] if n else None
        sig = r.get('signals')
        if not isinstance(sig, dict):
            err(f'{tag}: no signals object')
            continue
        need = ['as_of', 'stage', 'reds', 'yellows', 'greens', 'amplifier', 'read', 'changed', 'market']
        if d >= ALL34_FROM:
            need += ['close_date', 'stage_label', 'circularity', 'trackers', 'top', 'sources', 'brief', 'credit_stress']
        for k in need:
            if k not in r:
                err(f"{tag}: missing '{k}'")
        if r.get('as_of') not in ('close', 'open'):
            err(f"{tag}: as_of must be 'close' or 'open'")
        for k in ('stage', 'reds', 'yellows', 'greens'):
            if not isinstance(r.get(k), int) or isinstance(r.get(k), bool):
                err(f"{tag}: '{k}' must be a whole number")
        cd = r.get('close_date')
        if cd is not None:
            if not is_date(cd) or cd > d:
                err(f'{tag}: close_date {cd!r} must be a date on or before the row date')
            elif not trading_day(cd):
                err(f'{tag}: close_date {cd} is not a US trading day')
            elif r.get('as_of') == 'close':
                if cd in seen_close:
                    (err if d >= ALL34_FROM else warn)(f'{tag}: scores the {cd} close, which the {seen_close[cd]} row already scored')
                seen_close[cd] = d
        if r.get('brief') and not os.path.exists(os.path.join(ROOT, r['brief'])):
            err(f"{tag}: brief file {r['brief']} does not exist")

        # which signals this row must carry
        if d >= ALL34_FROM:
            want = set(ids)
        elif d >= G_FROM:
            want = set(ids) - {'B5'}
        else:
            want = {i for i in ids if i[0] != 'G'} - {'B5'}
        missing, extra = sorted(want - set(sig)), sorted(set(sig) - set(ids))
        if missing:
            err(f'{tag}: missing signals {missing}')
        if extra:
            err(f'{tag}: unknown signals {extra}')
        for k, s in sig.items():
            c = s.get('c') if isinstance(s, dict) else None
            if c not in ('R', 'Y', 'G', 'N'):
                err(f'{tag} {k}: color must be R, Y, G or N')
                continue
            if c == 'N' and not (k[0] == 'G' or (strict and k in ('E2', 'E3'))):
                err(f'{tag} {k}: Not scored is allowed only in pillar G, and for E2 and E3 from {STRICT_FROM}')
            if not isinstance(s.get('v'), str) or not s['v'].strip():
                err(f'{tag} {k}: empty reading')
            if strict:
                b = s.get('basis')
                if b not in ('opened', 'carried', 'snippet', 'none'):
                    err(f"{tag} {k}: basis must be opened, carried, snippet or none (found {b!r})")
                if (c == 'N') != (b == 'none'):
                    err(f"{tag} {k}: basis 'none' goes with color N and only with it")
                if not is_date(s.get('as_of')) or s['as_of'] > d:
                    err(f'{tag} {k}: as_of must be the observation date, on or before {d}')
                if prev and k in prev.get('signals', {}) and prev['signals'][k].get('c') != c and b != 'opened' and c != 'N':
                    err(f"{tag} {k}: color changed {prev['signals'][k].get('c')} to {c} on basis {b!r}; only an opened source may change a color")

        col = lambda k: sig.get(k, {}).get('c')  # noqa: E731
        cnt = {x: sum(1 for k in sig if k[0] in 'ABCDE' and col(k) == x) for x in 'RYGN'}
        if (cnt['R'], cnt['Y'], cnt['G']) != (r.get('reds'), r.get('yellows'), r.get('greens')):
            err(f"{tag}: counts say {r.get('reds')} red, {r.get('yellows')} yellow, {r.get('greens')} green but pillars A to E hold {cnt['R']}, {cnt['Y']}, {cnt['G']}")

        f = [col(k) for k in sig if k[0] == 'F']
        if f:
            fr, fy = f.count('R'), f.count('Y')
            amp = 'HIGH' if fr >= 2 else ('MEDIUM' if fr == 1 or fy >= 2 else 'LOW')
            if r.get('amplifier') != amp:
                (err if d >= ALL34_FROM else warn)(f"{tag}: amplifier is {r.get('amplifier')} but pillar F ({fr} red, {fy} yellow) gives {amp}")
        g = [col(k) for k in sig if k[0] == 'G']
        if g:
            circ = 'BREAKING' if 'R' in g else ('HIGH' if g.count('Y') >= 2 else 'LOW')
            if r.get('circularity') != circ:
                (err if d >= ALL34_FROM else warn)(f"{tag}: circularity is {r.get('circularity')} but pillar G gives {circ}")

        if d >= STAGE_RULES_FROM:
            ms = mech_stage(sig)
            c_reds = sum(1 for k in ('C1', 'C3', 'C4', 'C5') if col(k) == 'R')
            if r.get('stage') == 5:
                if c_reds < 2 and col('C3') != 'R' and col('C5') != 'R':
                    err(f'{tag}: Stage 5 needs two credit reds, C3 red or C5 red')
            elif r.get('stage') != ms:
                err(f"{tag}: stage is {r.get('stage')} but the colors give Stage {ms}")
            cs = r.get('stage') != 5 and any(col(k) == 'R' for k in ('C1', 'C4', 'C5'))
            if bool(r.get('credit_stress')) != cs:
                (err if strict else warn)(f"{tag}: credit_stress is {r.get('credit_stress')} but C1, C4, C5 and the stage give {cs}")

        # the 'changed' list against the previous row (pillar F was listed until the Nov 6 revision)
        if prev and isinstance(r.get('changed'), list):
            real = {(k, prev['signals'][k].get('c'), col(k)) for k in sig
                    if (k[0] != 'F' or d < ALL34_FROM) and k in prev.get('signals', {}) and prev['signals'][k].get('c') != col(k)}
            said = {(c.get('signal'), c.get('from'), c.get('to')) for c in r['changed'] if isinstance(c, dict)}
            if real != said:
                (err if strict else warn)(f"{tag}: 'changed' lists {sorted(said)} but the colors moved {sorted(real)}")

        # level signals against the stored numbers, with two-close hysteresis
        m = r.get('market') or {}
        pm = (prev or {}).get('market') or {}
        if prev and d >= HYSTERESIS_FROM:
            for k, (key, fn, lo, hi) in LEVELS.items():
                v, pv, pc = m.get(key), pm.get(key), prev.get('signals', {}).get(k, {}).get('c')
                if not isinstance(v, (int, float)) or not isinstance(pv, (int, float)) or pc not in SEV or col(k) not in SEV:
                    continue
                v, pv = fn(v), fn(pv)
                if min(abs(v - lo), abs(v - hi), abs(pv - lo), abs(pv - hi)) < 0.05:
                    continue  # on the line: rounding decides, do not second-guess
                stats['levels'] += 1
                b0, b1 = band(v, lo, hi), band(pv, lo, hi)
                want_c = COL[max(min(b0, b1), min(SEV[pc], max(b0, b1)))]
                if col(k) != want_c:
                    (err if strict else warn)(f"{tag} {k}: {key} {m.get(key)} today and {pm.get(key)} at the previous close, previous color {pc}: expected {want_c}, row has {col(k)}")

        if strict:
            ratio = m.get('e2_ratio')
            if col('E2') == 'N':
                if ratio is not None:
                    err(f'{tag} E2: Not scored, so market.e2_ratio must be null')
            elif not isinstance(ratio, (int, float)):
                err(f'{tag} E2: market.e2_ratio is required when E2 is scored')
            elif col('E2') != COL[band(ratio, 1.5, 3)]:
                err(f"{tag} E2: ratio {ratio} gives {COL[band(ratio, 1.5, 3)]}, row has {col('E2')}")
            if n >= 5:
                t, t5 = r.get('trackers') or {}, runs[n - 5].get('trackers') or {}
                read = worse = 0
                for name, key, noise in TRACKERS:
                    a, b = t.get(name) or {}, t5.get(name) or {}
                    if isinstance(a.get(key), (int, float)) and not a.get('carried') and isinstance(b.get(key), (int, float)):
                        read += 1
                        worse += a[key] - b[key] > noise
                want_c = 'N' if read < 2 else ('R' if worse == 3 else 'Y' if worse == 2 else 'G')
                if col('E3') != want_c:
                    err(f"{tag} E3: {read} trackers read, {worse} deteriorating against the {runs[n - 5]['date']} row: expected {want_c}, row has {col('E3')}")

        for i, tp in enumerate(r.get('top') or []):
            if not isinstance(tp, dict) or not ok_url(tp.get('url')):
                err(f'{tag}: top[{i}] has a link that is neither http(s) nor a file under briefs/ or docs/')
        if not ok_url(r.get('run_url')):
            err(f'{tag}: run_url is not an http(s) address')

    # ------------------------------------------------------------------- events
    for n, e in enumerate(events if isinstance(events, list) else []):
        tag = f"events.json #{n} ({e.get('date')})"
        if not is_date(e.get('date')):
            err(f'{tag}: bad date')
            continue
        if e.get('type') not in ('hard', 'opinion', 'framework', 'overnight'):
            err(f"{tag}: unknown type {e.get('type')!r}")
        if e.get('tier') not in (None, 'T1', 'T2', 'T3', 'T4', 'T5'):
            err(f"{tag}: unknown tier {e.get('tier')!r}")
        if not isinstance(e.get('t'), str) or not e['t'].strip():
            err(f'{tag}: empty text')
        if not ok_url(e.get('url')):
            err(f'{tag}: link is neither http(s) nor an existing file under briefs/ or docs/')
        bad = [s for s in (e.get('signals') or []) if s not in ids]
        if bad:
            warn(f'{tag}: unknown signal ids {bad}')
        if e['date'] >= STRICT_FROM and e.get('basis') not in ('opened', 'snippet'):
            err(f"{tag}: needs basis 'opened' or 'snippet'")
    if not isinstance(events, list):
        err('events.json: must be a list')

    # ----------------------------------------------------------------- concerns
    seen = set()
    for c in concerns if isinstance(concerns, list) else []:
        tag = f"concerns.json {c.get('id')}"
        if not re.match(r'^c\d+$', str(c.get('id'))) or c['id'] in seen:
            err(f'{tag}: id missing, malformed or repeated')
        seen.add(c.get('id'))
        if c.get('status') not in ('open', 'materialized', 'partly', 'did_not', 'expired'):
            err(f"{tag}: unknown status {c.get('status')!r}")
        if not is_date(c.get('opened')):
            err(f'{tag}: bad opened date')
        if not isinstance(c.get('concern'), str) or not c['concern'].strip():
            err(f'{tag}: empty concern')
        if c.get('status') != 'open' and not is_date(c.get('resolved')):
            err(f'{tag}: settled concerns need a resolved date')
        if c.get('status') == 'open' and c.get('resolved'):
            err(f'{tag}: open concern carries a resolved date')
        if not ok_url(c.get('url')):
            err(f'{tag}: link is neither http(s) nor an existing file under briefs/ or docs/')
        if 'backfilled' in c and c['backfilled'] is not True:
            err(f'{tag}: backfilled, when present, must be true')
    if not isinstance(concerns, list):
        err('concerns.json: must be a list')

    # ------------------------------------------------------------------- status
    if not isinstance(status, dict) or not isinstance(status.get('daily'), dict):
        err("status.json: needs a 'daily' object")
    else:
        for part in ('daily', 'overnight'):
            o = status.get(part)
            if o is not None and not re.match(r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$', str(o.get('last_run_utc'))):
                err(f'status.json: {part}.last_run_utc must look like 2026-12-11T23:05:00Z')


main()
for w in warns:
    print('WARN: ' + w)
for e in errors:
    print('ERROR: ' + e)
print(f"{stats['rows']} rows and {stats['levels']} level readings checked: {len(errors)} error(s), {len(warns)} warning(s)")
sys.exit(1 if errors else 0)
