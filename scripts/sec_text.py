#!/usr/bin/env python3
"""Read one document of an SEC filing and print only the passages asked for.

The scheduled runs use this to read what a filing says, not only that it was
made. It needs the standard library and curl, nothing else.

  python3 scripts/sec_text.py CIK ACCESSION --list
  python3 scripts/sec_text.py CIK ACCESSION --find "going concern" --find "accounted for"
  python3 scripts/sec_text.py CIK ACCESSION --type EX-99.1 --head 6000
  python3 scripts/sec_text.py CIK ACCESSION --doc nvda-20261025.htm --find "useful life" --max 5

Without --doc or --type it reads the filing's primary document.

The first line printed is always the status of the request:

  OK        the document was read; what was asked for follows
  REFUSED   SEC or the network refused the request      (exit code 3)
  FAILED    the request failed for another reason        (exit code 3)
  NOTFOUND  SEC has no such filing or document           (exit code 4)

A phrase with 0 matches under an OK line is a real absence: the text was read
and the words are not in it. Under any other status nothing was read.

SEC asks automated readers to say who they are. The scheduled runs do that
through their environment, so this script sends no identity of its own. To run
it anywhere else, set SEC_USER_AGENT to your own name and contact address, as
SEC describes at https://www.sec.gov/os/accessing-edgar-data
"""
import argparse
import html
import os
import re
import subprocess
import sys
import tempfile
import time

BASE = 'https://www.sec.gov/Archives/edgar/data'
SAFE_NAME = r'[A-Za-z0-9._-]+'
# Tags that sit inside a word or a sentence: removing them must not add a space.
INLINE = r'span|font|b|i|u|em|strong|a|sup|sub|small|ix:[a-z]+'
NOT_TEXT = ('.pdf', '.jpg', '.jpeg', '.gif', '.png', '.zip', '.xlsx', '.xls')
HEAD_CAP = 12000
_last_request = [0.0]


def ids(cik, accession):
    """('0001045810', '0001045810-26-000101') -> ('1045810', '000104581026000101', '0001045810-26-000101')."""
    c = re.sub(r'\D', '', cik or '')
    a = re.sub(r'\D', '', accession or '')
    if not c or len(a) != 18:
        raise ValueError('the CIK must be digits and the accession number 18 digits, with or without dashes')
    return str(int(c)), a, '%s-%s-%s' % (a[:10], a[10:12], a[12:])


def curl_command(tmp, url):
    cmd = ['curl', '-s', '-L', '-m', '60', '-o', tmp, '-w', '%{http_code}']
    ua = os.environ.get('SEC_USER_AGENT')
    if ua:
        cmd += ['-A', ua]
    return cmd + [url]


def fetch(url):
    """Return (http code as text, body bytes). At most one request a second; one retry on 429, 5xx or no answer."""
    code, body = '000', b''
    for attempt in (1, 2):
        wait = 1.0 - (time.time() - _last_request[0])
        if wait > 0:
            time.sleep(wait)
        fd, tmp = tempfile.mkstemp()
        os.close(fd)
        try:
            done = subprocess.run(curl_command(tmp, url), capture_output=True, text=True, timeout=90)
            code = (done.stdout or '').strip()[-3:] or '000'
            with open(tmp, 'rb') as f:
                body = f.read()
        except Exception:
            code, body = '000', b''
        finally:
            _last_request[0] = time.time()
            try:
                os.remove(tmp)
            except OSError:
                pass
        if not (code in ('000', '429') or code.startswith('5')):
            break
        if attempt == 1:
            time.sleep(2)
    return code, body


def problem(code, body, url):
    """Status line and exit code for a request that did not return a document."""
    if code == '404':
        return 'NOTFOUND %s | HTTP 404' % url, 4
    if code == '403':
        why = 'SEC did not accept this client as a declared reader' if b'Undeclared Automated Tool' in body else 'the request was refused'
        return 'REFUSED %s | HTTP 403 | %s' % (url, why), 3
    if code == '429':
        return 'REFUSED %s | HTTP 429 | too many requests' % url, 3
    if code == '000':
        return 'FAILED %s | no answer (network or proxy)' % url, 3
    return 'FAILED %s | HTTP %s' % (url, code), 3


def to_text(raw):
    """HTML (or text) to plain text on one line, with ordinary quotes and dashes."""
    if isinstance(raw, bytes):
        try:
            s = raw.decode('utf-8')
        except UnicodeDecodeError:
            s = raw.decode('cp1252', 'replace')
    else:
        s = raw
    s = re.sub(r'(?is)<!--.*?-->', ' ', s)
    s = re.sub(r'(?is)<(script|style|head|ix:header)\b.*?</\1\s*>', ' ', s)
    s = re.sub(r'(?i)</?(?:%s)\b[^>]*>' % INLINE, '', s)
    s = re.sub(r'(?s)<[^>]+>', ' ', s)
    s = html.unescape(s)
    for a, b in (('‘', "'"), ('’', "'"), ('“', '"'), ('”', '"'),
                 ('–', '-'), ('—', '-'), (' ', ' '), ('​', '')):
        s = s.replace(a, b)
    return re.sub(r'\s+', ' ', s).strip()


