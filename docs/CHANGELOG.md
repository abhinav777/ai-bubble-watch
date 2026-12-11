# Changelog

Changes to the rules, the data sources and the dashboard, newest first. This file is written from the `changelog` array in `data/framework.json` by `scripts/changelog_md.py`; daily readings live in `data/runs.json` and the briefs.

## 2026-12-11 (new rows leave out the retired tracker)

The daily check no longer copies the retired Exponential View reading into each new row. Since November it had only repeated a last value from Nov 3, marked carried, and nothing reads it now that its tile is gone. Rows through Dec 10 keep the readings they recorded. The checker warns if a later row carries the entry. No rule, threshold, color or count changed.

## 2026-12-11 (the retired Exponential View tracker leaves the page)

The Trackers strip no longer shows the Exponential View tile and its trend line. Its publisher retired the gauge in November, so the tile only repeated a last value from Nov 3, and signal E3 no longer counts it. The strip now shows the three gauges E3 reads. The readings already recorded stay in the data, and the September 15 baseline still lists the gauge as it stood that day. No rule, threshold, color or count changed.

## 2026-12-11 (a light and dark control in the header)

Every page now has a Theme control in its header: Auto follows the reader's device, as the pages always did, and Light and Dark pin the page either way. The choice is kept in the reader's own browser and nothing is sent anywhere. Presentation only: no rule, threshold, color or count changed.

## 2026-12-11 (the overnight watch marks its own alerts)

The overnight watch now writes the short headline (h) and the direction mark (dir: toward deflation, against it, or neutral) on each alert it logs, so a morning alert is marked when it appears instead of at the evening check. The evening check still fills in any event that lacks them. No rule, threshold, color or count changed.

## 2026-12-11 (second outside review: page refresh, one commit a run, generated changelog)

Response to a second outside review of the code. Six of its points were already fixed on Dec 11. The rest: (1) an open dashboard tab now reads only the heartbeat file every two minutes; it reads the event log again when the heartbeat shows a new overnight report, and the full history when the heartbeat names a row the page does not show. Before, it re-read the event log every two minutes and the whole history every two minutes while a scoring was late. Data is also fetched so that an unchanged file is not downloaded again. (2) The overnight strip follows the watch's real schedule, 8:00 in New York, so it stays right when the clocks change, and a morning report shows as soon as it exists. (3) Concerns opened on the same day are ordered by number, so c9 comes before c10. (4) The daily check makes one commit a run. It used to make a second one to write the first commit's address into the brief and the row, which changed the data after the checker had passed it; new rows leave run_url empty and link the brief. (5) The prompt's list of upcoming dates, which had gone stale, is replaced by a pointer to the calendar in data/framework.json, and its data items are numbered in order. (6) docs/CHANGELOG.md is now written from this changelog array by scripts/changelog_md.py and the checker compares the two; ten entries from Nov 17 to Dec 10 that the document was missing are restored. (7) A new test fails the build if the signal list or a threshold number differs between data/framework.json, the prompt and the framework document. Not changed: the history file was not split, because it travels compressed (about 140 KB today) and the default layout reads every day. No signal definition or threshold changed.

## 2026-12-11 (filing text)

Filing text. The cloud environment can now open filings on www.sec.gov. SEC asks automated readers to declare a contact, and the owner now does so through the environment's settings, so the address never enters a run or this repository. Runs read a filing with scripts/sec_text.py, which prints only the passages around the phrases a run asks for and says on its first line whether the document was read, refused or not found, so a refusal is never taken for an absence. The daily check reads the passages on customer concentration, commitments, stakes and guarantees, stress and depreciation in each new 10-Q and 10-K, the text and press release of each material 8-K, and the terms of offering documents; the overnight watch reads a filing before it alerts on one. SEC's full-text search stays for quick presence checks, for comparing a phrase with the previous quarter, and as the fallback when www.sec.gov refuses. No signal definition or threshold changed.

## 2026-12-11 (the daily check writes the reader's cut and event marks)

The daily check now writes the default layout's presentation fields itself, so new days no longer appear plain. Each new event carries a short headline (h) and a direction mark (dir: toward deflation, against it, or neutral), and the check adds the same two fields to any overnight alert logged since the previous row. Each new row carries read_parts: a headline and the read cut into four parts of labelled points. The check names where each point starts and scripts/split_read.py slices the text, so the points give back the read word for word; the checker enforces that, and the page sets a row's cut aside as soon as the read gains or loses text, so an addendum cannot be hidden behind an older cut. A missing cut or mark is a warning, never an error: presentation does not hold up a score. Labels, headlines and direction marks remain judgment calls by a language model. Correction to the layout entry of the same date: it said the wording of every read was unchanged in the points written after the fact for Sep 15 to Dec 10. Those points add no word and change no number, which the checker now tests on every push, but they drop the joining words where a sentence was divided between parts, 123 of about 15,000 words. That entry has been reworded. No rule, threshold, color or count changed.

## 2026-12-11 (dashboard layout)

New default layout for the dashboard and the Retro page. The earlier layout stays at classic.html and classic-retro.html, and a Layout switch in every page header moves between the two. The daily read is shown as a one-sentence headline and four parts (what happened, what it changes, what cuts the other way, net), each a list of short labelled points, and any earlier day can be opened in the same box. The event log is shown in full, grouped by week, with a short headline and a direction mark per entry, a marker on entries that moved a signal, a one-line map of the whole log, and filters that fade rather than hide. The Retro page shows the whole record as one square per concern, the hit rate by pillar, the downgrades no open concern had named, and every concern open on the page; concerns written with hindsight stay out of the hit rate, the pillar table and the blind-spot test. The headlines, direction marks and point labels were written by a language model after the fact and sit in data/extra/; each read itself is unchanged, and its points add no word and change no number, though where a sentence was divided between parts its joining words were dropped (123 of about 15,000 words); a split is ignored once the read it was cut from changes, and a day or an event without them is shown plain. No rule, threshold, color or count changed.

