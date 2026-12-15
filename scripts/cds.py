#!/usr/bin/env python3
"""Oracle's five-year CDS spread from the public record of trades, for signal C1.

CDS prices are paid data: Markit and its rivals sell the closing levels, and the public sees one only when a
newspaper quotes it. The trades themselves are public. US rules make dealers report every single-name CDS trade
to a data repository, and DTCC's repository publishes them within minutes and as one file a day, free and
without a login (https://pddata.dtcc.com/ppd/secdashboard, SEC, Credits, Cumulative Reports).

This script reads those daily files, keeps the new trades in Oracle's on-the-run five-year contract and turns
each one into a spread. A trade is reported as a fixed coupon of 1% a year plus an upfront payment, not as a
spread, so the spread is worked out with the market's standard quoting model: quarterly coupons on the 20th of
March, June, September and December counted on actual/360, a 40% recovery, one constant default intensity and
one flat interest rate. That rate is the only free number. It is fitted on the days when a dealer states the
spread next to the upfront payment, and kept until the next such day. On Dec 4, 2026 two dealer-stated trades
(388 and 395bp) came back within 1bp at 4.6%. Half a point of rate moves the result by about 4bp, so a day's
level is good to about 10bp; the change from one day to the next is firmer than the level.

The day's reading is the median of its trades. A day with fewer than three trades is stored but not used.

  python3 scripts/cds.py            read the daily files not yet stored (the last 10 days at most), then print the summary
  python3 scripts/cds.py --force    read the last 10 days again
  python3 scripts/cds.py --print    print the summary of the stored file; no request is made

Prints three lines: a status line starting OK, KEPT (nothing new to read) or FAILED (exit code 3; the stored file
is left alone), one sentence for C1's reading, and a BAND line that names C1's color.
One request for DTCC's index of files, then one per new daily file (about 100 to 300 KB each).
"""
import csv
import datetime
import io
import json
import math
import os
import re
import statistics
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.environ.get('ABW_ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # ABW_ROOT is for the tests
OUT = os.path.join(ROOT, 'data', 'cds.json')
BASE = 'https://kgc0418-tdw-data-0.s3.amazonaws.com'  # the public bucket DTCC's dashboard reads its files from
INDEX = BASE + '/dashboard/Cumulative.json'
UA = 'research-monitor/1.0'
PROVIDER = 'DTCC trades'       # what C1 carries in "provider" when its level comes from this script
NAME = re.compile(r'\boracle\b', re.I)
IDS = ('US68389X', '6EC42L')   # Oracle's bond ISINs start with the first; the second is its Markit RED code
COUPON = 0.01
RECOVERY = 0.4
RATE = 0.046                   # fitted on Dec 4, 2026; refitted whenever a dealer states a spread
MIN_TRADES = 3
EDGE = 10                      # within this many bp of a band's edge, the reading alone does not move C1's color
BANDS = (150, 250)             # below the first is green, above the second is red
LOOKBACK = 10                  # calendar days read at most in one run
KEEP = 180                     # days kept in the file
NEED = ['Dissemination Identifier', 'Original Dissemination Identifier', 'Action type', 'Event type', 'Execution Timestamp', 'Expiration Date',
        'Notional amount-Leg 1', 'Notional currency-Leg 1', 'Fixed rate-Leg 1', 'Spread-Leg 1', 'Other payment amount', 'Other payment type',
        'Underlier ID-Leg 1', 'Underlying Asset Name', 'UPI FISN', 'UPI Underlier Name']
DEFINITION = ('Median spread, in basis points, of the day\'s new trades in Oracle Corporation\'s on-the-run five-year senior CDS, from the daily files of '
              'DTCC\'s swap data repository (SEC public price dissemination). Each trade is reported as a 1% coupon plus an upfront payment and is '
              'converted with the standard quoting model at a 40% recovery and the flat interest rate in "rate". Good to about 10bp. '
              'A day with fewer than three trades is stored and not used.')


def fetch(url):
    """(status, bytes) for one request."""
    fd, tmp = tempfile.mkstemp(prefix='abw-cds-')
    os.close(fd)
    try:
        p = subprocess.run(['curl', '-s', '-m', '90', '--max-filesize', '60000000', '-A', UA, '-o', tmp, '-w', '%{http_code}', url], capture_output=True, text=True)
        with open(tmp, 'rb') as f:
            body = f.read()
        return (int(p.stdout) if p.stdout.strip().isdigit() else 0), body
    finally:
        os.remove(tmp)


def day(s):
    return datetime.date.fromisoformat(s[:10])


def on_the_run(d):
    """Maturity of the five-year contract that is standard on day d: it rolls on Mar 20 and Sep 20."""
    if (d.month, d.day) >= (9, 20):
        return datetime.date(d.year + 5, 12, 20)
    if (d.month, d.day) >= (3, 20):
        return datetime.date(d.year + 5, 6, 20)
    return datetime.date(d.year + 4, 12, 20)


def coupon_dates(trade, maturity):
    """The 20th of Mar, Jun, Sep or Dec on or before the trade, then every one after it up to maturity."""
    prev = max(x for x in (datetime.date(y, m, 20) for y in (trade.year - 1, trade.year) for m in (3, 6, 9, 12)) if x <= trade)
    out = [prev]
    while out[-1] < maturity:
        m = out[-1].month + 3
        out.append(datetime.date(out[-1].year + (m > 12), m - 12 if m > 12 else m, 20))
    return out


def legs(h, trade, maturity, rate):
    """(value of the protection, value of a coupon of 1 a year counting the whole first coupon, coupon accrued at the trade),
    per unit of notional, for a constant default intensity h."""
    ds = coupon_dates(trade, maturity)
    t = lambda d: max((d - trade).days, 0) / 365.0  # noqa: E731
    alive = lambda x: math.exp(-h * x)              # noqa: E731
    df = lambda x: math.exp(-rate * x)              # noqa: E731
    prot = prem = 0.0
    for a, b in zip(ds, ds[1:]):
        ta, tb = t(a), t(b)
        prem += (b - a).days / 360.0 * df(tb) * alive(tb)
        for k in range(4):                          # a default inside the period pays the coupon accrued up to it
            x0, x1 = ta + (tb - ta) * k / 4, ta + (tb - ta) * (k + 1) / 4
            if x1 <= 0:
                continue
            gone, mid = alive(x0) - alive(x1), (x0 + x1) / 2
            prot += (1 - RECOVERY) * df(mid) * gone
            prem += (mid * 365.0 + (trade - a).days) / 360.0 * df(mid) * gone
    return prot, prem, (trade - ds[0]).days / 360.0


def hazard(target, value, trade, maturity, rate):
    """The default intensity at which value(protection, coupon leg, accrued) reaches the target; value must rise with the intensity."""
    lo, hi = 0.0, 3.0
    for _ in range(48):
        h = (lo + hi) / 2
        lo, hi = (h, hi) if value(*legs(h, trade, maturity, rate)) < target else (lo, h)
    return (lo + hi) / 2


def upfront(spread, trade, maturity, rate, coupon=COUPON):
    """The cash a buyer of protection pays at the trade, per unit of notional, when the contract is quoted at `spread`:
    the intensity at which a contract paying `spread` as its coupon costs nothing, then the 1% contract priced at it."""
    h = hazard(spread, lambda prot, prem, accrued: prot / (prem - accrued), trade, maturity, rate)
    prot, prem, _ = legs(h, trade, maturity, rate)
    return prot - coupon * prem


def spread_of(paid, trade, maturity, rate, coupon=COUPON):
    """The quoted spread, as a fraction, at which the upfront payment would be `paid` per unit of notional."""
    h = hazard(paid, lambda prot, prem, accrued: prot - coupon * prem, trade, maturity, rate)
    prot, prem, accrued = legs(h, trade, maturity, rate)
    return prot / (prem - accrued)


def number(s):
    try:
        return float(str(s).replace(',', '').replace('+', ''))
    except ValueError:
        return None


def is_oracle(r):
    return bool(NAME.search(r.get('Underlying Asset Name') or '') or NAME.search(r.get('UPI Underlier Name') or '')
                or any((r.get('Underlier ID-Leg 1') or '').upper().startswith(i) for i in IDS))


def trades_of(rows, date):
    """The day's new Oracle trades in the on-the-run five-year contract: [{time, paid, stated}], in order of execution.
    A trade that the same file later corrects or cancels is left out; the correction stands in its place."""
    maturity = on_the_run(day(date)).isoformat()
    orcl = [r for r in rows if is_oracle(r)]
    replaced = {r['Original Dissemination Identifier'] for r in orcl if r['Original Dissemination Identifier']}
    out = []
    for r in orcl:
        act = r['Action type']
        if r['Dissemination Identifier'] in replaced or not (act == 'CORR' or (act == 'NEWT' and r['Event type'] == 'TRAD')):
            continue
        fisn = (r['UPI FISN'] or '').upper()
        if 'CDS' not in fisn or 'CORP' not in fisn or 'SN' not in fisn.split('CORP')[-1]:
            continue
        if r['Execution Timestamp'][:10] != date or r['Expiration Date'][:10] != maturity or r['Notional currency-Leg 1'] != 'USD':
            continue
        notional, paid, coupon = number(r['Notional amount-Leg 1']), number(r['Other payment amount']), number(r['Fixed rate-Leg 1'])
        if not notional or paid is None or r['Other payment type'] != 'UFRO' or (coupon is not None and abs(coupon - COUPON) > 1e-9):
            continue
        stated = number(r['Spread-Leg 1'])
        out.append({'time': r['Execution Timestamp'][11:16], 'paid': paid / notional, 'stated': stated if stated and 0.002 < stated < 0.5 else None})
    return sorted(out, key=lambda x: x['time']), len(orcl)


def fit_rate(trades, date, fallback):
    """The flat rate at which the dealer-stated spreads give back their own upfront payments; `fallback` when no trade states one
    or when no rate between 2% and 8% brings them within about 3bp."""
    anchors = [x for x in trades if x['stated']]
    if not anchors:
        return fallback, False
    d, m = day(date), on_the_run(day(date))
    miss = lambda rate: max(abs(upfront(a['stated'], d, m, rate) - a['paid']) for a in anchors)  # noqa: E731
    best = min((miss(k / 1000.0), k / 1000.0) for k in range(20, 81, 2))
    return (best[1], True) if best[0] <= 0.001 else (fallback, False)  # 0.1% of notional is about 3bp of spread


def read_day(body, date, rate):
    """One day's entry from the bytes of its zip file. Raises ValueError when the file is not what DTCC publishes."""
    try:
        z = zipfile.ZipFile(io.BytesIO(body))
    except zipfile.BadZipFile:
        raise ValueError('the file for %s is not a zip archive' % date)
    info = z.infolist()
    if len(info) != 1 or not info[0].filename.lower().endswith('.csv') or '/' in info[0].filename or info[0].file_size > 400e6:
        raise ValueError('the file for %s does not hold exactly one CSV' % date)
    rows = list(csv.DictReader(io.TextIOWrapper(z.open(info[0]), encoding='utf-8', errors='replace')))
    missing = [c for c in NEED if rows and c not in rows[0]]
    if missing:
        raise ValueError('the file for %s has no column "%s": DTCC changed its layout' % (date, missing[0]))
    trades, oracle_rows = trades_of(rows, date)
    rate, fitted = fit_rate(trades, date, rate)
    entry = {'date': date, 'maturity': on_the_run(day(date)).isoformat(), 'trades': len(trades), 'rows': len(rows), 'oracle_rows': oracle_rows}
    if trades:
        d, m = day(date), on_the_run(day(date))
        s = [spread_of(x['paid'], d, m, rate) * 1e4 for x in trades]
        entry.update(low=round(min(s), 1), median=round(statistics.median(s), 1), high=round(max(s), 1), last=round(s[-1], 1), last_time=trades[-1]['time'],
                     stated=[round(x['stated'] * 1e4, 1) for x in trades if x['stated']], rate=rate)
    return entry, rate, fitted


def usable(d):
    return [x for x in d.get('days', []) if x.get('trades', 0) >= MIN_TRADES]


def band(bp):
    """('R'|'Y'|'G', the nearest edge, True when the level is within EDGE of it)."""
    color = 'R' if bp > BANDS[1] else 'Y' if bp >= BANDS[0] else 'G'
    edge = min(BANDS, key=lambda e: abs(bp - e))
    return color, edge, abs(bp - edge) <= EDGE


def when(s):
    return '%s %d' % (day(s).strftime('%b'), day(s).day)


def summary(d):
    """(the sentence for C1's reading, the BAND line)."""
    good = usable(d)
    if not good:
        return ('Oracle 5y CDS: no day with %d or more five-year trades in the DTCC files read so far.' % MIN_TRADES), 'BAND NONE: no usable day, so C1 rests on the provider rule'
    x = good[-1]
    s = 'Oracle 5y CDS about %dbp on %s (DTCC trade record, read %s: median of %d five-year trades, %d to %dbp, last %dbp at %s UTC; converted from upfront payments, good to about %dbp)' % (
        round(x['median']), when(x['date']), d['fetched'], x['trades'], round(x['low']), round(x['high']), round(x['last']), x['last_time'], EDGE)
    if len(good) > 1:
        s += '; before that ' + ', '.join('%dbp on %s' % (round(p['median']), when(p['date'])) for p in reversed(good[-3:-1]))
    color, edge, near = band(x['median'])
    line = 'the %s line of %dbp' % ('red' if edge == BANDS[1] else 'green', edge)
    if near:
        b = 'BAND EDGE: %dbp on %s is within %dbp of %s, so this reading alone does not move C1: keep the previous color' % (round(x['median']), x['date'], EDGE, line)
    else:
        b = 'BAND %s: %dbp on %s is %dbp %s %s' % (color, round(x['median']), x['date'], abs(round(x['median']) - edge), 'above' if x['median'] > edge else 'below', line)
    return s + '.', b


def files_listed(body):
    """{date: file name} for the daily SEC credit files in DTCC's index."""
    try:
        listed = json.loads(body.decode('utf-8', 'replace')).get('SEC_CR')
    except (ValueError, AttributeError):
        listed = None
    if not isinstance(listed, list):
        raise IOError('the index of files is not what DTCC publishes')
    out = {}
    for x in listed:
        m = re.fullmatch(r'SEC_CUMULATIVE_CREDITS_(\d{4})_(\d{2})_(\d{2})\.zip', str((x or {}).get('fileName', '')), re.I)
        if m:
            out['-'.join(m.groups())] = m.group(0)
    return out


def build(old, get, today, force):
    """The stored file brought up to date. Raises IOError when DTCC cannot be read and ValueError when a file is not as expected."""
    code, body = get(INDEX)
    if code != 200:
        raise IOError('DTCC\'s index of files answered HTTP %s (%s)' % (code, BASE.split('//')[1]))
    listed = files_listed(body)
    d = {'days': [], 'rate': RATE, 'rate_fitted': '2026-12-04'}
    d.update(old or {})
    have = {} if force else {x['date']: x for x in d['days']}
    first = (day(today) - datetime.timedelta(days=LOOKBACK)).isoformat()
    want = sorted(k for k in listed if first <= k < today and day(k).weekday() < 5 and k not in have)
    read = []
    for k in want:
        code, body = get('%s/sec/eod/%s' % (BASE, listed[k]))
        if code != 200:
            raise IOError('the file for %s answered HTTP %s' % (k, code))
        entry, rate, fitted = read_day(body, k, d['rate'])
        entry['file'] = '%s/sec/eod/%s' % (BASE, listed[k])
        if fitted:
            d['rate'], d['rate_fitted'] = rate, k
        read.append(entry)
    days = {x['date']: x for x in d['days']}
    days.update({x['date']: x for x in read})
    new = {'fetched': today if read or not old else old.get('fetched', today), 'source': 'DTCC Data Repository (U.S.), SEC public price dissemination, daily credit files',
           'page': 'https://pddata.dtcc.com/ppd/secdashboard', 'definition': DEFINITION, 'provider': PROVIDER, 'rate': d['rate'], 'rate_fitted': d['rate_fitted'],
           'days': [days[k] for k in sorted(days)][-KEEP:]}
    return new, read


def main(argv, get=fetch, today=None, out=print):
    today = today or datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    old = None
    if os.path.exists(OUT):
        try:
            with open(OUT) as f:
                old = json.load(f)
        except ValueError:
            old = None
    if '--print' in argv:
        if not old:
            out('FAILED data/cds.json is missing or unreadable')
            return 3
        out('KEPT data/cds.json read %s' % old.get('fetched'))
        for line in summary(old):
            out(line)
        return 0
    try:
        new, read = build(old, get, today, '--force' in argv)
    except (IOError, ValueError, KeyError) as e:
        out('FAILED %s' % e)
        for line in summary(old) if old else ('Oracle 5y CDS: the DTCC trade record could not be read and nothing is stored.', 'BAND NONE: no usable day, so C1 rests on the provider rule'):
            out(line)
        return 3
    if not read:
        latest = new['days'][-1]['date'] if new['days'] else 'none'
        out('KEPT data/cds.json: no daily file newer than %s is posted yet' % latest)
    else:
        with open(OUT, 'w') as f:
            json.dump(new, f, ensure_ascii=False, indent=2)
            f.write('\n')
        out('OK data/cds.json written: %d day(s) read, %s' % (len(read), ', '.join('%s %d trades' % (x['date'], x['trades']) for x in read)))
    for line in summary(new):
        out(line)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