def find(text, phrase, window=300, most=3):
    """Return (number of matches, passages). Case and spacing do not matter."""
    words = to_text(phrase).split()
    if not words:
        return 0, []
    hits = list(re.finditer(r'\s+'.join(re.escape(w) for w in words), text, re.I))
    passages, covered = [], -1
    for m in hits:
        if len(passages) >= most:
            break
        if m.start() < covered:
            continue
        a, b = max(0, m.start() - window), min(len(text), m.end() + window)
        if a > 0:
            sp = text.find(' ', a, m.start())
            a = sp + 1 if sp >= 0 else a
        if b < len(text):
            sp = text.rfind(' ', m.end(), b)
            b = sp if sp > m.end() else b
        passages.append(('...' if a > 0 else '') + text[a:b] + ('...' if b < len(text) else ''))
        covered = b
    return len(hits), passages


def parse_index(page):
    """Rows of a filing's index page: sequence, description, document name, type, size."""
    s = page.decode('utf-8', 'replace') if isinstance(page, bytes) else page
    rows = []
    for tr in re.findall(r'(?is)<tr\b[^>]*>(.*?)</tr>', s):
        cells = re.findall(r'(?is)<td\b[^>]*>(.*?)</td>', tr)
        if len(cells) < 5:
            continue
        link = re.search(r'(?is)<a\b[^>]*>(.*?)</a>', cells[2])
        if not link:
            continue
        name = to_text(link.group(1))
        if not re.fullmatch(SAFE_NAME, name):
            continue
        rows.append({'seq': to_text(cells[0]), 'desc': to_text(cells[1]), 'name': name,
                     'type': to_text(cells[3]), 'size': to_text(cells[4])})
    return rows


def choose(rows, kind=None):
    """The document of the given type (exact, then by prefix), or the primary document."""
    if kind:
        k = kind.strip().upper()
        for r in rows:
            if r['type'].upper() == k:
                return r
        for r in rows:
            if r['type'].upper().startswith(k):
                return r
        return None
    for r in rows:
        if r['seq'] == '1':
            return r
    return rows[0] if rows else None


def main(argv=None, out=None):
    out = out or sys.stdout
    ap = argparse.ArgumentParser(description='Read one document of an SEC filing and print the passages asked for.')
    ap.add_argument('cik', help='company CIK, with or without leading zeros')
    ap.add_argument('accession', help='accession number, with or without dashes')
    ap.add_argument('--list', action='store_true', help="list the filing's documents and stop")
    ap.add_argument('--doc', help='document name, as the filing index or the submissions file gives it')
    ap.add_argument('--type', help='document type to read instead, for example EX-99.1')
    ap.add_argument('--find', action='append', default=[], metavar='PHRASE', help='print passages around this phrase; repeatable')
    ap.add_argument('--head', type=int, default=0, metavar='N', help='print the first N characters of the text')
    ap.add_argument('--window', type=int, default=300, help='characters shown on each side of a match (default 300)')
    ap.add_argument('--max', type=int, default=3, help='passages shown for each phrase (default 3)')
    ap.add_argument('--limit', type=int, default=20000, help='most characters printed in all (default 20000)')
    a = ap.parse_args(argv)

    def say(*lines):
        text = '\n'.join(lines)
        if len(text) > a.limit:
            text = text[:a.limit] + '\nTRUNCATED at %d characters: ask for fewer phrases, a lower --max or a smaller --window' % a.limit
        print(text, file=out)

    try:
        cik, nodash, dashed = ids(a.cik, a.accession)
    except ValueError as e:
        say('USAGE %s' % e)
        return 2
    if a.doc and not re.fullmatch(SAFE_NAME, a.doc):
        say('USAGE the document name may hold only letters, digits, dots, dashes and underscores')
        return 2
    folder = '%s/%s/%s/' % (BASE, cik, nodash)
    name = a.doc

    if a.list or not name:
        url = folder + dashed + '-index.htm'
        code, body = fetch(url)
        if code != '200':
            line, rc = problem(code, body, url)
            say(line)
            return rc
        rows = parse_index(body)
        if not rows:
            say('FAILED %s | the filing index listed no documents' % url)
            return 3
        if a.list:
            say('OK %s | %d documents' % (url, len(rows)),
                *['%s | %s | %s | %s bytes | %s' % (r['seq'] or '-', r['type'] or '-', r['name'], r['size'] or '?', r['desc'])
                  for r in rows])
            return 0
        pick = choose(rows, a.type)
        if not pick:
            say('NOTFOUND %s | no document of type %s in this filing; it has: %s'
                % (url, a.type, ', '.join(sorted({r['type'] for r in rows if r['type']}))))
            return 4
        name = pick['name']

    url = folder + name
    if name.lower().endswith(NOT_TEXT):
        say('FAILED %s | not a text document' % url)
        return 3
    code, body = fetch(url)
    if code != '200':
        line, rc = problem(code, body, url)
        say(line)
        return rc
    if body[:4] == b'%PDF':
        say('FAILED %s | not a text document' % url)
        return 3
    text = to_text(body)
    lines = ['OK %s | %d bytes | %d characters of text' % (url, len(body), len(text))]
    if a.head > 0:
        n = min(a.head, HEAD_CAP)
        lines.append('HEAD: ' + text[:n] + ('...' if len(text) > n else ''))
    for phrase in a.find:
        n, passages = find(text, phrase, max(0, a.window), max(1, a.max))
        lines.append('FIND "%s": %d match%s, %d shown' % (phrase, n, '' if n == 1 else 'es', len(passages)))
        lines.extend('  [%d] %s' % (k, p) for k, p in enumerate(passages, 1))
    if not a.find and a.head <= 0:
        lines.append('Nothing asked for: add --find "a phrase" or --head N.')
    say(*lines)
    return 0


if __name__ == '__main__':
    sys.exit(main())