## 2026-12-11 (filing wording checks through SEC full-text search)

Filing wording checks. The cloud environment still cannot open the text of SEC filings, but SEC's full-text search answers from it, so each run can now confirm that an exact figure or sentence a report attributes to a filing is really in that filing, establish that phrases such as 'going concern' or 'event of default' are absent, and spot wording that is new since the previous quarter. A confirmed figure counts as read at source; the presence of a generic phrase never changes a color by itself.

## 2026-12-11 (review response: E2, E3, evidence rule, checker, SEC data service)

Response to an outside review of the code and the method, plus a source fix. (1) E2 and E3 are redefined on the feeds the run can actually read. E2 was defined on GDELT volume but had been scored on a Google News stand-in since mid-October, because GDELT rate-limits this environment; it is now defined on that Google News pace and reads Not scored when the feed fails. E3 named a tracker its publisher has retired; it now uses aibubble.watch, aibubblemonitor.com and Polymarket's June 2027 market, and 'deteriorating' has a number. Neither set of thresholds is calibrated. (2) Evidence rule: every reading records whether its source was opened or is only a lead from a search snippet; only an opened primary, wire or specialist source can change a color; a refused source is reported as 'could not check', not 'not found'. (3) A checker, scripts/validate.py, runs before every publish and on every push: the shape of every file, all 34 signals present, counts, amplifier, circularity and stage recomputed from the colors, level signals against their stored numbers, and trading-day closes. (4) Two data errors it found are fixed: the Dec 9 row was published without F4 (restored from that day's brief), and a row had been written on Thanksgiving, Nov 26, re-scoring the Nov 25 close (removed; its brief and events stay). Runs now skip market holidays. (5) SEC filings are read from the SEC's data service on every run (the filing index and reported numbers for an eleven-company watchlist); Treasury auction results come from TreasuryDirect, CPI from the BLS API and the policy rate from the Fed's feed. The text of filings is still out of reach from the cloud environment. (6) Dashboard: freshness is holiday-aware and judged by the close a row covers, the overnight strip refreshes in an open tab, all data is escaped, rule changes are marked in the trend, and the Retro page separates the 28 concerns written with hindsight on Nov 4 from those logged as they happened. F5 is relabelled a yield-spread proxy.

## 2026-12-10 (B2, F5)

First Stage 4 (capex cliff) call of the tracker's life. Nscale, a neocloud building a $44.6bn, six-year data-center campus for Anthropic in West Virginia, paused construction after failing to close at least $30bn in debt and equity financing and stalled Nvidia credit-backstop talks; its IPO has slipped to roughly March 2027 at $16-19bn (Bloomberg, Dec9-10). That is a company-confirmed pause at a top neocloud -- B2's red criterion outright -- moving the Stage from 3 to 4 independent of B1's still-green hyperscaler guidance. The news coincided with the sharpest AI-complex selloff since Dec4 (NVDA -5.46% to $125.57, -48.4% from high; SOX -4.69% to 8,794.95, -40.0% from high; VIX +26.5% to 26.23), read here as downstream of the Nscale news plus a hawkish gloss on Wednesday's Fed hike rather than a separate catalyst. Partly offsetting: F5 confirmed its hysteresis flip from red to yellow on a second 2-year close 65.5bp over the new 4.125% FOMC midpoint, cutting the macro amplifier from HIGH to MEDIUM for the first time since mid-November; November CPI held flat at 3.7%/2.9%. Reds rise from 6 to 7, yellows fall from 11 to 10, greens hold at 8; circularity holds HIGH.

## 2026-12-08

A mechanically quiet session: all 25 Pillar A-E signals held their prior color (6 red, 11 yellow, 8 green); Stage holds at 3, amplifier and circularity both hold HIGH. Equities staged a broad relief rally into tomorrow's Dec9 FOMC decision (SPX +0.48%, NDX +0.90%, VIX falling a second session to 21.83) while NVDA and SOX stayed roughly flat. US HY OAS posted its first fresh print since Dec4 (363bp, Dec7), a second straight close above 350bp that resolves concern c52 (did_not). Census BTOS, read directly, confirms a 24.2/25.0/24.6% three-cycle plateau. boomorbubble.ai's public API was permanently retired this run ('moved to the AI Investment Brief'); its replacement domain is blocked at the proxy, so it is now carried stale indefinitely and E3 is scored on the two remaining live trackers plus Polymarket.

## 2026-12-07 (A5, A6, E3)

A third straight session of AI-complex selling (NVDA -5.72% to $130.87, -46.2% from high; SOX -3.96% to 8,991.85, -38.6% from high) extended Friday's OpenAI-revenue-stall rout into the run-up to the Dec9 FOMC decision, where CME/Kalshi now price roughly 95% hike odds (up from the ~70% this tracker had carried). Two signals flipped on mechanics rather than new facts: A6 (single-day rout) moved yellow to red as NVDA posted a second >5% down day inside the trailing week (Dec4 -7.81%, Dec7 -5.72%), and A5 (VIX) confirmed its hysteresis flip to yellow on a second close above 20 (23.26, after Dec4's 21.67). E3 flipped back from yellow to green: Polymarket's burst-odds markets jumped again but aibubblemonitor.com eased and aibubble.watch held flat, so only one of three trackers deteriorated. Reds rise from 5 to 6 (A1, A2, A6, B5, C1, D1); yellows fall from 12 to 11; greens hold at 8. Jensen Huang's Dec1 closed-door House testimony was reported as exposing a 'widening probe' (partial materialization of concern c60), and NVDA's 20-session lag vs RSP widened past 25pts with AMD also turning negative, though AVGO stayed ahead (partial materialization of concern c64). Stage holds at 3 with credit stress carried by Oracle's still-unconfirmed CDS print; macro amplifier and circularity both hold HIGH.

