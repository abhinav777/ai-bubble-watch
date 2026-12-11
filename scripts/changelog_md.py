#!/usr/bin/env python3
"""Write docs/CHANGELOG.md from the changelog array in data/framework.json.

The array is the record; the document is a copy for reading on GitHub. Run this
after adding an entry to the array, so the copy cannot fall behind:

  python3 scripts/changelog_md.py           rewrites docs/CHANGELOG.md
  python3 scripts/changelog_md.py --check   changes nothing; exit code 1 if the document is out of step

An entry is {"date": "YYYY-MM-DD", "t": "<text>"} with an optional "title" or a
"signals" list, either of which is shown in brackets after the date.
"""
import json
import os
import sys

ROOT = os.environ.get('ABW_ROOT') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # ABW_ROOT is for the tests
HEAD = ('# Changelog\n\n'
        'Changes to the rules, the data sources and the dashboard, newest first. This file is written from the `changelog` array in '
        '`data/framework.json` by `scripts/changelog_md.py`; daily readings live in `data/runs.json` and the briefs.\n')


def render(fw):
    """The document's text. Newest date first; within a date, the entry added last comes first, as on the dashboard."""
    entries = [(i, c) for i, c in enumerate(fw.get('changelog') or []) if isinstance(c, dict)]
    entries.sort(key=lambda x: (str(x[1].get('date') or ''), x[0]), reverse=True)
    out = [HEAD]
    for _, c in entries:
        label = str(c.get('title') or '').strip()
        if not label and isinstance(c.get('signals'), list):
            label = ', '.join(str(s) for s in c['signals'])
        out.append('## %s%s\n\n%s\n' % (c.get('date'), ' (%s)' % label if label else '', str(c.get('t') or '').strip()))
    return '\n'.join(out)


def main(argv):
    with open(os.path.join(ROOT, 'data', 'framework.json')) as f:
        want = render(json.load(f))
    path = os.path.join(ROOT, 'docs', 'CHANGELOG.md')
    have = open(path).read() if os.path.exists(path) else ''
    if '--check' in argv:
        if have != want:
            print('docs/CHANGELOG.md is out of step with data/framework.json: run python3 scripts/changelog_md.py')
            return 1
        print('docs/CHANGELOG.md matches data/framework.json')
        return 0
    if have != want:
        with open(path, 'w') as f:
            f.write(want)
        print('docs/CHANGELOG.md rewritten')
    else:
        print('docs/CHANGELOG.md already matches')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
