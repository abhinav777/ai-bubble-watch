# AI Bubble Signal Framework

Purpose: separate "is there a bubble?" (froth indicators) from "is it popping right now?" (deflation indicators),
and give each signal a green / yellow / red threshold so a daily check can score it mechanically.

Baseline date: 2026-09-15. All thresholds are absolute. Revision 2026-09-17: C1 moved from baseline-relative to absolute bands after an unverified CDS print would otherwise have scored green. Revision 2026-09-25: Pillar G (circularity) added; G reds join the Stage 2 and 3 rules; a Circularity level (LOW / HIGH / BREAKING) is reported next to the macro amplifier. Revision 2026-11-06 (after the seven-week retrospective): Stage 5 requires breadth and fresh prints; two-close hysteresis on level-based signals; C4 scored on first-week secondary trading; B5 policy-and-power added; E4, D4, F5, G4 and E2 redefined to measurable sources; the daily check now runs after the US close, with a separate overnight watch before the open. Pillars A-E hold 25 signals; 34 in total. Revision 2026-12-11 (after an outside review): E2 and E3 redefined on the feeds actually read and allowed to read Not scored; an evidence rule lets only an opened source change a color; a checker runs before every publish; runs skip market holidays. Revision 2026-12-11 (second part): Stages 3 and 4 require breadth, with revenue-stress and capex-stress flags for a single red; age limits on every reading; A6 counts rout days over five sessions; E2 on two closes; a search for evidence against deflation in every run; free cash flow after capex as context under B1. Revision 2026-12-15: a C1 print counts as read when its page states the level, its date and the data provider, with a second publisher agreeing.

## How bubbles actually pop: the dot-com sequence as a template

| Stage | Dot-com timing | What it looked like | Signals that catch it |
|---|---|---|---|
| 1. Price break | Mar 10 – Apr 14, 2000 | Nasdaq -25% in 5 weeks; leaders fell first; violent bounces | Drawdowns, VIX, breadth |
| 2. Funding window closes | Apr – Jun 2000 | IPO calendar dries up; late-stage rounds pulled; secondaries mark down | Private-market signals |
| 3. Revenue misses | Q3 – Q4 2000 | Customers slow orders; "visibility" language appears; channel inventory builds | Guidance, ARR growth, GPU pricing |
| 4. Capex cliff | Jan – Apr 2001 | Telecom and enterprise capex guidance cut 20-40%; Cisco $2.2B inventory write-down | Capex guidance, lease cancellations |
| 5. Credit and bankruptcies | 2001 – 2002 | Debt-funded builders (Global Crossing, WorldCom) default; spreads blow out | CDS, HY spreads, covenant breaches |

Two lessons for the monitor: (a) price falls first but is noisy; capex cuts and credit stress are the confirmations.
(b) The whole process took 12-18 months. "Popping" is a stage progression, not a single day.

## Pillar A: Price and market structure (Stage 1 detectors, noisy but earliest)

| # | Signal | Green | Yellow | Red | How to check |
|---|---|---|---|---|---|
| A1 | NVDA drawdown from 52-week high | < 15% | 15-25% | > 25% | Yahoo Finance NVDA; compare close to 52w high |
| A2 | SOX (semis) drawdown from high | < 10% | 10-20% | > 20% | Yahoo Finance ^SOX |
| A3 | Nasdaq-100 drawdown from high | < 10% | 10-20% | > 20% | Yahoo Finance ^NDX |
| A4 | Rotation: AI leaders vs equal-weight S&P (RSP) over trailing 20 trading days | Leaders ≥ RSP | Leaders lag RSP by 5-10 pts | Leaders lag RSP by > 10 pts while RSP flat/up | Compare NVDA/MSFT/AVGO basket vs RSP |
| A5 | VIX close | < 20 | 20-30 | > 30 | Yahoo Finance ^VIX |
| A6 | Rout days in the last five sessions (redefined 2026-12-11) | None | One session with NVDA or SOX down 5% or more | Two such sessions, or one with NVDA down 10% or SOX down 8%. The color falls back only when the five sessions hold no rout day | Daily closes stored in data/runs.json |