## 2026-12-04 (D1, A1, A2, A6, C5)

A Wall Street Journal report (via CNBC) that OpenAI's annualized revenue stalled near $50bn at the end of November -- roughly flat for two months and about 20% below its internal Q4 target -- triggered a broad AI-complex selloff and flips D1 from yellow to red, moving the Stage from 1 to 3. NVDA fell 7.81% to $138.81 (-41.98% from high), SOX fell 6.40% to 9,362.48 (-36.03%), Oracle -9.44%, CoreWeave -12.23%, VIX +17.4% to 21.67 (first close back above 20). Reds rise to 5 (A1, A2, B5, C1, D1); macro amplifier and circularity both hold HIGH.

## 2026-12-03 (A4, D4)

A3 straight session of AI-complex recovery (SOX +3.90% to 10,002.29, first close above 10,000 since mid-October; AMD +7.14%, Micron +5.78%, SoftBank +8.74%) coincided with Jensen Huang's Dec1 closed-door House testimony, which denied giving sensitive data to Alice Huang and produced no SEC-probe escalation. A4 (rotation) flips red to yellow: NVDA alone still lags RSP by 23.2pts over 20 sessions, but AMD and Broadcom now sit at or above RSP and Micron's lag narrowed to under 3pts -- the AI-leader cohort is no longer uniformly lagging. Separately, Census BTOS's newest cycle (202624) printed 24.6%, down from 25.0% and only matching an earlier cycle, flipping D4 green to yellow as the three-cycle adoption trend plateaus. Reds fall from 5 to 4 (A1, A2, B5, C1); yellows rise from 9 to 11; greens fall from 11 to 10. US HY OAS posted its first sub-350bp close (348bp, Dec2) but needs a second to flip C3 green. Stage holds at 1 (price break) with credit stress carried by Oracle's still-unconfirmed CDS print, now unconfirmed for a 20th-plus straight run; macro amplifier stays HIGH; circularity stays HIGH. Project Jupiter's Dec7 hearing was vacated again with no new date, resolving concern c53; the ~Dec3 BTOS calendar item resolved and is replaced by ~Dec17's next cycle.

## 2026-11-26

US cash equities, Treasuries and options markets were closed for Thanksgiving, so no Pillar A-C signal had a new close to test; all 25 Pillar A-E colors carry unchanged (6 red, 10 yellow, 9 green) for the first time since this tracker's hysteresis rules took effect. The session's news was composite-tracker movement and site maintenance: Polymarket's burst-odds markets eased to 18.6%/37.5% (from 20.95%/48%) and aibubblemonitor.com eased to 42.3 (from 43.2), while boomorbubble.ai's gauges API was found permanently retired (HTTP 410), so its reading now carries indefinitely from Nov3 pending a replacement source. A conflict surfaced on review: yesterday's brief's claim that Megaspeed was added to the Commerce Entity List on Nov24 could not be corroborated against Nov13-dated reporting that Commerce had instead delayed new additions and left Megaspeed off; that claim is now flagged unconfirmed. Stage holds at 1 (price break) with credit stress carried by Oracle's still-unconfirmed CDS print, now unconfirmed for a 13th straight run; macro amplifier stays HIGH; circularity stays HIGH.

## 2026-11-24 (A6, E3, F2)

Monday's Huang-reinstatement rally reversed sharply: NVDA -5.86% to $155.38, SOX -7.88% to 8,832.50, AMD -8.86%, MU -11.01%, CRWV -11.85%, read as profit-taking once traders registered the reinstatement doesn't resolve the open SEC probe or the industry's financing questions. A6 (single-day rout) flips back to red: both NVDA and SOX have now posted two separate >5% down days within the trailing week (Nov20 and Nov24). E3 flips green to yellow as two of three actively-read trackers deteriorated (Polymarket's 2026/2027 burst-odds jumped to 16.65%/41% from 10.95%/27.5%; aibubblemonitor.com rose to 44.5 from 39.1) even as aibubble.watch eased to 83.5 from 92.8. Anthropic's ANT closed at $81.90, its first close below its $83 IPO price, short of D2's -10% yellow line (concern c54). F2 (MOVE) posted its first close below 100 (98.84) after two confirming closes above; hysteresis holds it yellow pending a second confirming sub-100 close (concern c55). Reds (Pillars A-E) rise from 5 to 6; yellows from 10 to 11; greens fall from 10 to 8. Stage holds at 1 (price break) with credit stress carried by Oracle's still-unconfirmed CDS print (11th straight run); macro amplifier stays HIGH; circularity stays HIGH.

## 2026-11-23 (A6, C3, E2, F2)

