# AI Bubble Watch

A daily, evidence-weighted read on whether the AI investment boom is deflating. A fixed framework of 34 signals in seven pillars is scored every US trading day after the close by an automated check (a Claude Code cloud routine), with a separate pre-market overnight watch that alerts only when something would move a signal, that reads filings, prices, spreads and wires, weights every source by reliability and incentive, and commits one row to `data/runs.json`. The page at the GitHub Pages URL renders from those files.

- `index.html`, `assets/` — the dashboard (no build step; plain HTML/CSS/JS)
- `data/runs.json` — one record per trading day: stage, counts, amplifier, circularity level, all 33 signal colors and readings, market snapshot, the four public tracker readings, changes, top developments
- `data/events.json` — dated events that moved a signal or bear on the thesis
- `data/status.json` — heartbeat written by both routines: when the daily check last ran and which close it scored, and when the overnight watch last ran and what it found (feeds the header)
- `data/framework.json` — pillars, signals, thresholds, stage rules, source tiers, calendar, changelog
- `data/concerns.json` — the concerns ledger: every specific worry with a deadline, settled against what happened (feeds the Retro page, `retro.html`)
- `briefs/` — the full daily brief as Markdown, one file per run
- `next/` — a second layout of the dashboard and the Retro page, on trial beside the first. It reads the same data files; a Layout switch in the header of every page moves between the two. `data/next/events-extra.json` (a short headline and a direction mark per event) and `data/next/reads.json` (each day's read re-shelved into four parts, each cut into short labelled points with the wording unchanged) feed only this layout, and it falls back to the plain entry wherever they are missing
- `docs/` — the framework document, the daily routine's prompt, the overnight watch's prompt, and periodic retrospectives (`review-YYYY-MM-DD.md`)
- `docs/CHANGELOG.md` — every change to the rules, the sources and the dashboard, newest first (mirrors the changelog in `data/framework.json`)

Stages follow the dot-com template: 1 price break, 2 funding window closes, 3 revenue misses, 4 capex cliff, 5 credit event. Pillar F (macro) is an amplifier and never sets the stage. Pillar G (circularity: insider funding share, loop cash gap, vendor filing fingerprints, growth outside the loop) is scored on funding events and filings, is excluded from the 24-signal count, and is reported as a level (LOW / HIGH / BREAKING); its reds feed the stage 2 and 3 rules. Nothing here is investment advice.
