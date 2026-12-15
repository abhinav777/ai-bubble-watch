#!/usr/bin/env python3
"""scripts/cds.py on made-up DTCC files, with no network: the conversion from an upfront payment to a spread,
which trades count, the roll of the five-year contract, the band line and what happens when DTCC does not answer.
Run from the repository root:  python3 tests/cds_test.py"""
import csv
import datetime
import io
import json
import os
import shutil
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.mkdtemp(prefix='abw-cds-')
os.makedirs(os.path.join(TMP, 'data'))
os.environ['ABW_ROOT'] = TMP
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import cds  # noqa: E402

failures = []
D = datetime.date
OUT = os.path.join(TMP, 'data', 'cds.json')


def check(name, cond, detail=''):
    if not cond:
        failures.append(name)
    print(('ok   ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)) if detail and not cond else ''))


COLS = cds.NEED + ['Effective Date', 'Cleared', 'Platform identifier', 'Other payment currency', 'Underlier ID source-Leg 1']
SEQ = [0]


def trade(date, time, bp, notional='5,000,000+', rate=cds.RATE, **over):
    """One row as DTCC writes it: a new Oracle trade in the on-the-run contract, agreed at `bp`."""
    SEQ[0] += 1
    day = D.fromisoformat(date)
    size = float(notional.replace(',', '').replace('+', ''))
    row = {c: '' for c in COLS}
    row.update({'Dissemination Identifier': str(1000 + SEQ[0]), 'Action type': 'NEWT', 'Event type': 'TRAD', 'Execution Timestamp': '%sT%s:00Z' % (date, time),
                'Effective Date': date, 'Expiration Date': cds.on_the_run(day).isoformat(), 'Notional amount-Leg 1': notional, 'Notional currency-Leg 1': 'USD',
                'Fixed rate-Leg 1': '0.01', 'Other payment amount': '%.5f' % (cds.upfront(bp / 1e4, day, cds.on_the_run(day), rate) * size), 'Other payment type': 'UFRO',
                'Other payment currency': 'USD', 'Underlier ID-Leg 1': 'US68389XBN49', 'Underlier ID source-Leg 1': 'ISIN', 'Underlying Asset Name': 'ORACLE CORPORATION',
                'UPI FISN': 'NA/CDS Corp SN Sr', 'UPI Underlier Name': 'NT', 'Cleared': 'I', 'Platform identifier': 'BILT'})
    row.update(over)
    return row


def zipped(rows, name='SEC_CUMULATIVE_CREDITS.csv', cols=None, extra=None):
    text = io.StringIO()
    w = csv.DictWriter(text, fieldnames=cols or COLS, extrasaction='ignore')
    w.writeheader()
    w.writerows(rows)
    raw = io.BytesIO()
    with zipfile.ZipFile(raw, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr(name, text.getvalue())
        if extra:
            z.writestr(extra, 'x')
    return raw.getvalue()


def index(dates):
    return json.dumps({'SEC_CR': [{'fileName': 'SEC_CUMULATIVE_CREDITS_%s.zip' % d.replace('-', '_')} for d in dates], 'CFTC_CR': [{'fileName': 'CFTC_CUMULATIVE_CREDITS_2026_12_14.zip'}]}).encode()


def server(files, index_code=200, asked=None):
    """A stand-in for DTCC: {date: zip bytes}. Every URL asked for is noted in `asked`."""
    def get(url):
        if asked is not None:
            asked.append(url)
        if url == cds.INDEX:
            return index_code, (index(sorted(files)) if index_code == 200 else b'<html>blocked</html>')
        d = url.rsplit('CREDITS_', 1)[-1][:10].replace('_', '-')
        v = files.get(d)
        return (v[0], v[1]) if isinstance(v, tuple) else ((200, v) if v is not None else (403, b''))
    return get


def run(argv, files, today, **kw):
    lines, asked = [], []
    code = cds.main(argv, get=server(files, asked=asked, **kw), today=today, out=lines.append)
    return code, lines, asked


def stored():
    with open(OUT) as f:
        return json.load(f)


# ------------------------------------------------------------------ the contract and its dates
check('the five-year contract matures on Dec 20 five years out from Sep 20 to Mar 19',
      [cds.on_the_run(D(2026, 12, 4)), cds.on_the_run(D(2027, 3, 19)), cds.on_the_run(D(2026, 9, 20))] == [D(2031, 12, 20), D(2031, 12, 20), D(2031, 12, 20)])
check('and on Jun 20 from Mar 20 to Sep 19', [cds.on_the_run(D(2027, 3, 20)), cds.on_the_run(D(2027, 9, 19))] == [D(2032, 6, 20), D(2032, 6, 20)])
dates = cds.coupon_dates(D(2026, 12, 4), D(2031, 12, 20))
check('coupons run quarterly from the 20th before the trade to maturity', dates[0] == D(2026, 9, 20) and dates[1] == D(2026, 12, 20) and dates[-1] == D(2031, 12, 20) and len(dates) == 22, dates[:3])
check('a trade on a coupon date starts its own period', cds.coupon_dates(D(2026, 12, 20), D(2031, 12, 20))[0] == D(2026, 12, 20))

# ------------------------------------------------------------------ the conversion
T, M = D(2026, 12, 4), D(2031, 12, 20)
# the two trades of Dec 4, 2026 on which a dealer stated the spread next to the upfront payment, as DTCC published them
for bp, paid in ((388, 550124.4987), (395, 562213.50)):
    got = cds.spread_of(paid / 5e6, T, M, cds.RATE) * 1e4
    check('the real trade a dealer stated at %dbp converts to within 1bp of it' % bp, abs(got - bp) < 1, round(got, 2))
for bp in (40, 100, 180, 250, 400, 900, 2500):
    back = cds.spread_of(cds.upfront(bp / 1e4, T, M, 0.046), T, M, 0.046) * 1e4
    check('%dbp survives the round trip through its upfront payment' % bp, abs(back - bp) < 0.01, back)
check('a spread below the 1% coupon means the buyer of protection is paid', cds.upfront(0.004, T, M, 0.046) < 0 < cds.upfront(0.02, T, M, 0.046))
check('a spread equal to the coupon costs only the coupon already accrued', abs(cds.upfront(0.01, T, M, 0.046) + 0.01 * 75 / 360) < 2e-4, cds.upfront(0.01, T, M, 0.046))
check('a wider spread costs more upfront', cds.upfront(0.03, T, M, 0.046) < cds.upfront(0.04, T, M, 0.046) < cds.upfront(0.05, T, M, 0.046))
check('half a point of interest rate moves the result by about 4bp', 2.5 < (cds.spread_of(0.11, T, M, 0.051) - cds.spread_of(0.11, T, M, 0.046)) * 1e4 < 5.5)
before, after = cds.upfront(0.039, D(2026, 12, 18), M, 0.046), cds.upfront(0.039, D(2026, 12, 21), M, 0.046)
check('the cash paid steps up by a quarter\'s coupon when the coupon date passes', 0.0015 < after - before < 0.0035, after - before)

# ------------------------------------------------------------------ which trades count
DAY = '2026-12-14'
good = [trade(DAY, '13:00', 381), trade(DAY, '15:30', 389, notional='3,000,000'), trade(DAY, '20:32', 384)]
noise = [
    trade(DAY, '14:00', 700, **{'Underlying Asset Name': 'ORACLE FINANCIAL SERVICES SOFTWARE', 'Underlier ID-Leg 1': 'INE881D01027', 'UPI FISN': 'NA/Eq Swap'}),
    trade(DAY, '14:01', 700, **{'Underlying Asset Name': 'MICROSOFT CORPORATION', 'Underlier ID-Leg 1': 'US594918BB90'}),
    trade(DAY, '14:02', 300, **{'Expiration Date': '2029-12-20'}),
    trade(DAY, '14:03', 700, **{'Notional currency-Leg 1': 'EUR'}),
    trade(DAY, '14:04', 700, **{'Event type': 'NOVA'}),
    trade(DAY, '14:05', 700, **{'Action type': 'TERM'}),
    trade(DAY, '14:06', 700, **{'Execution Timestamp': '2026-12-11T14:06:00Z'}),
    trade(DAY, '14:07', 700, **{'Other payment type': 'UWIN'}),
    trade(DAY, '14:08', 700, **{'Fixed rate-Leg 1': '0.05'}),
    trade(DAY, '14:09', 700, **{'UPI FISN': 'CR SWP/SN CDS CORP AUCT'}),
    trade(DAY, '14:10', 700, **{'Other payment amount': ''}),
]
got, n_oracle = cds.trades_of(good + noise, DAY)
check('only new US-dollar trades in the on-the-run Oracle contract count', len(got) == 3 and [x['time'] for x in got] == ['13:00', '15:30', '20:32'], got)
check('a capped size of 5,000,000+ is read as 5m, like an uncapped trade', abs(got[0]['paid'] - cds.upfront(0.0381, D.fromisoformat(DAY), M, cds.RATE)) < 1e-6)
for label, over in (('its bond code', {'Underlying Asset Name': 'US68389XBN49', 'UPI Underlier Name': 'NT'}), ('its RED code', {'Underlying Asset Name': '', 'UPI Underlier Name': 'NT', 'Underlier ID-Leg 1': '6EC42L'}),
                    ('the name in the UPI column', {'Underlying Asset Name': 'XSSNRREFOBL0', 'Underlier ID-Leg 1': 'XSSNRREFOBL0', 'UPI Underlier Name': 'Oracle Corporation'})):
    check('Oracle is recognised by ' + label, len(cds.trades_of([trade(DAY, '10:00', 380, **over)], DAY)[0]) == 1)
first = trade(DAY, '16:00', 500)
fixed = trade(DAY, '16:00', 386, **{'Action type': 'CORR', 'Event type': '', 'Original Dissemination Identifier': first['Dissemination Identifier']})
got, _ = cds.trades_of(good + [first, fixed], DAY)
entry, _, _ = cds.read_day(zipped(good + [first, fixed]), DAY, cds.RATE)
check('a corrected trade is replaced by its correction', len(got) == 4 and entry['high'] < 390, entry)
wrong = trade(DAY, '17:00', 500)
gone = trade(DAY, '17:00', 500, **{'Action type': 'EROR', 'Event type': '', 'Original Dissemination Identifier': wrong['Dissemination Identifier'], 'Notional amount-Leg 1': ''})
check('a cancelled trade is dropped', len(cds.trades_of(good + [wrong, gone], DAY)[0]) == 3)

# ------------------------------------------------------------------ one day's entry
entry, rate, fitted = cds.read_day(zipped(good + noise), DAY, cds.RATE)
check('a day reports the count, the range, the median and the last trade',
      entry['trades'] == 3 and [round(entry[k]) for k in ('low', 'median', 'high', 'last')] == [381, 384, 389, 384] and entry['last_time'] == '20:32' and entry['maturity'] == '2031-12-20', entry)
check('with no dealer-stated spread the rate is kept', rate == cds.RATE and not fitted and entry['stated'] == [])
stated = [trade(DAY, '12:00', 380, rate=0.036, **{'Spread-Leg 1': '0.038', 'Fixed rate-Leg 1': ''}), trade(DAY, '12:30', 390, rate=0.036, **{'Spread-Leg 1': '0.039', 'Fixed rate-Leg 1': ''}), trade(DAY, '13:00', 385, rate=0.036)]
entry, rate, fitted = cds.read_day(zipped(stated), DAY, cds.RATE)
check('dealer-stated spreads refit the rate, and the day is converted at it', fitted and rate == 0.036 and [round(entry[k]) for k in ('low', 'median', 'high')] == [380, 385, 390] and entry['stated'] == [380.0, 390.0], (rate, entry))
typo = [trade(DAY, '12:00', 380, **{'Spread-Leg 1': '0.0038'}), trade(DAY, '12:30', 384), trade(DAY, '13:00', 388)]
entry, rate, fitted = cds.read_day(zipped(typo), DAY, cds.RATE)
check('a stated spread that no sensible rate explains does not move the rate', not fitted and rate == cds.RATE and round(entry['median']) == 384, (rate, entry))
for label, body in (('is not a zip archive', b'<html>Access Denied</html>'), ('holds two files', zipped(good, extra='second.csv')), ('holds a path', zipped(good, name='../x.csv')),
                    ('lacks a column', zipped(good, cols=[c for c in COLS if c != 'Other payment amount']))):
    try:
        cds.read_day(body, DAY, cds.RATE)
        check('a file that ' + label + ' is refused', False)
    except ValueError as e:
        check('a file that ' + label + ' is refused', True, e)

# ------------------------------------------------------------------ the band line
check('bands: above 250 red, 150 to 250 yellow, below 150 green', [cds.band(v)[0] for v in (384, 251, 250, 150, 149)] == ['R', 'R', 'Y', 'Y', 'G'])
check('within 10bp of an edge the reading is marked as near it', [cds.band(v)[2] for v in (261, 260, 240, 239, 160, 140, 139, 384)] == [False, True, True, False, True, True, False, False])
mk = lambda v, d=DAY, n=5: {'date': d, 'maturity': '2031-12-20', 'trades': n, 'low': v - 3, 'median': v, 'high': v + 5, 'last': v, 'last_time': '20:32', 'stated': [], 'rate': 0.046}  # noqa: E731
sentence, line = cds.summary({'fetched': '2026-12-15', 'days': [mk(394, '2026-12-11'), mk(384)]})
check('the sentence gives the level, its day, the count, the range and the day before', sentence == 'Oracle 5y CDS about 384bp on Dec 14 (DTCC trade record, read 2026-12-15: median of 5 five-year trades, '
      '381 to 389bp, last 384bp at 20:32 UTC; converted from upfront payments, good to about 10bp); before that 394bp on Dec 11.', sentence)
check('the band line names the color and the distance', line == 'BAND R: 384bp on 2026-12-14 is 134bp above the red line of 250bp', line)
check('a level near the red line does not move the color on its own', cds.summary({'fetched': 'x', 'days': [mk(256)]})[1].startswith('BAND EDGE: 256bp on 2026-12-14 is within 10bp of the red line of 250bp'))
check('a yellow level names the nearer line', cds.summary({'fetched': 'x', 'days': [mk(190)]})[1] == 'BAND Y: 190bp on 2026-12-14 is 40bp above the green line of 150bp', cds.summary({'fetched': 'x', 'days': [mk(190)]})[1])
check('a green level', cds.summary({'fetched': 'x', 'days': [mk(120)]})[1] == 'BAND G: 120bp on 2026-12-14 is 30bp below the green line of 150bp')
check('a day with fewer than three trades is not used', '394bp on Dec 11' in cds.summary({'fetched': 'x', 'days': [mk(394, '2026-12-11'), mk(300, n=2)]})[0])
check('no usable day at all says so', cds.summary({'fetched': 'x', 'days': [mk(300, n=1)]})[1].startswith('BAND NONE'))

# ------------------------------------------------------------------ a run, start to finish
FILES = {'2026-12-10': zipped([trade('2026-12-10', '14:00', 396), trade('2026-12-10', '15:00', 391), trade('2026-12-10', '16:00', 404)]),
         '2026-12-11': zipped([trade('2026-12-11', '14:00', 393), trade('2026-12-11', '15:00', 394), trade('2026-12-11', '16:00', 395)]),
         '2026-12-12': zipped([trade('2026-12-12', '14:00', 999)] * 3),  # a Saturday
         '2026-12-14': zipped(good + noise),
         '2026-12-15': zipped([trade('2026-12-15', '14:00', 999)] * 3),  # today: not asked for
         '2026-11-30': zipped([trade('2026-11-30', '14:00', 999)] * 3)}  # older than the window
code, lines, asked = run([], FILES, '2026-12-15')
d = stored()
check('a first run reads the weekdays of the last ten days and stores them', code == 0 and lines[0].startswith('OK data/cds.json written: 3 day(s) read') and [x['date'] for x in d['days']] == ['2026-12-10', '2026-12-11', '2026-12-14'], lines[0])
check('it asks for the index once and for each new file once, and never for today, a weekend or an old day', len(asked) == 4 and asked[0] == cds.INDEX and not any(x in u for u in asked for x in ('12_15', '12_12', '11_30')), asked)
check('it prints the sentence and the band line', lines[1].startswith('Oracle 5y CDS about 384bp on Dec 14') and lines[1].endswith('before that 394bp on Dec 11, 396bp on Dec 10.') and lines[2].startswith('BAND R'), lines[1:])
check('each stored day names the file it came from', all(x['file'] == '%s/sec/eod/SEC_CUMULATIVE_CREDITS_%s.zip' % (cds.BASE, x['date'].replace('-', '_')) for x in d['days']) and d['provider'] == 'DTCC trades' and d['fetched'] == '2026-12-15')
before = open(OUT).read()
code, lines, asked = run([], FILES, '2026-12-15')
check('a second run the same day reads only the index and keeps the file', code == 0 and lines[0].startswith('KEPT') and asked == [cds.INDEX] and open(OUT).read() == before and lines[2].startswith('BAND R'), (lines[0], asked))
code, lines, asked = run(['--print'], FILES, '2026-12-15')
check('--print makes no request', code == 0 and asked == [] and lines[0].startswith('KEPT') and lines[1].startswith('Oracle 5y CDS about 384bp'), (lines, asked))
code, lines, asked = run([], FILES, '2026-12-16', index_code=403)
check('when DTCC is blocked the run says FAILED, exits 3, leaves the file alone and still prints the stored reading',
      code == 3 and lines[0].startswith('FAILED') and '403' in lines[0] and open(OUT).read() == before and lines[1].startswith('Oracle 5y CDS about 384bp on Dec 14') and lines[2].startswith('BAND R'), lines)
code, lines, asked = run([], dict(FILES, **{'2026-12-15': (403, b'')}), '2026-12-16')
check('a daily file that is listed but refused is a failure too', code == 3 and lines[0].startswith('FAILED the file for 2026-12-15') and open(OUT).read() == before, lines[0])
code, lines, asked = run([], dict(FILES, **{'2026-12-15': b'not a zip'}), '2026-12-16')
check('a daily file that is not a zip archive is a failure', code == 3 and 'not a zip archive' in lines[0] and open(OUT).read() == before, lines[0])
thin = dict(FILES, **{'2026-12-15': zipped([trade('2026-12-15', '14:00', 300), trade('2026-12-15', '15:00', 310)])})
code, lines, asked = run([], thin, '2026-12-16')
d = stored()
check('a thin day is stored but the reading stays on the last full day', code == 0 and d['days'][-1]['date'] == '2026-12-15' and d['days'][-1]['trades'] == 2 and 'about 384bp on Dec 14' in lines[1], lines[:2])
code, lines, asked = run([], thin, '2026-12-16')
check('and it is not read again', asked == [cds.INDEX] and lines[0].startswith('KEPT'))
quiet = dict(FILES, **{'2026-12-16': zipped([trade('2026-12-16', '14:00', 400, **{'Underlying Asset Name': 'IBM', 'Underlier ID-Leg 1': 'US459200'})])})
code, lines, asked = run([], quiet, '2026-12-17')
check('a day with no Oracle trade is stored as empty', code == 0 and stored()['days'][-1] == {'date': '2026-12-16', 'maturity': '2031-12-20', 'trades': 0, 'rows': 1, 'oracle_rows': 0,
                                                                                         'file': cds.BASE + '/sec/eod/SEC_CUMULATIVE_CREDITS_2026_12_16.zip'}, stored()['days'][-1])
os.remove(OUT)
code, lines, asked = run([], FILES, '2026-12-16', index_code=502)
check('with nothing stored and DTCC down the run fails without writing a file', code == 3 and lines[0].startswith('FAILED') and lines[2].startswith('BAND NONE') and not os.path.exists(OUT), lines)
code, lines, asked = run(['--print'], FILES, '2026-12-16')
check('--print with nothing stored fails', code == 3 and lines[0].startswith('FAILED'))
try:
    cds.files_listed(b'{"SEC_CR": [{"fileName": "../../etc/passwd"}, {"fileName": "SEC_CUMULATIVE_CREDITS_2026_12_14.zip"}, {"fileName": "SEC_CUMULATIVE_CREDITS_2026_12_14.zip?x=1"}, null]}')
    listed = cds.files_listed(b'{"SEC_CR": [{"fileName": "../../etc/passwd"}, {"fileName": "SEC_CUMULATIVE_CREDITS_2026_12_14.zip"}, {"fileName": "SEC_CUMULATIVE_CREDITS_2026_12_14.zip?x=1"}, null]}')
    check('only file names of the expected form are taken from the index', listed == {'2026-12-14': 'SEC_CUMULATIVE_CREDITS_2026_12_14.zip'}, listed)
except Exception as e:  # noqa: BLE001
    check('only file names of the expected form are taken from the index', False, e)

shutil.rmtree(TMP, ignore_errors=True)
print()
if failures:
    print('%d FAILED: %s' % (len(failures), '; '.join(failures)))
    sys.exit(1)
print('all CDS-reader tests passed')
