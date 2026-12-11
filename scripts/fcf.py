#!/usr/bin/env python3
"""Free cash flow after capital spending at the five hyperscalers, from the numbers they file with the SEC.

For each company: cash from operations minus purchases of property and equipment over the last four reported
quarters, and the same a year earlier. The numbers are the tagged (XBRL) cash-flow lines of each 10-Q and 10-K,
read from SEC's data service, so nothing here is typed by hand or by a model. It is context for signal B1:
it shows whether the build-out is still paid for out of cash flow. It does not set a color.

  python3 scripts/fcf.py                 refresh data/fcf.json if it is more than 7 days old, then print the summary
  python3 scripts/fcf.py --force         refresh now
  python3 scripts/fcf.py --print         print the summary of the stored file; no request is made

First line printed: OK ..., KEPT ... (the stored file is recent enough), or FAILED ... (exit code 3; the stored file is left alone).
Makes ten requests to data.sec.gov, one a second.
"""
import datetime
import json
import os
import subprocess
import sys
import time

ROOT = os.environ.get('ABW_ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # ABW_ROOT is for the tests
OUT = os.path.join(ROOT, 'data', 'fcf.json')
UA = 'Mozilla/5.0 (compatible; research-monitor/1.0)'  # the client name data.sec.gov accepts; see item 8 of docs/routine-prompt.md
COMPANIES = [('Microsoft', '0000789019'), ('Alphabet', '0001652044'), ('Amazon', '0001018724'), ('Meta', '0001326801'), ('Oracle', '0001341439')]
CASH = ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations']
CAPEX = ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets']
DEFINITION = ('Cash from operations minus purchases of property and equipment over the last four reported quarters, in billions of US dollars, '
              'from the tagged cash-flow lines of each company\'s 10-Q and 10-K at SEC. Finance leases and proceeds from equipment sales are left out, '
              'so a company\'s own "free cash flow" may differ.')


def fetch(url):
    """(status, text) for one request to SEC's data service."""
    p = subprocess.run(['curl', '-s', '-m', '40', '-A', UA, '-w', '\n%{http_code}', url], capture_output=True, text=True)
    body, _, code = p.stdout.rpartition('\n')
    return (int(code) if code.isdigit() else 0), body


def day(s):
    return datetime.date.fromisoformat(s)


def periods(facts):
    """{(start, end): value} for the facts that cover a span of time, keeping the latest filing's figure for each span."""
    out = {}
    for f in sorted(facts, key=lambda f: f.get('filed', '')):
        if f.get('start') and f.get('end') and isinstance(f.get('val'), (int, float)):
            out[(f['start'], f['end'])] = f['val']
    return out


def near(a, b, slack=10):
    return abs((day(a) - day(b)).days) <= slack


def trailing(spans, end):
    """The twelve months ending on `end`: a reported twelve-month figure if there is one, otherwise
    year to date + the previous full year - the same year to date a year earlier. None when a piece is missing."""
    for (s, e), v in spans.items():
        if e == end and 350 <= (day(e) - day(s)).days <= 380:
            return v
    ytd = [(s, v) for (s, e), v in spans.items() if e == end and (day(e) - day(s)).days < 350]
    for s, v in sorted(ytd):  # the earliest start is the year-to-date span
        year_before = [(s2, e2, v2) for (s2, e2), v2 in spans.items() if 350 <= (day(e2) - day(s2)).days <= 380 and near(e2, (day(s) - datetime.timedelta(days=1)).isoformat())]
        same_span = [v3 for (s3, e3), v3 in spans.items() if near(s3, (day(s) - datetime.timedelta(days=365)).isoformat()) and near(e3, (day(end) - datetime.timedelta(days=365)).isoformat())]
        if year_before and same_span:
            return v + year_before[0][2] - same_span[0]
    return None


def latest_end(spans):
    ends = [e for (s, e) in spans if (day(e) - day(s)).days >= 80]
    return max(ends) if ends else None


def concept(cik, tags, get):
    """The spans of whichever tag the company used most recently, with the address they came from."""
    best = None
    for tag in tags:
        url = 'https://data.sec.gov/api/xbrl/companyconcept/CIK%s/us-gaap/%s.json' % (cik, tag)
        code, body = get(url)
        if code == 404:
            continue  # the company never used this tag
        if code != 200:
            raise IOError('%s answered %s' % (url, code or 'nothing'))
        spans = periods(json.loads(body).get('units', {}).get('USD', []))
        end = latest_end(spans)
        if end and (best is None or end > best[0]):
            best = (end, spans, url)
    if best is None:
        raise IOError('no cash-flow line found for CIK %s under %s' % (cik, ' or '.join(tags)))
    return best


def company(name, cik, get):
    cash_end, cash, cash_url = concept(cik, CASH, get)
    capex_end, capex, capex_url = concept(cik, CAPEX, get)
    end = min(cash_end, capex_end)
    prior = next((e for (s, e) in sorted(cash, key=lambda k: k[1]) if near(e, (day(end) - datetime.timedelta(days=365)).isoformat())), None)
    now = (trailing(cash, end), trailing(capex, end))
    then = (trailing(cash, prior), trailing(capex, prior)) if prior else (None, None)
    if None in now:
        raise IOError('%s: the twelve months to %s could not be put together from the filed spans' % (name, end))
    bn = lambda v: None if v is None else round(v / 1e9, 1)  # noqa: E731
    row = {'name': name, 'cik': cik, 'period_end': end, 'cash_from_operations': bn(now[0]), 'capex': bn(now[1]), 'fcf': bn(now[0] - now[1]),
           'year_earlier': None, 'sources': [cash_url, capex_url]}
    if None not in then:
        row['year_earlier'] = {'period_end': prior, 'cash_from_operations': bn(then[0]), 'capex': bn(then[1]), 'fcf': bn(then[0] - then[1])}
    return row


def build(get, today, pause=1.0):
    rows = []
    for name, cik in COMPANIES:
        slow = lambda url: (time.sleep(pause), get(url))[1]  # noqa: E731
        rows.append(company(name, cik, slow))
    both = [r for r in rows if r['year_earlier']]
    total = {'fcf': round(sum(r['fcf'] for r in rows), 1), 'capex': round(sum(r['capex'] for r in rows), 1),
             'cash_from_operations': round(sum(r['cash_from_operations'] for r in rows), 1)}
    if len(both) == len(rows):
        total['year_earlier'] = {k: round(sum(r['year_earlier'][k] for r in rows), 1) for k in ('fcf', 'capex', 'cash_from_operations')}
    return {'fetched': today, 'unit': 'USD bn', 'definition': DEFINITION, 'companies': rows, 'total': total}


def summary(d):
    """One sentence for B1's reading."""
    money = lambda v: ('-$%.1fbn' % -v) if v < 0 else ('$%.1fbn' % v)  # noqa: E731
    parts = ['%s %s' % (r['name'], money(r['fcf'])) for r in d['companies']]
    t = d['total']
    s = 'Free cash flow after capex, last four reported quarters (SEC data, fetched %s): %s; together %s on capex of %s' % (
        d['fetched'], ', '.join(parts), money(t['fcf']), money(t['capex']))
    if t.get('year_earlier'):
        s += ', against %s on capex of %s a year earlier' % (money(t['year_earlier']['fcf']), money(t['year_earlier']['capex']))
    return s + '.'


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
            out('FAILED data/fcf.json is missing or unreadable')
            return 3
        out('KEPT data/fcf.json fetched %s' % old.get('fetched'))
        out(summary(old))
        return 0
    if old and '--force' not in argv and (day(today) - day(old.get('fetched', '2000-01-01'))).days < 7:
        out('KEPT data/fcf.json fetched %s, less than 7 days ago' % old['fetched'])
        out(summary(old))
        return 0
    try:
        new = build(get, today, 0 if get is not fetch else 1.0)
    except (IOError, ValueError, KeyError) as e:
        out('FAILED %s' % e)
        if old:
            out(summary(old))
        return 3
    with open(OUT, 'w') as f:
        json.dump(new, f, ensure_ascii=False, indent=2)
        f.write('\n')
    out('OK data/fcf.json written: %d companies, latest period %s' % (len(new['companies']), max(r['period_end'] for r in new['companies'])))
    out(summary(new))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
