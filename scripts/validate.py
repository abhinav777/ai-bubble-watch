#!/usr/bin/env python3
"""Checks the published data before it goes out. Standard library only.

Run from the repository root:  python3 scripts/validate.py
Exit code 1 if any ERROR is printed. WARN lines are reported, not enforced: they
describe older rows that were scored before a rule existed, or a day whose read or
events lack the dashboard's presentation fields (which must never hold up a score).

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
RETIRED_TRACKER = ('boomorbubble', '2026-12-11')   # its publisher retired it; rows from this date leave it out
CUT_FROM = '2026-12-11'         # from this date the daily check writes read_parts on its row and h and dir on its events
PAUSE_WINDOW = 20               # trading days in which two top-tier pauses make Stage 4
BREADTH_FROM = '2026-12-11'     # from this date: Stages 3 and 4 need breadth, readings have age limits, A6 and E2 are steadier
PROVIDER_FROM = '2026-12-15'    # from this date a C1 print inside its age limit names the data provider that produced it
CDS_FROM = '2026-12-15'         # from this date C1 is held to the trade record that scripts/cds.py stores in data/cds.json
CDS_PROVIDER = 'DTCC trades'    # C1's "provider" when its level is a day of that file
CDS_MIN_TRADES = 3              # a day with fewer five-year trades is stored but carries no reading
CDS_EDGE = 10                   # bp: this close to 150 or 250 the converted level cannot tell the two colors apart
STAGE_RULES_FROM = '2026-11-11'  # the stage rule as it stood until BREADTH_FROM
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
PARTS = ('happened', 'changes', 'against', 'net')
DIRS = ('toward', 'against', 'neutral')


def squash(s):
    return re.sub(r'[ \t\r\n]+', ' ', s).strip()


def parts_problem(read, rp):
    """None when read_parts is well formed and its points give back the read word for word, else what is wrong."""
    if not isinstance(rp, dict):
        return 'must be an object'
    extra = sorted(set(rp) - set(PARTS) - {'headline'})
    if extra:
        return f'unknown keys {extra}'
    h = rp.get('headline')
    if not isinstance(h, str) or not h.strip() or len(h) > 200 or '\n' in h:
        return 'headline must be one line of at most 200 characters'
    text, used = squash(read if isinstance(read, str) else ''), []
    for name in PARTS:
        pts = rp.get(name)
        if not isinstance(pts, list):
            return f"'{name}' must be a list of points (an empty list when there are none)"
        for p in pts:
            if not isinstance(p, dict) or not isinstance(p.get('k'), str) or not isinstance(p.get('t'), str):
                return f"every point in '{name}' needs a label 'k' and a text 't'"
            if not 1 <= len(p['k'].split()) <= 6 or len(p['k']) > 48:
                return f"label {p['k']!r} must be 1 to 6 words"
            t = squash(p['t'])
            start, hit = 0, None
            while t:
                i = text.find(t, start)
                if i < 0:
                    break
                if all(i + len(t) <= a or i >= b for a, b in used):
                    hit = i
                    break
                start = i + 1
            if hit is None:
                return f"the point {p['k']!r} is not in the read word for word: {t[:60]!r}"
            used.append((hit, hit + len(t)))
    if not rp['happened']:
        return "'happened' has no points"
    pos = 0
    for a, b in sorted(used):
        if text[pos:a].strip():
            return f'leaves out part of the read: {text[pos:a].strip()[:60]!r}'
        pos = b
    if text[pos:].strip():
        return f'leaves out part of the read: {text[pos:].strip()[:60]!r}'
    return None


def fingerprint(s):
    """The same fingerprint assets/v2-app.js computes for a read (see fp there)."""
    b, h = s.encode('utf-16-le'), 5381
    for i in range(0, len(b), 2):
        h = ((h * 33) ^ int.from_bytes(b[i:i + 2], 'little')) & 0xFFFFFFFF
    out = ''
    while True:
        h, d = divmod(h, 36)
        out = '0123456789abcdefghijklmnopqrstuvwxyz'[d] + out
        if not h:
            break
    return f'{len(b) // 2}:{out}'


def words(s):
    return re.findall(r'[a-z0-9]+(?:[.,][0-9]+)*%?', s.lower())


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


STAGE3 = ('D1', 'D3', 'B3', 'G2', 'G3', 'G4')


def staged(sig, stale, pauses=0):
    """Stage 0 to 4 and the stress flags under the Dec 11 rule. A red past its age limit does not count toward a stage,
    but it still sets its stress flag: an old red is shown as unconfirmed, not as gone."""
    c = lambda k: sig.get(k, {}).get('c')  # noqa: E731
    fresh = lambda k: c(k) == 'R' and k not in stale  # noqa: E731
    s = 0
    if any(fresh(k) for k in sig if k[0] == 'A'):
        s = 1
    if any(fresh(k) for k in ('D2', 'E4', 'G1')):
        s = 2
    three = sum(1 for k in STAGE3 if fresh(k)) >= 2
    if three:
        s = 3
    four = fresh('B1') or (fresh('B2') and fresh('B4')) or (fresh('B2') and pauses >= 2)  # pauses: companies in the row's list
    if four:
        s = 4
    return s, {'revenue_stress': not three and any(c(k) == 'R' for k in STAGE3),
               'capex_stress': not four and (c('B2') == 'R' or c('B4') == 'R')}


def read_cds():
    """{date: entry} from data/cds.json, the Oracle CDS trade record that scripts/cds.py writes; {} when the file is absent or broken."""
    path = os.path.join(ROOT, 'data', 'cds.json')
    if not os.path.exists(path):
        return {}
    hint = 'do not edit it by hand, run python3 scripts/cds.py --force'
    try:
        with open(path) as f:
            d = json.load(f)
    except ValueError:
        err('cds.json: not valid JSON; ' + hint)
        return {}
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)  # noqa: E731
    days = d.get('days') if isinstance(d, dict) else None
    if not isinstance(days, list) or not is_date(d.get('fetched')) or not num(d.get('rate')) or not 0.0 <= d['rate'] <= 0.12:
        err("cds.json: not in the shape scripts/cds.py writes (a 'fetched' date, a 'rate' and a list of 'days'); " + hint)
        return {}
    out = {}
    for x in days:
        ok = isinstance(x, dict) and is_date(x.get('date')) and isinstance(x.get('trades'), int) and not isinstance(x.get('trades'), bool) and x['trades'] >= 0
        ok = ok and ok_url(x.get('file')) and ('SEC_CUMULATIVE_CREDITS_' + x['date'].replace('-', '_')) in x['file'] and is_date(x.get('maturity'))
        if ok and x['trades']:
            ok = all(num(x.get(k)) for k in ('low', 'median', 'high', 'last')) and 1 <= x['low'] <= x['median'] <= x['high'] <= 10000 and x['low'] <= x['last'] <= x['high']
        if not ok or x['date'] in out or (out and x['date'] < max(out)):
            err(f"cds.json: the entry for {x.get('date') if isinstance(x, dict) else x!r} is not as scripts/cds.py writes it "
                "(one entry a day in date order, its DTCC file, the trade count and, when there are trades, low <= median <= high in bp); " + hint)
            return {}
        out[x['date']] = x
    return out


def cds_colors(bp):
    """The colors C1 may take at this level: its band, and both neighbours when the level is within CDS_EDGE of 150 or 250."""
    allowed = {'R' if bp > 250 else 'Y' if bp >= 150 else 'G'}
    if abs(bp - 250) <= CDS_EDGE:
        allowed |= {'Y', 'R'}
    if abs(bp - 150) <= CDS_EDGE:
        allowed |= {'G', 'Y'}
    return allowed


def a6_color(rows, prev_color, sessions_between):
    """A6 from the stored closes: rout days in the last five sessions, held until the window is clean. None when it cannot be told."""
    sess = []
    for x in rows:
        m, cd = x.get('market') or {}, x.get('close_date') or x.get('date')
        if isinstance(m.get('nvda'), (int, float)) and isinstance(m.get('sox'), (int, float)) and m['nvda'] > 0 and m['sox'] > 0 and is_date(cd):
            if sess and sess[-1][0] == cd:
                sess[-1] = (cd, m['nvda'], m['sox'])
            elif not sess or cd > sess[-1][0]:
                sess.append((cd, m['nvda'], m['sox']))
    sess = sess[-6:]
    if len(sess) < 6:
        return None
    moves = []
    for (d0, n0, s0), (d1, n1, s1) in zip(sess, sess[1:]):
        if sessions_between(d0, d1) != 1:
            return None  # a session is missing from the history, so a two-day move would pass for one
        moves.append((100 * (n1 / n0 - 1), 100 * (s1 / s0 - 1)))
    if any(abs(n + 5) < 0.05 or abs(n + 10) < 0.05 or abs(s + 5) < 0.05 or abs(s + 8) < 0.05 for n, s in moves):
        return None  # on the line: rounding decides
    rout = sum(1 for n, s in moves if n <= -5 or s <= -5)
    raw = 2 if rout >= 2 or any(n <= -10 or s <= -8 for n, s in moves) else (1 if rout else 0)
    return COL[raw if raw == 0 or prev_color not in SEV else max(raw, SEV[prev_color])]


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
        age = s.get('max_age', 0)
        if 'max_age' not in s or not (age is None or (isinstance(age, int) and not isinstance(age, bool) and age > 0)):
            err(f"framework.json: signal {s.get('id')} needs 'max_age': a number of trading days, or null for a reading that holds until an event reverses it")
    max_age = {s.get('id'): s.get('max_age') for p in fw.get('pillars', []) for s in p.get('signals', [])}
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
    # docs/CHANGELOG.md is written from that array, so it can be compared with it exactly
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import changelog_md
        doc = os.path.join(ROOT, 'docs', 'CHANGELOG.md')
        if not os.path.exists(doc) or open(doc).read() != changelog_md.render(fw):
            err('docs/CHANGELOG.md is out of step with the changelog in data/framework.json: run python3 scripts/changelog_md.py')
    except ImportError:
        warn('scripts/changelog_md.py is missing, so docs/CHANGELOG.md was not compared with the changelog')

    def trading_day(d):
        return datetime.date.fromisoformat(d).weekday() < 5 and d not in holidays

    cds_days = read_cds()

    def sessions_between(a, b):
        """Trading days after a, up to and including b."""
        x, end, n = datetime.date.fromisoformat(a), datetime.date.fromisoformat(b), 0
        while x < end:
            x += datetime.timedelta(days=1)
            n += trading_day(x.isoformat())
        return n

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
        if d >= BREADTH_FROM:
            need += ['revenue_stress', 'capex_stress', 'pauses']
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
        elif r.get('brief') and d >= BREADTH_FROM and not str(r['brief']).startswith(('http://', 'https://')):
            with open(os.path.join(ROOT, r['brief'])) as f:
                if not any(line.startswith('## Evidence against deflation') for line in f):
                    err(f"{tag}: {r['brief']} has no '## Evidence against deflation' section; every run looks for evidence against the thesis and reports it, found or not")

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

        # age limits: a reading older than its signal allows keeps its color and is marked, and the mark must be right
        stale = set()
        if d >= BREADTH_FROM:
            upto = cd if is_date(cd) and cd <= d else d
            for k, s in sig.items():
                if not isinstance(s, dict):
                    continue
                lim, seen = max_age.get(k), s.get('as_of')
                if s.get('c') in ('R', 'Y', 'G') and lim is not None and is_date(seen) and seen <= upto and sessions_between(seen, upto) > lim:
                    stale.add(k)
                if 'stale' in s and not isinstance(s['stale'], bool):
                    err(f"{tag} {k}: 'stale' must be true or false")
                elif bool(s.get('stale')) != (k in stale):
                    age = sessions_between(seen, upto) if is_date(seen) and seen <= upto else '?'
                    err(f"{tag} {k}: observed {seen}, {age} trading days before {upto}, age limit {lim}: 'stale' must be {'true' if k in stale else 'absent or false'}")

        # Oracle's CDS is paid data that reaches a page through a carrier, so a print that counts names the provider that produced it
        if d >= PROVIDER_FROM:
            for k, s in sig.items():
                if isinstance(s, dict) and 'provider' in s and k != 'C1':
                    err(f"{tag} {k}: 'provider' belongs to C1 only")
            c1 = sig.get('C1') if isinstance(sig.get('C1'), dict) else {}
            pv = c1.get('provider')
            if 'provider' in c1 and (not isinstance(pv, str) or not pv.strip() or len(pv) > 60 or '\n' in pv):
                err(f"{tag} C1: 'provider' must be the name of the data provider, one line of at most 60 characters")
            elif c1.get('c') in ('R', 'Y', 'G') and 'C1' not in stale and 'provider' not in c1:
                err(f"{tag} C1: a print inside its age limit must name its data provider in 'provider' (Markit, S&P Global, ICE and the like); "
                    "a level without one is a lead, so keep the last dated print and its as_of")

        # Oracle's CDS from the trade record: a C1 that names DTCC must be a day of data/cds.json, in that day's band,
        # and the newest row may not sit on an older reading than the file holds
        if d >= CDS_FROM and cds_days:
            c1 = sig.get('C1') if isinstance(sig.get('C1'), dict) else {}
            seen = c1.get('as_of')
            if c1.get('provider') == CDS_PROVIDER and is_date(seen) and seen >= min(cds_days):
                x = cds_days.get(seen)
                if not x or x['trades'] < CDS_MIN_TRADES:
                    err(f"{tag} C1: provider {CDS_PROVIDER!r} with as_of {seen}, but data/cds.json has no day {seen} with {CDS_MIN_TRADES} or more five-year trades; "
                        "use the day that python3 scripts/cds.py --print names")
                elif c1.get('c') not in cds_colors(x['median']):
                    err(f"{tag} C1: data/cds.json has {x['median']}bp on {seen}, which is {'/'.join(sorted(cds_colors(x['median'])))} under the bands "
                        f"(<150 G, 150-250 Y, >250 R), not {c1.get('c')}")
            good = sorted(k for k, x in cds_days.items() if x['trades'] >= CDS_MIN_TRADES and k <= d)
            if n == len(runs) - 1 and good and is_date(seen) and seen < good[-1] and c1.get('c') in ('R', 'Y', 'G'):
                x = cds_days[good[-1]]
                err(f"{tag} C1: its reading is dated {seen}, but data/cds.json holds a newer one, {x['median']}bp on {good[-1]}: score C1 from it "
                    f"(python3 scripts/cds.py --print gives the sentence; as_of {good[-1]}, provider {CDS_PROVIDER!r}) or from a named provider's print dated on or after it")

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

        # the list of top-tier companies with a confirmed pause inside the window: two of them make Stage 4
        n_pauses = 0
        if d >= BREADTH_FROM and 'pauses' in r:
            if not isinstance(r['pauses'], list):
                err(f"{tag}: 'pauses' must be a list, empty when no top-tier company confirmed a pause in the last {PAUSE_WINDOW} trading days")
            else:
                upto, companies = (cd if is_date(cd) and cd <= d else d), set()
                for i, ps in enumerate(r['pauses']):
                    name = str(ps.get('company') or '').strip() if isinstance(ps, dict) else ''
                    when = ps.get('date') if isinstance(ps, dict) else None
                    if not name or not is_date(when) or when > d or not str(ps.get('url') or '').startswith(('http://', 'https://')):
                        err(f"{tag}: pauses[{i}] needs a company, the date its pause was confirmed and the http(s) address of the source")
                        continue
                    if name.lower() in companies:
                        err(f"{tag}: pauses lists {name} twice; one entry a company")
                    companies.add(name.lower())
                    if when <= upto and sessions_between(when, upto) > PAUSE_WINDOW:
                        err(f"{tag}: pauses[{i}] ({name}, {when}) is more than {PAUSE_WINDOW} trading days old: leave it out of the list; B2 keeps its color")
                n_pauses = len(companies)
                if n_pauses and col('B2') != 'R':
                    err(f"{tag}: pauses lists {n_pauses} confirmed pause(s) but B2 is {col('B2')}; a company-confirmed pause at a top-tier company makes B2 red")

        if d >= STAGE_RULES_FROM:
            ms, flags = staged(sig, stale, n_pauses) if d >= BREADTH_FROM else (mech_stage(sig), {})
            c_reds = sum(1 for k in ('C1', 'C3', 'C4', 'C5') if col(k) == 'R')
            if r.get('stage') == 5:
                if c_reds < 2 and col('C3') != 'R' and col('C5') != 'R':
                    err(f'{tag}: Stage 5 needs two credit reds, C3 red or C5 red')
            elif r.get('stage') != ms:
                err(f"{tag}: stage is {r.get('stage')} but the colors give Stage {ms}")
            cs = r.get('stage') != 5 and any(col(k) == 'R' for k in ('C1', 'C4', 'C5'))
            if bool(r.get('credit_stress')) != cs:
                (err if strict else warn)(f"{tag}: credit_stress is {r.get('credit_stress')} but C1, C4, C5 and the stage give {cs}")
            for name, want_flag in flags.items():
                if r.get(name) is not want_flag:
                    err(f"{tag}: {name} is {r.get(name)!r} but the colors give {str(want_flag).lower()} (one red sets the flag; the stage itself needs breadth)")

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
            else:
                b0, pr, pc = band(ratio, 1.5, 3), pm.get('e2_ratio'), (prev or {}).get('signals', {}).get('E2', {}).get('c')
                if d >= BREADTH_FROM and isinstance(pr, (int, float)) and pc in SEV:
                    b1 = band(pr, 1.5, 3)
                    want_c = COL[max(min(b0, b1), min(SEV[pc], max(b0, b1)))]  # two closes beyond a line move the color
                    if col('E2') != want_c:
                        err(f"{tag} E2: ratio {ratio} today and {pr} in the previous row, previous color {pc}: expected {want_c}, row has {col('E2')}")
                elif col('E2') != COL[b0]:
                    err(f"{tag} E2: ratio {ratio} gives {COL[b0]}, row has {col('E2')}")
            if d >= BREADTH_FROM and prev and col('A6') in SEV:
                want_c = a6_color(runs[:n + 1], prev.get('signals', {}).get('A6', {}).get('c'), sessions_between)
                if want_c and col('A6') != want_c:
                    err(f"{tag} A6: the stored NVDA and SOX closes of the last five sessions, with the previous color {prev.get('signals', {}).get('A6', {}).get('c')}, give {want_c}; row has {col('A6')}")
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

        if 'read_parts' in r:
            problem = parts_problem(r.get('read'), r['read_parts'])
            if problem:
                err(f'{tag}: read_parts {problem}')
        elif d >= CUT_FROM:
            warn(f"{tag}: no read_parts, so the dashboard shows this day's read plain (run scripts/split_read.py)")

        if d >= RETIRED_TRACKER[1] and RETIRED_TRACKER[0] in (r.get('trackers') or {}):
            warn(f"{tag}: trackers still carries '{RETIRED_TRACKER[0]}', a gauge its publisher retired: leave it out of new rows")

        for i, tp in enumerate(r.get('top') or []):
            if not isinstance(tp, dict) or not ok_url(tp.get('url')):
                err(f'{tag}: top[{i}] has a link that is neither http(s) nor a file under briefs/ or docs/')
        if not ok_url(r.get('run_url')):
            err(f'{tag}: run_url is not an http(s) address')

    # ------------------------------------------------------------------- events
    last_row = max((x for x in dates if is_date(x)), default='')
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
        if 'h' in e and (not isinstance(e['h'], str) or not e['h'].strip() or len(e['h']) > 90 or '\n' in e['h']):
            err(f"{tag}: 'h' must be a one-line headline of at most 90 characters")
        if 'dir' in e and e['dir'] not in DIRS:
            err(f"{tag}: 'dir' must be toward, against or neutral (found {e['dir']!r})")
        # an alert logged after the latest row is marked by the next daily check, so it is not yet due
        if CUT_FROM <= e['date'] <= last_row and not ('h' in e and 'dir' in e):
            warn(f"{tag}: no 'h' or 'dir', so the dashboard shows this entry as not marked yet")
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

    # ------------------------------------------------------- the default layout's side files
    # Written after the fact for the days before CUT_FROM. A day's split is used by the page only while its "src"
    # matches the read, so only those are checked: no word that is not in the read, and the same numbers.
    extra = os.path.join(ROOT, 'data', 'extra')
    if os.path.exists(os.path.join(extra, 'reads.json')):
        side = load(os.path.join('extra', 'reads.json'))
        by_date = {r.get('date'): r for r in runs}
        for d, x in (side.items() if isinstance(side, dict) else []):
            r = by_date.get(d)
            if not isinstance(x, dict) or r is None or x.get('src') != fingerprint(str(r.get('read') or '')):
                continue
            pts = ' '.join(str(p.get('t', '')) for name in PARTS for p in (x.get(name) or []) if isinstance(p, dict))
            have = {}
            for w in words(str(r['read'])):
                have[w] = have.get(w, 0) + 1
            added = []
            for w in words(pts):
                if have.get(w, 0) <= 0:
                    added.append(w)
                have[w] = have.get(w, 0) - 1
            if added:
                err(f'extra/reads.json {d}: the points use words that are not in the read: {added[:6]}')
            num = lambda s: sorted(re.findall(r'\d[\d,.]*\d|\d', s))  # noqa: E731
            if num(pts) != num(str(r['read'])):
                err(f'extra/reads.json {d}: the numbers in the points are not the numbers in the read')
        if not isinstance(side, dict):
            err('extra/reads.json: must be an object keyed by date')
    if os.path.exists(os.path.join(extra, 'events-extra.json')):
        side = load(os.path.join('extra', 'events-extra.json'))
        for k, x in (side.items() if isinstance(side, dict) else []):
            if not isinstance(x, dict) or not isinstance(x.get('h'), str) or x.get('dir') not in DIRS:
                err(f'extra/events-extra.json {k[:40]!r}: needs a headline h and a dir of toward, against or neutral')
        if not isinstance(side, dict):
            err('extra/events-extra.json: must be an object')

    # ------------------------------------------------- cash flow after capex (written by scripts/fcf.py)
    fcf_path = os.path.join(ROOT, 'data', 'fcf.json')
    if os.path.exists(fcf_path):
        try:
            with open(fcf_path) as f:
                fcf = json.load(f)
            num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)  # noqa: E731
            rows_ok = isinstance(fcf.get('companies'), list) and len(fcf['companies']) == 5 and all(
                isinstance(c, dict) and c.get('name') and is_date(c.get('period_end')) and num(c.get('fcf')) and num(c.get('capex')) and num(c.get('cash_from_operations'))
                and abs(c['cash_from_operations'] - c['capex'] - c['fcf']) < 0.21 and all(ok_url(u) and str(u).startswith('https://data.sec.gov/') for u in c.get('sources') or [None])
                for c in fcf['companies'])
            if not is_date(fcf.get('fetched')) or not rows_ok or not num((fcf.get('total') or {}).get('fcf')):
                err('fcf.json: not in the shape scripts/fcf.py writes (five companies, each with period_end, cash_from_operations, capex, fcf and SEC sources); do not edit it by hand, run python3 scripts/fcf.py --force')
        except ValueError:
            err('fcf.json: not valid JSON; run python3 scripts/fcf.py --force')

    # ------------------------------------------------------------------- status
    if not isinstance(status, dict) or not isinstance(status.get('daily'), dict):
        err("status.json: needs a 'daily' object")
    else:
        for part in ('daily', 'overnight'):
            o = status.get(part)
            if o is not None and not re.match(r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$', str(o.get('last_run_utc'))):
                err(f'status.json: {part}.last_run_utc must look like 2026-12-11T23:05:00Z')


if __name__ == '__main__':  # the tests import this file for its helpers
    main()
    for w in warns:
        print('WARN: ' + w)
    for e in errors:
        print('ERROR: ' + e)
    print(f"{stats['rows']} rows and {stats['levels']} level readings checked: {len(errors)} error(s), {len(warns)} warning(s)")
    sys.exit(1 if errors else 0)
