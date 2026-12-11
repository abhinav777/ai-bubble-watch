#!/usr/bin/env python3
"""Tests for scripts/sec_text.py. No network: the fetch is replaced by canned answers."""
import importlib.util
import io
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('sec_text', os.path.join(ROOT, 'scripts', 'sec_text.py'))
st = importlib.util.module_from_spec(spec)
spec.loader.exec_module(st)

CIK, ACC = '0001045810', '0001045810-26-000101'
FOLDER = 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/'

INDEX = '''<table class="tableFile" summary="Document Format Files">
<tr> <th scope="col">Seq</th> <th scope="col">Description</th> <th scope="col">Document</th> <th scope="col">Type</th> <th scope="col">Size</th> </tr>
<tr> <td scope="row">1</td> <td scope="row">10-Q</td> <td scope="row"><a href="/ix?doc=/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm">nvda-20261025.htm</a> &nbsp;&nbsp;<span style="color: green">iXBRL</span></td> <td scope="row">10-Q</td> <td scope="row">1665600</td> </tr>
<tr class="evenRow"> <td scope="row">2</td> <td scope="row">EX-31.1</td> <td scope="row"><a href="/Archives/edgar/data/1045810/000104581026000101/nvda2027q3ex311.htm">nvda2027q3ex311.htm</a></td> <td scope="row">EX-31.1</td> <td scope="row">7999</td> </tr>
<tr> <td scope="row">3</td> <td scope="row">PRESS RELEASE</td> <td scope="row"><a href="/Archives/edgar/data/1045810/000104581026000101/q3pr.htm">q3pr.htm</a></td> <td scope="row">EX-99.1</td> <td scope="row">50123</td> </tr>
<tr class="evenRow"> <td scope="row">11</td> <td scope="row">NVDA LOGO</td> <td scope="row"><a href="/Archives/edgar/data/1045810/000104581026000101/nvda-20261025_g1.jpg">nvda-20261025_g1.jpg</a></td> <td scope="row">GRAPHIC</td> <td scope="row">7474</td> </tr>
<tr> <td scope="row">&nbsp;</td> <td scope="row">Complete submission text file</td> <td scope="row"><a href="/Archives/edgar/data/1045810/000104581026000101/0001045810-26-000101.txt">0001045810-26-000101.txt</a></td> <td scope="row">&nbsp;</td> <td scope="row">9421839</td> </tr>
<tr> <td scope="row">9</td> <td scope="row">bad</td> <td scope="row"><a href="/x">../../etc/passwd</a></td> <td scope="row">EX-1</td> <td scope="row">1</td> </tr>
</table>'''

DOC = ('<html><head><title>nvda</title><style>p{color:red}</style></head><body>'
       '<div style="display:none"><ix:header><ix:hidden>HIDDEN FACTS going concern</ix:hidden></ix:header></div>'
       '<!-- a comment about substantial doubt -->'
       '<p>Two direct customers ac<span>counted</span> for 23% and 16% of total&nbsp;revenue.</p>'
       '<table><tr><td>Accounts receivable, net</td><td>$</td><td><ix:nonFraction name="x">81,033</ix:nonFraction></td></tr></table>'
       '<p>The Company&#8217;s developed technology has a useful\n   life of five years &#8212; see Note 5.</p>'
       '<script>var x = "event of default";</script>'
       '<p>Accounted FOR again here, and accounted for a third time.</p>'
       '</body></html>')

failures = []