## Pillar B: Capex and guidance (Stage 3-4 detectors, the true "pop" confirmation)

| # | Signal | Green | Yellow | Red | How to check |
|---|---|---|---|---|---|
| B1 | Hyperscaler capex guidance (MSFT, GOOGL, AMZN, META, ORCL) | Raised or maintained | One company trims, or uses "digestion" / "moderating growth" language | Two or more cut 2027 guidance, or any announces a spending pause | Earnings calls, 8-Ks, Reuters/Bloomberg |
| B2 | Data-center project pauses, lease cancellations, power-contract cancellations | None credible | Analyst reports (TD Cowen-style) of cancellations; developer delays | Company-confirmed pauses at a hyperscaler, OpenAI Stargate, xAI, or a top neocloud | Search news daily |
| B3 | Nvidia quarterly results and guide vs consensus | Beat and raise | In line; data-center growth decelerating sharply | Miss, guide below consensus, or sequential data-center decline | Nvidia IR, quarterly (next report ~late Nov 2026) |
| B4 | Supply-chain signals: TSMC monthly revenue, HBM/DRAM contract prices, server ODM orders | Growing YoY, prices firm | TSMC YoY growth halves; memory prices flat | TSMC YoY negative; memory contract prices falling; ODM order cuts reported | TSMC monthly release (~10th of month), TrendForce |
| B5 | Policy and power (added 2026-11-06): state and local actions that slow the buildout in the top data-center states (TX, GA, OH, PA, VA, AZ, and any state hosting a Stargate or hyperscaler flagship) | Nothing beyond ordinary permitting | Proposed state moratoria, an incoming governor's pause commitment, local ballot measures against data centers, or interconnection and large-load rule changes under consideration | An enacted or executive-ordered state pause, a permit denial that halts a named hyperscaler, Stargate or top-neocloud project, or a utility-commission order curtailing large loads | State legislatures, PUCs and ERCOT, permit dockets, Reuters/Bloomberg, Data Center Dynamics. Joins the Stage 4 rule only together with a company confirmation (B2 red); alone it is a leading indicator |

## Pillar C: Financing and credit (Stage 5 detectors, the systemic ones)

