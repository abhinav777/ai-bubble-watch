# AI Bubble Watch

A daily, rule-based read on whether the AI investment boom is deflating. A fixed framework of 34 signals in seven pillars is scored after every US market close by an automated check (a Claude Code cloud routine). A second, pre-market watch alerts only when something would move a signal. The dashboard is at https://abhinav777.github.io/ai-bubble-watch/ and renders straight from the files in this repository.

## What this is, and what it is not

It is a research journal with rules. The stages are a rule-based classification on a dot-com template: 1 price break, 2 funding window closes, 3 revenue misses, 4 capex cliff, 5 credit event. They are a heuristic for organising evidence, not a validated model. There is one historical episode to compare against, the thresholds were set by judgment, and several signals move together, so the red count is not a count of independent confirmations.

Nothing here is investment advice.

## The signals

| Pillar | Signals | Role |
|---|---|---|
| A Price and market structure | 6 | Counted; any red sets Stage 1 |
| B Capex and guidance | 5 | Counted; sets Stages 3 and 4 |
| C Financing and credit | 5 | Counted; sets Stage 5 |
| D Demand and revenue | 5 | Counted; sets Stages 2 and 3 |
| E Sentiment and narrative | 4 | Counted; E4 can set Stage 2 |
| F Macro transmission | 5 | Amplifier only; never sets the stage |
| G Circularity | 4 | Reported as a level; its reds join the Stage 2 and 3 rules |

That is 34 signals. The red, yellow and green counts on the dashboard cover the 25 signals in pillars A to E. A signal whose source cannot be read is marked Not scored and left out of the counts for that day.

## How a day is scored

1. The daily check runs at 23:00 UTC on US trading days, after the close. It skips market holidays.
2. It reads prices, spreads, filings and wires. Every reading records whether its source was **opened** by the run or is only a **lead** from a search snippet. Only an opened primary, wire or specialist source can change a color. A source that refused the run is reported as "could not check", never as "not found".
3. Level signals change color only after two consecutive closes beyond a threshold.
4. Before anything is published, `scripts/validate.py` recomputes everything that can be recomputed and blocks the publish if a number does not follow from the data. The same check runs on every push.

The full rules are in [docs/routine-prompt.md](docs/routine-prompt.md), which is the exact text the daily check runs on. Every change to the rules is in [docs/CHANGELOG.md](docs/CHANGELOG.md), and the dashboard marks each rule change in its trend table, because rows scored before a change were not re-scored.

## Files