def check(name, cond, detail=''):
    if not cond:
        failures.append(name)
    print(('ok   ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)) if detail and not cond else ''))


def run(args, answers):
    """Run main() with canned answers: a dict of url -> (code, body). Returns (exit code, output, urls asked)."""
    asked = []

    def fake(url):
        asked.append(url)
        return answers.get(url, ('404', b''))

    real, st.fetch = st.fetch, fake
    try:
        buf = io.StringIO()
        rc = st.main(args, out=buf)
    finally:
        st.fetch = real
    return rc, buf.getvalue(), asked


# identifiers
check('ids with dashes', st.ids(CIK, ACC) == ('1045810', '000104581026000101', ACC))
check('ids without dashes', st.ids('1045810', '000104581026000101') == ('1045810', '000104581026000101', ACC))
try:
    st.ids(CIK, '12345')
    check('ids rejects a short accession number', False)
except ValueError:
    check('ids rejects a short accession number', True)

# text
t = st.to_text(DOC)
check('hidden XBRL header dropped', 'HIDDEN' not in t and 'going concern' not in t, t)
check('comments, scripts, styles and the head dropped', 'substantial doubt' not in t and 'event of default' not in t and 'color:red' not in t and 'nvda' not in t, t)
check('a tag inside a word does not split it', 'accounted for 23% and 16% of total revenue' in t, t)
check('table cells stay apart', 'Accounts receivable, net $ 81,033' in t, t)
check('entities and quotes made plain', "The Company's developed technology has a useful life of five years - see Note 5." in t, t)
check('bytes in cp1252 are read', 'café' in st.to_text('<p>café</p>'.encode('cp1252')))

# find
n, p = st.find(t, 'ACCOUNTED   for', window=20, most=5)
check('find ignores case and spacing', n == 3, (n, p))
check('find marks cut passages', all('...' in x for x in p), p)
n, p = st.find(t, 'accounted for', window=20, most=1)
check('find counts all but shows the most asked', n == 3 and len(p) == 1, (n, p))
n, p = st.find(t, 'accounted for', window=5000, most=5)
check('overlapping matches share one passage', n == 3 and len(p) == 1 and p[0] == t, (n, p))
check('find reports an absence', st.find(t, 'going concern') == (0, []))
check('find matches a curly apostrophe typed either way', st.find(t, 'Company’s developed')[0] == 1 and st.find(t, "Company's developed")[0] == 1)
check('find with an empty phrase', st.find(t, '   ') == (0, []))

# index
rows = st.parse_index(INDEX)
check('index rows', [r['name'] for r in rows] == ['nvda-20261025.htm', 'nvda2027q3ex311.htm', 'q3pr.htm', 'nvda-20261025_g1.jpg', '0001045810-26-000101.txt'], rows)
check('index types and sizes', rows[0]['type'] == '10-Q' and rows[0]['size'] == '1665600' and rows[2]['type'] == 'EX-99.1', rows[:3])
check('unsafe document names are left out', all('/' not in r['name'] for r in rows))
check('choose the primary document', st.choose(rows)['name'] == 'nvda-20261025.htm')
check('choose by exact type', st.choose(rows, 'ex-99.1')['name'] == 'q3pr.htm')
check('choose by type prefix', st.choose(rows, 'EX-99')['name'] == 'q3pr.htm')
check('choose a missing type', st.choose(rows, 'EX-10.1') is None)

# main
IDX = FOLDER + ACC + '-index.htm'
ok = {IDX: ('200', INDEX.encode()), FOLDER + 'nvda-20261025.htm': ('200', DOC.encode()), FOLDER + 'q3pr.htm': ('200', b'<p>Record revenue of $57.0 billion</p>')}

rc, o, asked = run([CIK, ACC, '--find', 'useful life', '--find', 'going concern'], ok)
check('primary document read through the index', rc == 0 and asked == [IDX, FOLDER + 'nvda-20261025.htm'], (rc, asked))
check('status line comes first', o.startswith('OK ' + FOLDER + 'nvda-20261025.htm | '), o[:120])
check('matches and absences reported', 'FIND "useful life": 1 match, 1 shown' in o and 'FIND "going concern": 0 matches, 0 shown' in o, o)

rc, o, asked = run([CIK, ACC, '--doc', 'nvda-20261025.htm', '--head', '40'], ok)
check('a named document needs one request', rc == 0 and asked == [FOLDER + 'nvda-20261025.htm'], asked)
check('head printed', '\nHEAD: Two direct customers accounted for 23% a...\n' in o, o)

rc, o, asked = run([CIK, ACC, '--type', 'EX-99.1', '--head', '100'], ok)
check('an exhibit read by type', rc == 0 and asked[-1] == FOLDER + 'q3pr.htm' and 'Record revenue of $57.0 billion' in o, (rc, asked, o))

rc, o, asked = run([CIK, ACC, '--list'], ok)
check('list', rc == 0 and o.startswith('OK ' + IDX + ' | 5 documents') and '3 | EX-99.1 | q3pr.htm | 50123 bytes | PRESS RELEASE' in o and asked == [IDX], o)

rc, o, _ = run([CIK, ACC, '--type', 'EX-10.1', '--head', '10'], ok)
check('a missing type is not found', rc == 4 and o.startswith('NOTFOUND ') and 'EX-99.1' in o, (rc, o))

rc, o, _ = run([CIK, ACC, '--doc', 'x.htm', '--find', 'a'], {FOLDER + 'x.htm': ('403', b'<title>SEC.gov | Request Rate Threshold Exceeded</title> Undeclared Automated Tool')})
check('a refusal by SEC is reported as refused', rc == 3 and o.startswith('REFUSED ') and 'declared reader' in o, (rc, o))
rc, o, _ = run([CIK, ACC, '--doc', 'x.htm', '--find', 'a'], {FOLDER + 'x.htm': ('403', b'connect_rejected')})
check('a refusal by the network is reported as refused', rc == 3 and o.startswith('REFUSED ') and 'declared reader' not in o, (rc, o))
rc, o, _ = run([CIK, ACC, '--doc', 'x.htm', '--find', 'a'], {})
check('a missing document is not found', rc == 4 and o.startswith('NOTFOUND '), (rc, o))
rc, o, _ = run([CIK, ACC, '--doc', 'x.htm', '--find', 'a'], {FOLDER + 'x.htm': ('000', b'')})
check('no answer is a failure, not an absence', rc == 3 and o.startswith('FAILED '), (rc, o))
rc, o, _ = run([CIK, ACC, '--find', 'a'], {IDX: ('503', b'')})
check('a failing index stops the run', rc == 3 and o.startswith('FAILED ') and 'HTTP 503' in o, (rc, o))
rc, o, asked = run([CIK, ACC, '--doc', 'report.pdf', '--find', 'a'], {})
check('a PDF is not fetched', rc == 3 and 'not a text document' in o and asked == [], (rc, o, asked))
rc, o, _ = run([CIK, ACC, '--doc', 'x.htm', '--find', 'a'], {FOLDER + 'x.htm': ('200', b'%PDF-1.7 ...')})
check('PDF content is not read as text', rc == 3 and 'not a text document' in o, (rc, o))
rc, o, asked = run([CIK, ACC, '--doc', '../../x', '--find', 'a'], ok)
check('an unsafe document name is refused', rc == 2 and o.startswith('USAGE ') and asked == [], (rc, o))
rc, o, asked = run(['abc', 'nope', '--list'], ok)
check('bad identifiers are a usage error', rc == 2 and o.startswith('USAGE ') and asked == [], (rc, o))
rc, o, _ = run([CIK, ACC, '--doc', 'nvda-20261025.htm', '--head', '5000', '--limit', '120'], ok)
check('output is capped', rc == 0 and 'TRUNCATED at 120 characters' in o and len(o) < 260, (len(o), o))
rc, o, _ = run([CIK, ACC, '--doc', 'nvda-20261025.htm'], ok)
check('nothing asked for is said plainly', rc == 0 and 'Nothing asked for' in o, o)

# identity: none of its own unless the person running it sets one
saved = os.environ.pop('SEC_USER_AGENT', None)
try:
    cmd = st.curl_command('/tmp/x', 'https://www.sec.gov/')
    check('no identity is sent by default', '-A' not in cmd and '-H' not in cmd and cmd[-1] == 'https://www.sec.gov/', cmd)
    os.environ['SEC_USER_AGENT'] = 'Example Reader reader@example.org'
    cmd = st.curl_command('/tmp/x', 'https://www.sec.gov/')
    check('a declared identity is passed through', cmd[cmd.index('-A') + 1] == 'Example Reader reader@example.org', cmd)
finally:
    os.environ.pop('SEC_USER_AGENT', None)
    if saved is not None:
        os.environ['SEC_USER_AGENT'] = saved

if failures:
    print('\n%d filing-reader test(s) failed: %s' % (len(failures), ', '.join(failures)))
    sys.exit(1)
print('\nall filing-reader tests passed')
