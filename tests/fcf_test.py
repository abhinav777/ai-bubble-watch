#!/usr/bin/env python3
"""scripts/fcf.py on made-up filings, with no network: the twelve-month arithmetic, the choice of capex tag,
the seven-day rule and what happens when SEC does not answer. Run from the repository root:  python3 tests/fcf_test.py"""
import json
import os
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.mkdtemp(prefix='abw-fcf-')
os.makedirs(os.path.join(TMP, 'data'))
os.environ['ABW_ROOT'] = TMP
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import fcf  # noqa: E402

failures = []


def check(name, cond, detail=''):
    if not cond:
        failures.append(name)
    print(('ok   ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)) if detail and not cond else ''))


def fact(start, end, val, filed):
    return {'start': start, 'end': end, 'val': val, 'filed': filed, 'form': '10-Q'}


BN = 1e9
# a calendar-year company that files year-to-date figures: 2025 full year, nine months of 2025 and of 2026, and 2024 pieces for the year before
YTD_CASH = [fact('2024-01-01', '2024-12-31', 90 * BN, '2025-02-01'), fact('2024-01-01', '2024-09-30', 65 * BN, '2024-10-30'),
            fact('2025-01-01', '2025-12-31', 120 * BN, '2026-02-01'), fact('2025-01-01', '2025-09-30', 85 * BN, '2025-10-30'),
            fact('2025-01-01', '2025-09-30', 86 * BN, '2026-10-30'),  # restated a year later: the later filing wins
            fact('2026-01-01', '2026-09-30', 110 * BN, '2026-10-30'), fact('2026-07-01', '2026-09-30', 40 * BN, '2026-10-30')]
YTD_CAPEX = [fact('2024-01-01', '2024-12-31', 40 * BN, '2025-02-01'), fact('2024-01-01', '2024-09-30', 28 * BN, '2024-10-30'),
             fact('2025-01-01', '2025-12-31', 70 * BN, '2026-02-01'), fact('2025-01-01', '2025-09-30', 48 * BN, '2025-10-30'),
             fact('2026-01-01', '2026-09-30', 95 * BN, '2026-10-30')]
# a company that reports the twelve months directly, under the other capex tag; its old tag stopped in 2017
TTM_CASH = [fact('2025-10-01', '2026-09-30', 168.3 * BN, '2026-10-30'), fact('2024-10-01', '2025-09-30', 130.7 * BN, '2025-10-30'), fact('2026-01-01', '2026-09-30', 113 * BN, '2026-10-30')]
TTM_CAPEX_NEW = [fact('2025-10-01', '2026-09-30', 215.2 * BN, '2026-10-30'), fact('2024-10-01', '2025-09-30', 120.1 * BN, '2025-10-30')]
TTM_CAPEX_OLD = [fact('2016-01-01', '2016-12-31', 6.7 * BN, '2017-02-10')]
calls = []


def answers(broken=None):
    def get(url):
        calls.append(url)
        cik, tag = url.split('/CIK')[1].split('/')[0], url.rsplit('/', 1)[1][:-5]
        if broken and cik == broken:
            return 403, 'Undeclared Automated Tool'
        if tag == 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations':
            return 404, ''
        direct = cik == '0001018724'
        if tag == 'NetCashProvidedByUsedInOperatingActivities':
            facts = TTM_CASH if direct else YTD_CASH
        elif tag == 'PaymentsToAcquirePropertyPlantAndEquipment':
            facts = TTM_CAPEX_OLD if direct else YTD_CAPEX
        else:
            if not direct:
                return 404, ''
            facts = TTM_CAPEX_NEW
        return 200, json.dumps({'units': {'USD': facts}})
    return get


out = []
code = fcf.main([], get=answers(), today='2026-12-11', out=out.append)
d = json.load(open(os.path.join(TMP, 'data', 'fcf.json')))
by = {r['name']: r for r in d['companies']}
check('a first run writes the file', code == 0 and out[0].startswith('OK ') and len(d['companies']) == 5, out[:1])
m = by['Microsoft']
check('year to date + previous year - the same span a year earlier', (m['cash_from_operations'], m['capex'], m['fcf']) == (144.0, 117.0, 27.0), m)
check('a restated figure from the later filing is the one used', m['cash_from_operations'] == 110 + 120 - 86)
check('the year before is put together the same way', m['year_earlier'] and (m['year_earlier']['period_end'], m['year_earlier']['cash_from_operations'], m['year_earlier']['capex']) == ('2025-09-30', 111.0, 60.0), m['year_earlier'])
a = by['Amazon']
check('a reported twelve-month figure is used as it stands', (a['cash_from_operations'], a['capex'], a['fcf']) == (168.3, 215.2, -46.9), a)
check('the capex tag in current use is chosen over one last used years ago', a['sources'][1].endswith('PaymentsToAcquireProductiveAssets.json'), a['sources'])
check('the total adds the five companies', d['total']['fcf'] == round(4 * 27.0 - 46.9, 1) and d['total']['year_earlier']['capex'] == round(4 * 60.0 + 120.1, 1), d['total'])
check('the sentence gives each company and the comparison', 'Amazon -$46.9bn' in out[1] and 'Microsoft $27.0bn' in out[1] and 'a year earlier' in out[1] and out[1].endswith('.'), out[1])
check('one request a tag, none repeated', len(calls) == len(set(calls)) and all(u.startswith('https://data.sec.gov/api/xbrl/companyconcept/CIK') for u in calls), len(calls))

calls.clear(); out.clear()
code = fcf.main([], get=answers(), today='2026-12-15', out=out.append)
check('a file fetched under seven days ago is kept and no request is made', code == 0 and out[0].startswith('KEPT ') and not calls and 'Amazon -$46.9bn' in out[1], out[:1])
out.clear()
code = fcf.main([], get=answers(), today='2026-12-18', out=out.append)
check('after seven days it is fetched again', code == 0 and out[0].startswith('OK ') and json.load(open(os.path.join(TMP, 'data', 'fcf.json')))['fetched'] == '2026-12-18', out[:1])
before = open(os.path.join(TMP, 'data', 'fcf.json')).read()
out.clear()
code = fcf.main(['--force'], get=answers(broken='0001326801'), today='2026-12-19', out=out.append)
check('a refusal from SEC is reported and leaves the stored file alone', code == 3 and out[0].startswith('FAILED ') and '403' in out[0] and open(os.path.join(TMP, 'data', 'fcf.json')).read() == before, out[:1])
check('and the stored sentence is still printed', len(out) == 2 and 'fetched 2026-12-18' in out[1], out)
out.clear(); calls.clear()
code = fcf.main(['--print'], get=answers(), today='2026-12-19', out=out.append)
check('--print reads the stored file and asks SEC nothing', code == 0 and not calls and out[0].startswith('KEPT '), out[:1])
check('a span that cannot be completed gives nothing rather than a guess', fcf.trailing(fcf.periods([fact('2026-01-01', '2026-09-30', 1, '2026-10-30')]), '2026-09-30') is None)

shutil.rmtree(TMP, ignore_errors=True)
if failures:
    print('\n%d cash-flow check(s) failed: %s' % (len(failures), ', '.join(failures)))
    sys.exit(1)
print('\nall cash-flow tests passed')