After Friday's SEC-probe-driven rout (NVDA -14.01%, VIX to 35.89), Nvidia's board reinstated Jensen Huang as President/CEO today, reversing his Nov12 resignation; the Trump administration reportedly cleared him of national-security concerns. The reinstatement, not any SEC-probe resolution (which stays open, concern c50), drove the tracker's largest one-day AI-infrastructure rally: NVDA +31.48%, SOX +14.03%, VIX -25.83% to 26.62, and Polymarket's 2026 burst-odds collapsed from 59.95% to 10.95%. A6 (single-day rout, event-based) resets red to green on the up day; E2 (narrative volume) reverts yellow to green as Google News RSS's pace cooled back near baseline. Underneath the rally, credit crept worse on hysteresis: C3 (US HY OAS) confirmed a second consecutive close above 350bp (376bp Nov20), flipping green to yellow. New Mexico again postponed its Project Jupiter decision past today's deadline (concern c16 resolved did_not; rescheduled to the Dec7 hearing as concern c53) and VIX's single Nov20 close above 30 never got a confirming second close (concern c51 resolved did_not). A previously-missed Nov6-7 Bloomberg report of Microsoft paring back Oracle/neocloud capacity commitments reinforces G2's existing yellow without a company-confirmed cancellation. Reds (Pillars A-E) fall from 6 to 5; yellows hold at 10; greens rise from 9 to 10. Stage holds at 1 (price break); macro amplifier stays HIGH as F2 joins F3/F5 red on its own hysteresis confirmation (now 2 red/3 yellow in Pillar F); circularity holds HIGH.

## 2026-11-18 (D2, E2, E3, G1)

Yesterday's two negative moves both reversed. Anthropic priced its IPO at $83/share -- above the $70-78 range and ~7x oversubscribed, implying >$1.5T -- flipping D2 (rounds oversubscribed) and G1 (majority outside capital with a valuation step-up) green; its ~$26bn supplier private placement is a minority of the combined raise. Separately, Google News RSS's 'AI bubble' 7-day cap-fill reverted to ~6.7 days (near the ~7-day baseline) from Nov17's ~25.6-hour spike, flipping E2 back to green, while two of three composite trackers eased, flipping E3 to green. Reds fall from 6 to 5; yellows from 12 to 10; greens rise from 7 to 10. Stage holds at 1 (price break) with credit stress carried by Oracle's still-unconfirmed CDS print, now unconfirmed for a seventh straight run. Circularity stays HIGH (G2, G4 yellow; G3 not yet scorable) but on a 2-yellow rather than 3-yellow reading.

## 2026-11-17 (B3, A5, A6, E2, E3, F3, F2)