- `index.html`, `retro.html`, `assets/v2-app.js`, `assets/v2-retro.js`, `assets/v2.css`: the dashboard and the Retro page in the default layout. Plain HTML, CSS and JavaScript with no build step.
- `classic.html`, `classic-retro.html`, `assets/app.js`, `assets/retro.js`: the earlier layout, kept beside the default one. A Layout switch in every page header moves between the two. Both layouts read the same data and share `assets/style.css`, `assets/status.js` and `assets/theme.js`, the light/dark control in the page header (Auto follows the device; the choice is kept in the reader's browser).
- Presentation fields for the default layout: a short headline `h` and a direction mark `dir` (toward deflation, against it, neutral) on each event, and `read_parts` on each row, which is a headline plus the read cut into four parts of short labelled points. From Dec 11, 2026 the daily check writes them into `data/events.json` and `data/runs.json` itself, and the pre-market watch marks its own alerts; `scripts/split_read.py` slices the read at the sentence starts the check names, so no word is retyped. For earlier days they sit in `data/extra/events-extra.json` and `data/extra/reads.json`. A day or an event without them is shown plain, and a cut is set aside as soon as its read changes.
- `data/runs.json`: one record per scored close. Stage, counts, amplifier, circularity level, all 34 signal colors with their readings, a market snapshot, the public tracker readings, what changed, and the top developments.
- `data/events.json`: dated events that moved a signal or bear on the thesis.
- `data/concerns.json`: every specific worry with a deadline, settled against what happened. The first 28 were written with hindsight on Nov 4, 2026 and are flagged `backfilled`; the Retro page does not count them in its hit rate.
- `data/framework.json`: pillars, signals, thresholds, stage rules, source tiers, market holidays, rule-change dates, calendar and changelog.
- `data/status.json`: a heartbeat written by both routines, which feeds the dashboard header.
- `briefs/`: the full daily brief in Markdown, one file per run.
- `docs/`: the framework document, the two prompts, the changelog and periodic retrospectives.
- `scripts/validate.py`, `scripts/split_read.py`, `tests/`, `.github/workflows/validate.yml`: the checker, the cutter for the daily read, their tests and the dashboard tests.
- `LICENSE`, `LICENSE-DATA`, `SECURITY.md`: the two licenses and how to report a security problem. See the last two sections.
- `scripts/changelog_md.py`: writes `docs/CHANGELOG.md` from the changelog array in `data/framework.json`.
- `scripts/fcf.py`: writes `data/fcf.json`, the five hyperscalers' free cash flow after capex over the last four reported quarters, from the tagged cash-flow lines in their SEC filings. Context for signal B1; it sets no color.
- `scripts/cds.py`: writes `data/cds.json`, Oracle's five-year CDS spread day by day, from the public record of trades that DTCC's swap data repository publishes under SEC rules. Each trade is reported as a coupon plus an upfront payment; the script converts it to a spread with the standard quoting model, good to about 10bp. It is the first source for signal C1.
- `scripts/sec_text.py`: the reader the runs use to print the passages of an SEC filing. To use it yourself, set `SEC_USER_AGENT` to your own name and contact address first, as SEC asks of automated readers.

## Run it yourself

Serve the folder and open http://localhost:8000/ (opening `index.html` as a file will not work, because the page loads its data with `fetch`):

```bash
python3 -m http.server 8000
```

Check the data and the dashboard logic. Python 3.9 or newer and Node 18 or newer are enough; nothing needs installing:

```bash
python3 scripts/validate.py
python3 tests/validate_test.py
python3 tests/sec_text_test.py
python3 tests/docs_sync_test.py
python3 tests/fcf_test.py
python3 tests/cds_test.py
for f in tests/*.test.js; do node "$f"; done
```

## What can and cannot be reproduced

Can be recomputed from the stored data, and is, on every push:

- the red, yellow and green counts, the amplifier and the circularity level, for every row
- the stage, from the colors, for every row since the stage rule took its current form on Nov 11, 2026
- the colors of the price and rate signals (A1, A2, A3, A5, F1, F2) from the stored market numbers, including the two-close rule, since Nov 9, 2026
- the list of changed signals, against the previous row
- E2 and E3 from their stored inputs, for rows from Dec 11, 2026
- that an Oracle CDS print inside its age limit names its data provider, for rows from Dec 15, 2026
- that an Oracle CDS reading taken from DTCC's trade record is a day of `data/cds.json` and wears that day's band, for rows from Dec 15, 2026. Run `python3 scripts/cds.py --force` to rebuild the last ten days of that file from DTCC yourself

Cannot be reproduced:

- The reading of news, filings and company statements. A language model does it, under written rules, and the same sources read again could be judged differently. Each brief cites what was read so a person can check it.
- Sources themselves. Pages change or disappear, and some prices come from feeds that do not publish history.
- Older rows under today's rules. The rules changed on the dates marked in the trend table and earlier rows were left as scored.
- The first 28 concerns, which were reconstructed after the fact.
- The headlines, direction marks and point labels. A language model writes them, and they are judgment calls. From Dec 11, 2026 the points give back the read word for word, which is checked. For Sep 15 to Dec 10 they were written after the fact: they add no word and change no number, which is also checked, but they drop the joining words where a sentence was divided between parts, 123 of about 15,000 words. The read itself is always shown unchanged in the classic layout.

The checker's warnings on old rows are known gaps in the early record: a Sep 18 row that re-scored the Sep 17 close, and two days whose list of changed signals was incomplete.

## License

- **Code: MIT License.** Everything in `assets/`, `scripts/`, `tests/` and `.github/`, and the HTML pages. See [LICENSE](LICENSE).
- **Data and writing: Creative Commons Attribution 4.0.** Everything in `data/`, `briefs/` and `docs/`, and this README. See [LICENSE-DATA](LICENSE-DATA). You may reuse them, changed or not, if you credit the project and say what you changed. A credit line that works: "AI Bubble Watch, github.com/abhinav777/ai-bubble-watch, CC BY 4.0".
- **Not covered: other people's material.** Headlines, quotations and figures from the sources that the briefs and the event log cite stay with their owners, and so do the readings of the other public trackers. The licenses cover the selection, the scoring and the writing.
- Much of the scoring and writing is done by a language model under the written rules. The licenses grant whatever rights the project holds in that work.
- Both licenses come without warranty, and nothing here is investment advice.

## Security

To report a security problem, use **Report a vulnerability** on the repository's Security tab, which is private. [SECURITY.md](SECURITY.md) says what counts. A wrong or stale reading is not a security problem: open an ordinary issue.