| # | Signal | Green | Yellow | Red | How to check |
|---|---|---|---|---|---|
| C1 | Oracle 5-year CDS spread (absolute bands; use only a print with a date, else carry the last dated value and mark it stale; from 2026-12-15 a print counts when the page states the level, its date and the data provider, and a second publisher gives the same three) | < 150 bp | 150-250 bp | > 250 bp | Search "Oracle CDS" news; Bloomberg/Reuters/LSEG coverage |
| C2 | HY tech bond yield minus 10y Treasury (whalequant.io/en/tech-bubble-spread) | < 3.5% | 3.5-5.0% | > 5.0% | Fetch whalequant page |
| C3 | US high-yield OAS (FRED BAMLH0A0HYM2) | < 350 bp | 350-500 bp | > 500 bp | FRED API (keyed by the cloud environment's network secret, from 2026-11-06); FINRA corporate-bond breadth and sentiment aggregates as daily context, never a color on their own |
| C4 | AI debt deal reception, judged on first-week secondary trading (revised 2026-11-06) | A deal priced in the last 30 days trades at or above issue one week later, or no deal and no stress | A new deal trades below 98 in its first week, or is repriced wider, downsized or delayed; oversubscription alone never scores green | A deal pulled or trading below 95 in its first week, a covenant breach, a downgrade to junk, or a private-credit fund gating redemptions | Wire reports of secondary prices; FINRA TRACE via API once configured |
| C5 | Neocloud equity and debt (CRWV, NBIS, IREN, APLD) | Stable | CRWV -30% from high or bonds < 90 cents | CRWV bonds < 80 cents, going-concern language, or a peer default | Yahoo Finance; wire reports of bond prices (FINRA's public API carries no per-bond prices) |

## Pillar D: Demand and revenue validation (Stage 2-3 detectors)

| # | Signal | Green | Yellow | Red | How to check |
|---|---|---|---|---|---|
| D1 | OpenAI / Anthropic / xAI revenue run-rate growth | Still doubling or better YoY | Growth rate halves vs prior report; internal targets reportedly missed | Run-rate flat or down; layoffs at a top lab | The Information, Reuters, Bloomberg |
| D2 | Private-market pricing: secondary discounts, down rounds, pulled rounds | Rounds oversubscribed, secondaries at premium | Secondaries 10-20% below last round; a round delayed | Down round at a top-5 lab; secondaries > 25% below; tender offer cancelled | Search news |
| D3 | GPU rental price (H100 per hour) 3-month change | Flat or up | -15% to -30% | < -30%, or reports of idle capacity / neoclouds cutting prices to fill | Lambda, SFCompute index, Vast.ai, news |
| D4 | Enterprise adoption: Census Bureau Business Trends and Outlook Survey share of firms using AI, biweekly (revised 2026-11-06) | Rate rising over the last three readings | Flat within half a point over three readings; negative ROI studies can move green to yellow only | Falling over three readings, or disclosed seat declines at a major vendor | The BTOS national file (census.gov/hfp/btos/downloads/National.xlsx, question 7 "Yes", three latest cycles; no key needed, updated every second Thursday); earnings calls as commentary |
| D5 | AI-startup casualty rate | Isolated | Several notable shutdowns or fire-sales in a month | Wave of shutdowns; secondhand GPU glut reported | Search news |

## Pillar E: Sentiment and narrative (coincident/contrarian, NOT confirmation)

| # | Signal | Green | Yellow | Red | How to check |
|---|---|---|---|---|---|
| E1 | BofA Global Fund Manager Survey: "AI bubble" as top tail risk; "Long Mag7" most crowded | < 30% cite AI bubble | 30-45% | > 45%, AND cash levels rising | Monthly, ~2nd Tuesday |
| E2 | Narrative volume: Google News RSS pace of "AI bubble" items over 7 days vs the Sep 15 baseline of 13.7 a day (redefined 2026-12-11; thresholds carried over from the GDELT definition, not calibrated) | < 1.5x | 1.5-3x | > 3x | Google News RSS search feed; Not scored if it fails; GDELT and Google Trends quoted as cross-checks when they answer |
| E3 | Public trackers: aibubble.watch score, aibubblemonitor.com index, Polymarket "burst by June 30, 2027" Yes price (redefined 2026-12-11). Deteriorating means today's own reading is above the reading five rows earlier by more than 3 points (the scores) or 10 points (Polymarket) | Fewer than two deteriorating | Two of three deteriorating | All three deteriorating | Fetch each; Not scored if fewer than two can be read; boomorbubble.ai retired by its publisher |
| E4 | Equity issuance and insider selling at AI infrastructure names: hyperscalers, Oracle, neoclouds, chipmakers, labs (revised 2026-11-06) | Ordinary issuance and insider sales | A large secondary or convertible priced at a discount above 5%, a record quarter of insider sales, or day-one IPO doublings | A pulled or failed offering, or an IPO withdrawal or postponement | 424B prospectuses and 8-Ks, Form 4 coverage, Renaissance Capital, wires |

Tracker readings behind E3 (aibubble.watch score, aibubblemonitor.com score, Polymarket's "AI bubble burst in 2026?" price) are stored in each run row's trackers object and shown on the dashboard's Trackers strip. Polymarket (gamma-api events by slug) and aibubblemonitor.com (api/index/current) are read as JSON; aibubble.watch is read from its page. boomorbubble.ai was retired by its publisher: the rows through 2026-12-10 keep its red-gauge count, later rows leave it out, and the dashboard no longer shows it.

Important: E-pillar signals have fired several times since 2025 (Aug 2025 MIT "95%" study, Nov 2025 Burry short, etc.) without a Stage 3-5 progression. Treat narrative spikes as a prompt to check Pillars B-D, not as evidence on their own.

## Pillar F: Macro transmission (added 2026-09-17; amplifier, never a stage trigger)

Why it exists: the 5% Treasury did more damage to the AI trade in September 2026 than any AI-specific fact, and the Fed chair tied rising long yields to hyperscaler issuance ("competition for capital"). That is a feedback loop specific to this boom: AI debt raises the risk-free rate, which raises AI's discount rate and funding cost. Inflation matters because it decides whether the Fed can cut to refloat long-duration assets.

| # | Signal | Green | Yellow | Red | How to check |
|---|---|---|---|---|---|
| F1 | 10-year Treasury yield level | < 4.5% | 4.5-5.25% | > 5.25% | FRED DGS10, Yahoo ^TNX |
| F2 | Bond volatility, MOVE index | < 100 | 100-130 | > 130 | Yahoo ^MOVE |
| F3 | Term premium (FRED THREEFYTP10) or auction reception | < 0.5% | 0.5-1.0%, or one tailed 10y/30y auction | > 1.0%, or two consecutive tails | FRED; auction coverage |
| F4 | Inflation regime: 10y breakeven, Brent, headline CPI | Breakeven < 2.4%, Brent < $80, CPI < 3% | Any of breakeven 2.4-2.7%, Brent $80-100, CPI 3-4% | Breakeven > 2.7%, or Brent > $100 with CPI > 4% | FRED T10YIE, Yahoo BZ=F, BLS |
| F5 | Fed path proxy, mechanical (revised 2026-11-06): 2-year Treasury yield minus the fed funds target midpoint; a yield-spread proxy, not a meeting-by-meeting probability | Below zero | 0 to 75 bp | Above 75 bp, or a 2027 median dot above 4.5% | Treasury daily yield-curve CSV; FOMC statement for the target range; FedWatch coverage is commentary |

Amplifier rule: LOW = 0 red and at most 1 yellow; MEDIUM = 0 red and 2+ yellow, or exactly 1 red; HIGH = 2+ red. The amplifier never changes the stage. HIGH shortens the watch horizon and flags rate-sensitive signals C1, C4, C5 and D2 as at elevated risk.

Readings on 2026-09-17: F1 Y (4.95-5.01%), F2 G (MOVE 76), F3 Y (0.96%, 12-month high), F4 Y (breakeven 2.33% anchored, but Brent $104 and CPI 3.4%), F5 Y (~2.5 hikes priced). Amplifier MEDIUM. The decomposition matters: high yields with anchored breakevens and low MOVE is an orderly term-premium repricing, not an inflation panic and not yet a disorderly market.

## Pillar G: Circularity (added 2026-09-25; Stage 2-3 detector, scored on funding events and filings, not daily prices)

Why it exists: a material share of reported AI revenue is funded by the vendors' own balance sheets. Nvidia commits equity to OpenAI, CoreWeave and xAI, which buy Nvidia chips; Microsoft, Amazon, Google and Oracle fund or contract with labs that commit spend back to their clouds; SoftBank borrows at 9.75% to fund OpenAI, which pays Oracle and Nvidia; AMD sells chips for warrants. The revenue is real under GAAP, but the cash originates from lab fundraising rather than end customers, so reported growth is only as durable as the labs' ability to keep raising at rising valuations. Pillar D asks whether demand exists; Pillar G asks whether the reported growth would exist without the loop.

| # | Signal | Green | Yellow | Red | How to check |
|---|---|---|---|---|---|
| G1 | Insider share of frontier-lab funding (OpenAI, Anthropic, xAI; each primary round or tender) | Latest round majority outside capital (sovereign funds, pensions, mutual and crossover funds), plain equity, valuation step-up | Suppliers or counterparties (Nvidia, Microsoft, Amazon, Google, Oracle, AMD, Broadcom, CoreWeave, SoftBank as conduit) commit 50% or more of a round; or structured terms (ratchets, more than 1x preference, compute or revenue guarantees, chips-for-equity); or a round open more than 90 days from first report | Round closes flat or down with suppliers as the majority; a supplier raises its commitment to close a round because outsiders declined; or compute credits or vendor financing are converted to equity to cover a shortfall | Company releases (T1); Reuters, Bloomberg, FT, WSJ (T2); The Information (T3). Event-driven; carry the last value between events |
| G2 | Loop cash gap: OpenAI's annualized compute commitments (each divided by its stated term) over its revenue run-rate, plus the state of those contracts | Ratio below 2x and not rising; no deferrals | Ratio 2-5x, or rising; or credible T2/T3 reports of a site delay, capacity deferral or payment renegotiation | Company-confirmed deferral, downsizing, cancellation or restructuring of a major commitment (Oracle, Microsoft, CoreWeave, Nvidia, AMD, Broadcom, a Stargate site); or a vendor discloses a receivable problem tied to a lab | Company statements, filings, wires. Distinct from B2, which covers supply-side data-center pauses; if both apply, score both |
| G3 | Vendor filing fingerprints: Nvidia DSO, customer concentration and equity stakes in customers; Oracle current vs total RPO; server useful-life changes at any hyperscaler or neocloud | Nvidia DSO within 5 days of the year-ago quarter; top-customer share not rising; stakes in customers under 10% of quarterly revenue; Oracle current RPO growing at least half as fast as total RPO; no useful-life extensions | Any one of: DSO up 10+ days YoY; top-two-customer share up 5+ points YoY; a new multi-billion stake in a customer announced with a purchase commitment; Oracle current-RPO growth under half of total-RPO growth; a useful-life extension | A credit-loss provision or receivable write-down tied to an AI customer; Nvidia impairs a stake in a customer; Oracle total RPO falls quarter on quarter or discloses a contract modification with its largest customer; a neocloud impairs GPUs | 10-Q, 10-K and earnings calls (T1). Re-score only on a new filing: Nvidia late Aug / Nov / Feb / May, Oracle mid Sep / Dec / Mar / Jun, hyperscalers late Jan / Apr / Jul / Oct |
| G4 | Lab economics from filings (revised 2026-11-06): for each top lab, revenue growth, operating margin and operating cash flow from its S-1 or 10-Qs, or reported run-rates until it files, against its compute commitments | Both top labs: revenue growing faster than annualized commitments and operating cash flow positive | Either lab: negative adjusted operating margin, commitments outgrowing revenue, or a run-rate restatement | Either lab: a quarterly revenue decline, a missed vendor payment, or a going-concern qualification | EDGAR filings (T1); Reuters, FT, The Information for unlisted labs. Re-score on each filing or dated report |

Scoring notes: Pillar G colors are excluded from the 25-signal A-E count so historical rows stay comparable. A G signal that cannot yet be scored with a dated source carries "N" (not scored); this state is allowed in Pillar G and, from 2026-12-11, for E2 and E3 when their feeds fail. Circularity level: LOW = 0 red and at most 1 yellow (N not counted); HIGH = 0 red and 2 or more yellow; BREAKING = any red. Stage linkage: a G1 red joins the Stage 2 rule; a G2, G3 or G4 red joins the Stage 3 rule.

Provisional readings on 2026-09-25, to be confirmed by the routine's first scoring with dated sources: G1 Y (Nvidia's staged up-to-$100B investment tied to deployments, Sep 2025; AMD's 6 GW deal with warrants, Oct 2025; SoftBank's debt-funded $30B; an outside-led round at $1.2T or more under discussion per Bloomberg, Sep 15, would turn this green if it closes on plain terms). G2 Y (about $1.4T of commitments reported in Nov 2025 over roughly eight years is near 4x a $40B-plus run-rate; no confirmed deferral). G3 N and G4 N until scored from Nvidia's Q2 FY27 10-Q, Oracle's Q1 FY27 10-Q, Microsoft's FY26 Q4 call and the latest Ramp AI Index. Circularity: HIGH.

## Scoring and the daily verdict

Composite stage estimate:
- **Stage 0 (Boom intact):** no reds; at most 2 yellows, none in Pillar B or C.
- **Stage 0+ (Stress building):** no reds, but 3 or more yellows, or any yellow in Pillar B or C.
- **Stage 1 (Price break):** any red in Pillar A, no reds in B-D. Baseline state on 2026-09-15: A2 red (SOX -23.9% from its June 22 high), 8 yellows (A4, A6, B2, C1, C4, C5, D2, E4), 15 greens.
- **Stage 2 (Funding window closing):** red in D2, E4 or G1.
- **Stage 3 (Revenue validation failing):** revised 2026-12-11, requires breadth: two or more of D1, D3, B3, G2, G3, G4 red. A single red sets revenue_stress = true instead.
- **Stage 4 (Capex cliff):** revised 2026-12-11, requires breadth: B1 red, or B2 and B4 both red, or B2 red on confirmed pauses at two or more different top-tier companies inside 20 trading days (the row's pauses list names them, with the date and source of each). B2 or B4 red short of that sets capex_stress = true instead. This is the point at which "the bubble is popping" is the right headline. B5 is a leading indicator and joins no stage rule.
- **Stage 5 (Credit event):** revised 2026-11-06, requires breadth and freshness: two or more of C1, C3, C4, C5 red on prints dated within the last 10 trading days, or C3 above 500 bp, or a confirmed default, covenant breach or going-concern notice at Oracle, a top neocloud or a top lab. A red carried more than 10 trading days without a fresh dated print keeps its color but counts as yellow for this rule. A single credit red, or only stale ones, does not set Stage 5; the row carries credit_stress = true and the stage label adds "with credit stress in the leveraged layer". Confirmation (added 2026-11-11): a print is fresh for this rule only if it was read in a T1, T2 or T3 source that states the level and its date and was published on or after that date. A level relayed only by T4 or T5 pages, including an aggregator citing a data vendor or a wire whose original could not be opened, is unconfirmed: the signal keeps its color, the stage stays where confirmed evidence puts it, the label adds "(fresh print unconfirmed)", and a concern is opened to find T1-T3 confirmation within five trading days. Exception for C1 (added 2026-12-15): a print that meets the provider rule above counts as read at source, although its carrier is not a T1-T3 source.

Also report: count of reds, count of yellows (Pillars A-E, 25 signals), the macro amplifier (Pillar F), the circularity level (Pillar G), the credit-stress, revenue-stress and capex-stress flags, and which signals changed color since the previous check.

Hysteresis (added 2026-11-06): level-based signals A1, A2, A3, A5, C2, C3, F1, F2, F3's term-premium leg and F5, and from 2026-12-11 E2 on its pace ratio, change color only when the reading has been beyond the threshold on two consecutive trading-day closes, today's and the previous row's. A single close beyond the line keeps the prior color and the reading says "first close beyond threshold". Event-based signals change immediately. Pillar F changes are reported in the F scoreboard line, not in the changed-signals list.

Breadth (added 2026-12-11, after two outside reviews of the analysis): the stage is the highest one whose test is met, and one company's stalled revenue or one paused project is stress rather than a stage. Under the earlier rule a single report of flat revenue at one lab set Stage 3 on Dec 4, and one neocloud's construction pause set Stage 4 on Dec 10. The stress flags sit beside the stage, so the page shows price, funding, revenue, capex and credit as separate tracks instead of one ladder.

Age limits (added 2026-12-11): every reading has a maximum age in trading days, counted from the date of its observation: A1 5, A2 5, A3 5, A4 5, A5 5, A6 5, B1 75, B2 none, B3 75, B4 25, B5 none, C1 10, C2 10, C3 10, C4 none, C5 10, D1 none, D2 none, D3 25, D4 25, D5 none, E1 25, E2 5, E3 5, E4 none, F1 5, F2 5, F3 25, F4 25, F5 5, G1 none, G2 none, G3 75, G4 75. "none" marks a reading that holds until an event reverses it, such as a confirmed pause. A reading older than its limit keeps its color, is marked unconfirmed on the page, and does not count toward a stage's test; it still sets its stress flag, because an old red is unconfirmed, not gone. The case that prompted this: Oracle's CDS red rested on a print dated Oct 15 and was carried for eight weeks while the sources that quote the spread were out of reach.

Evidence against the thesis (added 2026-12-11): every run searches for the strongest dated evidence that the build-out is intact and reports it in a section of the brief, found or not. Broadcom, AMD and Micron are on the filing watchlist so that supplier results are logged in either direction; they do not set B3, which follows Nvidia. B1's reading ends with the five hyperscalers' free cash flow after capex over the last four reported quarters, computed by scripts/fcf.py from the tagged cash-flow lines in SEC filings and stored in data/fcf.json. It is context and sets no color.

Cadence (changed 2026-11-06): the full check runs after the US close (23:00 UTC) so each row reflects the same day's close and after-hours earnings; a separate overnight watch runs before the open (13:00 UTC), alerts only on moves or facts that would flip a signal or settle a concern, and writes an event rather than a row. A run started by hand before the close writes a row marked as_of "open" from the last completed close, with its brief at briefs/YYYY-MM-DD-open.md; the scheduled after-close run replaces that row, so runs.json keeps one row per trading day.

## Source register (added 2026-09-17)

Network access decides what the routine can reach; this register decides what it may believe. Tiers: T1 primary (filings, Fed, FRED, BLS, company IR for own numbers, rating agencies, exchange data, Polymarket, BofA FMS) can change a color alone; T2 wire and major financial press (Reuters, Bloomberg, FT, WSJ, AP, CNBC, Nikkei) can change a color if dated within 7 days; T3 specialists (SemiAnalysis, TrendForce, The Information, DCD, GlobalCapital, IFR, Creditflux, ASR, SFA, TechCrunch, Axios, Epoch AI, FactSet Insight, GPU price indices) only inside their domain; T4 aggregators and secondary (Fool, 24/7, Benzinga, GuruFocus, Seeking Alpha news, TipRanks, MarketBeat, Investing.com, crypto news, MT Newswires Market Chatter, Substacks, X) are leads only and cannot change a color or count toward a stage rule; T5 interested parties (companies on themselves, CEOs, short sellers, underwriter-strategists, vendor blogs, subscription trackers, committed bull/bear publishers) are always OPINION and carry an incentive tag: [long-AI incentive], [short-AI incentive], [engagement incentive], [conflicted: underwriter and strategist], [tracker sells subscriptions]. Higher tier wins a conflict. The brief reports source counts by tier and lists T4/T5-only claims.

## Evidence rule and checks (added 2026-12-11)

Added 2026-12-11. A reading is 'opened' when the run read the fact in the source itself: an API, a data file, a filing index or a filing's own text, or the full text of an article or release. It is a 'lead' when it arrived only through a search snippet, a headline, or a page citing an outlet the run could not open. A signal may change color only on an opened primary, wire or specialist source, or on mechanics computed from stored data. A lead keeps the previous color, is shown as pending, and opens a concern to confirm it within five trading days. A source that was refused is reported as 'could not check', never as 'not found'. scripts/validate.py enforces the mechanical parts before every publish and on every push.

The stages are a rule-based classification on a dot-com template. They are a heuristic for organising evidence, not a validated model: there is one historical episode to compare against, the thresholds were set by judgment, and several signals move together, so the red count is not a count of independent confirmations.

The checker reads `data/framework.json` for the signal list, the market holidays and the dates of rule changes. Rows scored before a rule change were not re-scored; the dashboard marks each change in the trend table.