Nvidia's Q3 FY27 results (first under interim CEO Kress) beat and raised cleanly -- revenue $115.8B (+103% YoY), Data Center $107.6B, Q4 guide $130B -- flipping B3 green; the 10-Q needed for G3 had not appeared by this run's close. Two Pillar A signals moved on mechanics (A5 confirmed its hysteresis flip to yellow on a second VIX close above 20; A6 eased red to yellow as Nov10's rout aged out of its trailing window). This run also caught a macro fact missed on Nov10-12: both of the two most recent long-end Treasury auctions tailed, meeting F3's 'two consecutive tails' red criterion and lifting the macro amplifier to HIGH for the first time since early October; F2 (MOVE) separately confirmed its own hysteresis flip to yellow. Narrative volume spiked sharply (Google News RSS filled its weekly cap in ~1 day instead of ~7), flipping E2 red, and two of three composite trackers nudged worse, flipping E3 to yellow. Anthropic set IPO terms at $70-78/share (~$1.26-1.41T, below October's $1.5-2T target) with seven chip/hyperscaler suppliers committing ~$26bn to a parallel private placement -- new dated evidence for G1's circularity read. Reds hold at 6 but yellows rise from 9 to 12 and greens fall from 10 to 7; Stage holds at 1 (price break) with credit stress carried by Oracle's still-unconfirmed CDS print.

## 2026-11-16 (A3, A6)

A3 (NDX drawdown) confirmed its hysteresis flip back to yellow on a second consecutive close past the 10% line, and A6 (single-day rout) flipped to red as two qualifying -5%+ days (NVDA Nov10, SOX Nov16) landed inside the trailing 5-trading-day window. Separately, this run surfaced a major miss: Nvidia's board announced Jensen Huang's resignation as CEO effective Nov12, 2026, with CFO Colette Kress named interim CEO and Harvey C. Jones the company's first independent Board Chair -- a fact the Nov13 daily run did not catch at all. Concern c35, opened Nov9 to track exactly this outcome, is resolved as materialized. FRED's API and FINRA's token endpoint both failed again with secret-injection errors; sec.gov, cnbc.com, reuters.com, nbcnews.com, aljazeera.com and videocardz.com are blocked on this network, so the resignation is sourced via WebSearch-indexed copies of NBC News, Washington Post and CNN rather than a directly-opened primary filing.

## 2026-11-12 (A3, A6)

Two Pillar A signals moved on mechanics rather than new facts: A3 confirmed its hysteresis flip to green on a second straight sub-10% NDX close, and A6 eased from red to yellow as Nov5's SOX rout aged out of the trailing 5-day window, leaving only one qualifying -5% day (NVDA, Nov10) inside it. Reds fall from 6 to 5; greens rise from 10 to 11. Oracle's CDS stays red-but-unconfirmed for a third straight run. Separately, boomorbubble.ai's /api/gauges endpoint began returning a permanent-retirement message instead of gauge data; its E3 contribution stays carried at 0/5 red from Nov3 until a replacement source is found.

## 2026-11-11 (C1, C4, C5)

Stage 5 confirmation rule. A credit print now counts toward Stage 5 only when it was read in a primary source, a wire or a specialist credit publication dated on or after the print. A level that arrives only through aggregators is kept as a lead: the signal keeps its color, the stage stays where confirmed evidence puts it, the label reads 'credit stress (fresh print unconfirmed)', and a concern is opened to find confirmation within five trading days. Prompted by the Nov 10 Stage 5 call, which rested on an aggregator-relayed CoreWeave CDS level that the brief itself marked unverified; that row stands as recorded and the next run re-scores under the new rule. IFR and Creditflux join the specialist tier for credit.

## 2026-11-10 (A1, A5, B5, F5)

B5 corrected from yellow to red: Texas Gov. Abbott's Aug 3, 2026 executive order paused new data-center grid connections pending an ERCOT/PUCT audit, later extended via a TCEQ permit freeze -- an enacted/executive-ordered state pause that B5's own rubric calls red outright. This had been missed in B5's scoring since the signal was added Nov 6; no rescission of the statewide order was found. Separately, Stage 5's two-fresh-red credit breadth test is met for the first time since Nov 6: CoreWeave's 5-year CDS (record ~1,289bp Nov5, easing to ~1,155-1,195bp) corroborates Oracle's already-fresh ~295-315bp print (Nov9), via Benzinga/S&P Global Market Intelligence, Motley Fool and CNBC-sourced reporting. Stage moves from 1 to 5 (concurrent with the ongoing Stage 1 price break). Hysteresis also confirmed two signals on second consecutive closes: A1 (NVDA drawdown) to red, A5 (VIX) to green. F5 flips red for the first time (2-year yield +85.5bp over the Fed's midpoint) on a hot October CPI and a tailed 10-year Treasury auction, though the macro amplifier stays MEDIUM.

## 2026-11-09

The dashboard header now states which close the scoring covers, when the next scoring is due in the viewer's time zone and whether a run is late, with a strip for the morning overnight watch; both routines write a heartbeat to data/status.json, and the overnight watch commits it even on quiet mornings. The page reloads itself when the evening row lands.

## 2026-11-06 (C3, D4, F1, F3, F4)

Feeds keyed through the cloud environment's network secrets, so no key ever enters a run: FRED's API replaces the CSV for high-yield and investment-grade spreads, yields, the breakeven and the term premium; FINRA's corporate-bond breadth and sentiment aggregates join Pillar C as daily context (FINRA's public API has no per-bond prices, so C1, C4 and C5 stay on wire reports); D4 is read from the Census BTOS national file (question 7, current AI use, three latest cycles) rather than a keyed API, which does not exist for that survey. Manual runs before the close write a row marked "open" that the after-close run replaces. The Retro section moved to its own page, retro.html, with the full ledger and the list of reviews; the changelog is mirrored to docs/CHANGELOG.md.

## 2026-11-06

Pass one of the retrospective's recommendations. Stage 5 now requires two fresh credit reds, broad spreads above 500 bp, or a default; a lone or stale credit red sets a credit-stress flag instead. Two-close hysteresis on level-based signals; Pillar F moves no longer listed as changes. C4 scored on first-week secondary trading. New B5 policy-and-power signal (pillars A-E now 25 signals, 34 in total). E4 redefined as equity issuance plus insider selling, D4 as the Census BTOS AI-use rate, E2 as GDELT volume, F5 as the 2-year minus the fed funds midpoint, G4 as lab economics from filings. The daily check moves to 23:00 UTC, after the US close; an overnight watch at 13:00 UTC alerts before the open and writes events, not rows.

## 2026-11-04

Seven-week retrospective (docs/review-2026-11-04.md). Concerns ledger added (data/concerns.json) with 28 back-filled concerns and their outcomes; the dashboard gains a Retro section with a month-ago look-back, recently settled concerns, open concerns by deadline, and what followed each stage call. Plumbing fixes in the routine: Treasury yield-curve CSV as the FRED fallback, a 6-second gap between GDELT calls, and G3 scored from the latest filed 10-Q instead of waiting for the next one.

## 2026-11-02 (A2, A4, A6, F2)

Intel's Q3 report (Oct 29) -- a beat on revenue but weak Q4 guidance and continued AI-capex cash-burn concerns -- triggered the sharpest broad semiconductor selloff since Oct 22 (SOX -7.20%, AMD -10.88%, NVDA -4.22%, Oct 30), flipping A6 (single-day rout) from green back to yellow and deepening A2 (SOX drawdown, -26.96%) and A4 (rotation lag, now 16.6-24.5pts). MOVE also crossed back above 100 (100.20), flipping F2 to yellow (Pillar F: 0 red / 5 yellow, amplifier stays MEDIUM). None of this touched Pillar B: Micron's Sep 30 fiscal Q4 results (record $54.2bn revenue, memory ASPs up 232-383% YoY) keep B4 green, and all four hyperscalers' 2027 capex guidance stands with zero cuts. Oracle's 288bp CDS and CoreWeave's CDS/bond distress (both Oct 15) remain the only dated Stage-5 confirmations, now 12 trading days stale. The calendar item tracking OpenAI's ~$30bn round deadline is removed: investors were reportedly given until Oct 30 to commit near a $1.2-1.5T valuation, still outside-capital led, but no confirmed close was found as of Nov 2 -- logged as an event, to be re-checked each run. Reds hold at 4 (A2, A4, C1, C5); yellows rise from 6 to 7. Stage holds at 5; circularity holds HIGH.

## 2026-10-30

Amazon's Q3 2026 report (Oct 29 after close) resolved the final 'Big Four' capex calendar item: AWS revenue +39% YoY, FY2026 capex held near $220bn, 'meaningfully more' guided for 2027 -- joining Meta, Microsoft and Alphabet in raising or maintaining 2027 capex guidance, with zero of four cutting or pausing. B1 stays green on its strongest confirmation yet. Separately, A6 (single-day rout) reset from yellow to green as Oct 22's SOX -6.72% session rolled outside the trailing-week window; reds hold at 4 (A2, A4, C1, C5) and yellows fall from 7 to 6. Alphabet (-12.6%) and Amazon (-6% after-hours) both sold off post-earnings on EPS/FCF concerns rather than capex cuts, deepening A2 and A4 but not flipping any Pillar B signal -- a clean illustration of Pillar A price noise versus Pillar B capex confirmation. Stage holds at 5; circularity holds HIGH (OpenAI's round unclosed as of the Oct 30 FT-reported investor deadline).

## 2026-10-27

Second straight no-change session: reds hold at 4 (A2, A4, C1, C5), yellows at 7, Stage remains 5. Markets extended Friday's bounce into a broad Monday rally (SOX +2.82%, NVDA +2.39%, AMD +2.80%) ahead of today's FOMC decision and Wednesday/Thursday's Microsoft, Alphabet and Amazon capex guidance. Oracle's 288bp CDS and CoreWeave's CDS/bond distress (both Oct 15-16) remain the only dated credit confirmations, now 8 trading days stale. aibubblemonitor.com's composite score round-tripped from 56.8 'Heating Up' back to 48.3 'Neutral' in a single day while aibubble.watch and boomorbubble.ai held roughly flat; trackers still disagree (E3 stays green). Corrected an error carried in recent F4 readings: September CPI (released Oct 14) was 3.7% headline, not the 3.4% figure (August's reading) mistakenly carried forward; F4 stays yellow either way. Amplifier holds MEDIUM; circularity holds HIGH (G3, G4 still not yet scorable). No calendar items passed -- the FOMC decision (Oct 28) and Microsoft/Alphabet (Oct 28) and Amazon (Oct 29) earnings are still pending.

## 2026-10-26

First run after the weekend, reflecting Friday Oct 23's close. Markets stabilized (SOX +0.44%, NVDA -0.59%, VIX down to 19.45, MOVE easing to 103.31 but still above 100) with no signal changing color: reds hold at 4 (A2, A4, C1, C5), yellows at 7, Stage remains 5. No fresher Oracle CDS or CoreWeave bond/CDS print surfaced despite renewed searches -- both remain dated Oct 15-16, now roughly a week and a half stale. The one notable mover was aibubblemonitor.com's composite score, which rose from 48.3 'Neutral' to 56.8 'Heating Up' while aibubble.watch and boomorbubble.ai held flat, leaving the three trackers still disagreeing (E3 stays green). Amplifier holds MEDIUM (0 red / 5 yellow in Pillar F); circularity holds HIGH (G3, G4 still not yet scorable; Ramp AI Index has no October update yet). This week's FOMC decision (Oct 27-28) and Microsoft/Alphabet/Amazon capex guidance (Oct 28-29) are the live catalysts.

## 2026-10-23 (A4, A6, F2)

Thursday Oct 22 was the sharpest one-day deterioration in weeks (SOX -6.72%, NVDA -4.40%, AMD -8.10%) on a $9.89bn Meta legal charge and a 4% Brent spike to $113.17 on renewed Iran-strike reports, despite Meta's capex guidance having been raised, not cut. Two Pillar A signals worsened: the 20-session rotation (A4) flipped yellow to red as SOX/AMD/NVDA now lag RSP by 9-23 points, and the single-day-rout signal (A6) flipped green to yellow. Bond volatility (MOVE) reversed back above 100 (106.84, Oct 22), flipping F2 back to yellow (Pillar F: 0 red / 5 yellow, amplifier stays MEDIUM). Reds (Pillars A-E) rose from 3 to 4 (A2, A4, C1, C5); yellows rose from 7 to 7 net (A6 added, offset by no change elsewhere). Oracle's 288bp CDS and CoreWeave's CDS/bond distress (both Oct 15-16) stayed unconfirmed by any fresher print. Stage held at 5; circularity stayed HIGH.

## 2026-10-22

Meta's Q3 2026 report (Oct 21 after close) resolved the 'first Big Four capex signal' calendar item cleanly for B1: FY2026 capex guidance was narrowed to $135-145bn, raising the low end from $130bn, and management declined to give a 2027 figure while saying compute, not demand, is the constraint on growth -- a posture of under-building, not digestion. B1 stays green; the item is removed from the calendar with Microsoft and Alphabet (~Oct 28) and Amazon (Oct 29) still pending. Separately, bond-market stress eased further: the MOVE index closed at 95.94 (Oct 21), its first sub-100 print in weeks, flipping F2 from yellow to green and cutting Pillar F to 0 red / 4 yellow (amplifier stays MEDIUM). Reds hold at 3 (A2, C1, C5) and yellows at 7 -- Oracle's 288bp CDS and CoreWeave's CDS/bond distress (both Oct 15) remain the last dated prints, now seven trading days stale despite renewed searches. Stage holds at 5; circularity stays HIGH.

## 2026-10-21

Pillar F improved to zero reds for the first time since early October: fresh FRED data through Oct 16 showed the term premium easing to 0.9857% (from a 1.0729% reading stuck stale since Oct 9), flipping F3 from red to yellow; amplifier stays MEDIUM on 0 red / 5 yellow. Narrative and sentiment also normalized: Google News RSS's weekly 'AI bubble' pace returned to baseline and none of the three public trackers deteriorated, flipping both E2 and E3 from yellow to green. Reds hold at 3 (A2, C1, C5) -- Oracle's 288bp CDS record and CoreWeave's CDS/bond distress, both dated Oct 15, stayed unconfirmed by any fresher print despite targeted searches and are now six trading days stale. Yellows fall from 9 to 7; greens rise from 12 to 14. Stage holds at 5 (credit event); circularity stays HIGH. Calendar refreshed: Meta reports Q3 2026 today (Oct 21) as the first Big Four capex signal, with Microsoft and Alphabet (~Oct 28) and Amazon (Oct 29, confirmed) to follow, plus a new Nov 23 New Mexico air-permit item tied to Oracle's Project Jupiter force majeure.

## 2026-10-20

Oracle's 5-year CDS record of 288bp (Oct 15), previously seen only as unattributed aggregator claims, was corroborated this run by convergent WebSearch snippets citing Reuters wire reporting (S&P Global Market Intelligence/ICE data) across at least six independent outlets after direct access to reuters.com, Bloomberg, CNBC and the aggregator sites themselves was blocked by the network proxy. C1 flips yellow to red, crossing the 250bp threshold for the first time since baseline. Reds (Pillars A-E) rise to 3 from 2 (A2, C1, C5); Stage holds at 5. Separately, A4 (20-day rotation) and E2 (narrative volume) both flipped green to yellow on fresh data (a widened AI-leader lag vs RSP; Google News RSS's weekly cap filling in ~4 days instead of 7). Microsoft confirmed its fiscal Q1 2027 earnings date as Oct 28 after the close, the first concrete date for the 'late Oct hyperscaler capex' calendar item.

## 2026-10-16

Trackers strip restored on the dashboard: aibubble.watch, aibubblemonitor.com, Exponential View (boomorbubble.ai) and Polymarket readings are now recorded in every run row (trackers object) and were back-filled since Sep 15 from the recorded E3 readings, the briefs and aibubblemonitor.com's own history API. boomorbubble.ai, Polymarket and aibubblemonitor.com are read via JSON endpoints instead of search snippets.

## 2026-10-16

First Stage 5 (credit event) trigger of the tracker's life: CoreWeave's 9.625% senior unsecured notes due 2032 traded below 80 cents on the dollar on Oct 14 (Bloomberg, citing TRACE pricing data; yield >15%) and continued trading in the high-$70s to low-$80s through Oct 15 (Reuters/Tradeweb via CNBC), crossing C5's 'bonds <80' red threshold for the first time -- even as CRWV equity itself recovered +5.94% on Oct 15. Oracle fell 8.83% on Oct 14 as the bond scare spread through the neocloud/hyperscaler-supplier complex; SoftBank fell a further 9.33% on Oct 15 (after -8.50% Oct 13), extending its decline to -43.8% from its June high. SOX deepened to -20.86% below its high (A2 stays red). Separately, F2 (MOVE) flipped back yellow (102.49, Oct 15) one session after going green, and the Mid-Oct BofA fund manager survey (released Oct 13, fielded Oct 2-8) resolved the calendar item: 'AI bubble' tail risk eased to 23% of respondents (from 28% in September, now third behind bond yields at 31% and a second inflation wave at 20%), even as 11% named a hyperscaler/AI credit event as the likeliest trigger -- a risk that began showing up in CoreWeave's bond market the same week the survey was fielded. Stage is now reported as 5 (credit event), the most advanced stage yet triggered, though the underlying bond print is fresh, narrow (within a few cents of the threshold) and could reverse quickly; Pillar A's Stage-1 price break (A2) persists concurrently. Pillar G stays HIGH (G1, G2 yellow; G3, G4 not yet scorable).

## 2026-10-15

SOX closed Oct 14 at 20.16% below its June 22 52-week high, crossing the >20% red threshold for the first time since the Sep 15 baseline: A2 flips yellow to red and the Stage moves from 0+ to 1 (price break). The move came amid a broad AI-complex selloff (Oracle -8.83%, CoreWeave -15.46%, Nvidia -3.16%, AMD -5.73%, Micron -4.10%) following a hotter-than-expected September CPI print (3.7% headline, up from 3.4%). Separately, this tracker corrects D1 from green to yellow: an Oct 8 FT/Reuters report that OpenAI's September run-rate is nearer $50bn -- about $20bn (29%) below the ~$70bn figure this brief had carried since September -- was missed for a week of runs and is being caught up now. F2 (MOVE) eased back to green (99.06, Oct 14). Net Pillar A-E count: 1 red, 8 yellow, 15 green -- numerically identical to the Sep 15 baseline, though the composition of yellows has shifted (demand-validation concerns now present; price-rotation concerns absent). TSMC's Oct 15 Q3 results beat and raised (revenue +50.9% YoY, Q4 guide $52.3-54.3bn), resolving the 'Oct 15 TSMC earnings' calendar item with no AI-demand softening. FRED was unreachable all run (HY OAS, term premium, breakeven carried stale).

## 2026-10-14

Pillars A-E held flat for a fourth straight session (8 yellows, 0 reds). Within Pillar F, MOVE (bond volatility) closed back above 100 for the first time in weeks (101.09, Oct 13), flipping F2 from green to yellow; the amplifier stays MEDIUM because F3 (term premium) remains the lone Pillar F red, now on a fresher Oct 9 reading (1.0729%) after FRED resumed publishing. CXMT memory-competition fallout stayed contained to memory-adjacent names (Micron -3.62%, CoreWeave -3.05%) while NVDA, Broadcom, AMD, Oracle and Meta rebounded the same session. Unverified social-media claims of a fresh ~261bp Oracle CDS record (Oct 8) could not be corroborated by any T1-T3 source and did not change C1.

## 2026-10-12

First run after the weekend, reflecting Friday Oct 9's close. Pillars A-E fully unchanged for a second straight session (8 yellows, 0 reds, Stage holds at 0+). Within Pillar F, the MOVE bond-volatility index closed back under 100 for the first time in several weeks (98.47, Oct 9), flipping F2 from yellow to green; the amplifier still holds at MEDIUM because the term-premium series (F3) remains stuck at a 10-day-stale Oct 2 reading. No calendar items passed this run.

## 2026-10-09

The Oct 8 30-year Treasury reopening cleared at 5.618% with in-line demand and no tail, resolving the 'Oct 8' calendar item (removed). Separately, the 10-year yield closed back below 5.25% (5.231%, Oct 8), flipping F1 from red to yellow and cutting the macro amplifier from HIGH to MEDIUM for the first time since the amplifier was added Sep 17 -- even as a broad AI-complex selloff hit equities the same day (SOX -3.4%, Oracle -5.5%, CoreWeave -7.8%). Pillars A-E unchanged: same 8 yellows, 0 reds, Stage holds at 0+.

## 2026-10-08

SOX's drawdown widened back above 10% (A2: green to yellow) one session after its first sub-10% reading since baseline; narrative volume normalized back to roughly the baseline pace (E2: yellow to green) after Google News RSS's 7-day cap took the full week to fill instead of ~3 days. Net yellow count unchanged at 8. TSMC's September revenue (+54.6% YoY, record) resolved the '~Oct 10' calendar item early with no softening; the Oct 7 10-year Treasury auction cleared strongly with no tail, resolving half of the 'Oct 7-8 auctions' item (30-year still pending Oct 8).

## 2026-10-07

SOX's drawdown narrowed below 10% (A2: yellow to green), putting Pillar A at zero reds and zero yellows for the first time since the Sep 15 baseline. Offsetting this, narrative volume (E2) flipped green to yellow after Google News RSS's 7-day 'AI bubble' query hit its 100-item cap in roughly 3 days instead of 7, while GDELT's volume comparator stayed rate-limited (429). Total yellow count unchanged at 8; Stage holds at 0+ (stress building).

## 2026-10-06

Calendar refreshed: added the Oct 7-8 Treasury auctions (F3 watch) and TSMC's Oct 15 earnings call; the 'Mid-Oct Anthropic IPO marketing' item is replaced with a confirmed slip to the week of Nov 9 / mid-November at up to $2T. No signal changed color this run -- the same 8 yellows held for a second straight session.

## 2026-10-01

Two Sep 30 / Early Oct calendar items resolved and removed: Micron's fiscal Q4 (Sep 30) showed no softening in DRAM commentary -- record revenue and HBM growth, B4 stays green, outcome logged as an event. SoftBank's new notes' first-week secondary price (96.75 bid, per Reuters-sourced reporting dated Sep 24) came in below the 98 threshold before the official FINRA TRACE window even opened, flipping C4 from green to yellow; outcome logged as an event rather than left pending.

## 2026-09-25

Pillar G's provisional baseline confirmed with dated sources on the routine's first scoring run: G1 Y (OpenAI's $1.2-1.5T round still in talks, unclosed), G2 Y (~$1.4T commitments vs run-rate), G3 N and G4 N (awaiting Nvidia/Oracle 10-Qs and Microsoft's earnings call). Circularity HIGH.

## 2026-09-25

Pillar G (circularity) added with four signals: insider share of lab funding (G1), loop cash gap (G2), vendor filing fingerprints (G3), growth outside the loop (G4). Scored on funding events and filings rather than daily prices; excluded from the 24-signal count so history stays comparable; reported as a Circularity level (LOW / HIGH / BREAKING) beside the macro amplifier. G1 red joins the Stage 2 rule; G2-G4 red join the Stage 3 rule. Provisional baseline G1 Y, G2 Y, G3 N, G4 N (HIGH).

## 2026-09-24

SoftBank's $11.1bn OpenAI-funding bond priced with ~3x oversubscription (C4: yellow to green), the first Pillar C signal to turn green since the baseline, even as its coupons are SoftBank's highest-ever on dollar debt. Same day, the 10-year Treasury yield hit 5.11-5.13%, highest since 2007, keeping the macro amplifier's own signals (F1, F2) close to their thresholds.

## 2026-09-21

SOX drawdown fell to 18.5% (A2: red to yellow) and the 20-day rotation flipped to leaders-ahead (A4: yellow to green); Pillar A now holds zero reds for the first time since the Sep 15 baseline. Stage revised from 1 (price break) to 0+ (stress building).

## 2026-09-17

Correction: pillars A-E hold 24 signals, not 20; green counts restated (baseline 1 red, 8 yellow, 15 green). Total signals 29 with pillar F.

## 2026-09-17

Dashboard moved to GitHub Pages; the daily routine now appends a row to data/runs.json each weekday.

## 2026-09-17

Pillar F macro transmission added as an amplifier (10y level, MOVE, term premium, inflation regime, Fed path).

## 2026-09-17

Five-tier source register with incentive tags added; T4/T5-only figures cannot change a color.

## 2026-09-17

C1 moved from baseline-relative to absolute bands after an unverified CDS print would have scored green.

## 2026-09-15

Framework created; baseline set at Stage 1 with 1 red and 8 yellows.
