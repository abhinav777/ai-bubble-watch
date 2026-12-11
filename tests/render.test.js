// Renders the classic layout, classic.html (assets/app.js) and classic-retro.html (assets/retro.js), against a stub page.
// The default layout, index.html and retro.html, has its own cases in tests/render-v2.test.js.
// Run: node tests/render.test.js  (no dependencies; exits 1 if any case fails)
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const clone = (x) => JSON.parse(JSON.stringify(x));
const tick = () => new Promise((r) => setTimeout(r, 0));

globalThis.AIBW = require(path.join(ROOT, 'assets', 'status.js'));

// ---- stub page -------------------------------------------------------------------------------------------------
// One plain object per id="..." found in the page's HTML, so a script asking for an element the page lacks gets null, as in a browser.
function elementsOf(htmlFile) {
  const els = {};
  for (const m of read(htmlFile).matchAll(/<[a-z0-9]+\b[^>]*\bid="([^"]+)"[^>]*>/gi)) {
    const cls = /\bclass="([^"]*)"/.exec(m[0]);
    els[m[1]] = { id: m[1], innerHTML: '', className: cls ? cls[1] : '', hidden: /\shidden\b/.test(m[0]), onclick: null };
  }
  return els;
}
const response = (body) => ({ ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body });
const notFound = () => ({ ok: false, status: 404, json: async () => { throw new Error('404'); }, text: async () => '' });
const MISSING = Symbol('404');   // as a replacement: the file does not exist

// Runs one page script. `files` maps a fetched path to replacement content (any JSON value, a string, or MISSING); anything else is read
// from the repository. The map is consulted on every fetch, so a test can change it between timer ticks.
async function run(script, htmlFile, files = {}) {
  const page = { els: elementsOf(htmlFile), timers: [], reloads: 0, fetched: [], error: null, files };
  globalThis.document = { getElementById: (id) => page.els[id] || null };
  globalThis.fetch = async (u) => {
    const key = String(u);
    page.fetched.push(key);
    if (Object.prototype.hasOwnProperty.call(files, key)) {
      const v = files[key];
      return v === MISSING ? notFound() : response(typeof v === 'string' ? v : JSON.stringify(v));
    }
    const file = path.join(ROOT, key);
    return fs.existsSync(file) ? response(fs.readFileSync(file, 'utf8')) : notFound();
  };
  globalThis.setInterval = (fn, ms) => { page.timers.push({ fn, ms }); return page.timers.length; };   // never scheduled, so the process exits
  globalThis.location = { reload() { page.reloads++; } };
  try {
    const done = vm.runInThisContext(read(script), { filename: script });   // the scripts are async IIFEs
    if (done && typeof done.then === 'function') await done;
  } catch (e) { page.error = e; }
  await tick(); await tick();
  return page;
}
const index = (files) => run('assets/app.js', 'classic.html', files);
const retro = (files) => run('assets/retro.js', 'classic-retro.html', files);
const htmlOf = (page) => Object.values(page.els).map((e) => e.innerHTML + ' ' + e.className).join('\n');

// A fixed clock for the cases that depend on the schedule.
const RealDate = Date;
function setNow(iso) {
  if (!iso) { globalThis.Date = RealDate; return; }
  const t = new RealDate(iso).getTime();
  globalThis.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(t); }
    static now() { return t; }
  };
}

// ---- tiny harness ----------------------------------------------------------------------------------------------
let failed = 0;
const pending = [];
const test = (name, fn) => pending.push({ name, fn });
const ok = (cond, what) => { if (!cond) throw new Error(what); };
const eq = (got, want, what) => { if (got !== want) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };
const has = (page, id, text) => ok(page.els[id] && page.els[id].innerHTML.includes(text), `#${id} should contain ${JSON.stringify(text)}`);
const hasNot = (page, id, text) => ok(page.els[id] && !page.els[id].innerHTML.includes(text), `#${id} should not contain ${JSON.stringify(text)}`);
const clean = (page) => ok(!page.error, 'script threw: ' + (page.error && (page.error.stack || page.error)));
const countOf = (s, needle) => s.split(needle).length - 1;
const unhandled = [];
process.on('unhandledRejection', (e) => unhandled.push(e));

const NEEDLES = ['<img src=x', '<script>x', 'javascript:alert'];
const noNeedles = (page, label) => { for (const n of NEEDLES) ok(!htmlOf(page).includes(n), `${label}: rendered HTML contains ${JSON.stringify(n)}`); };
const latestOf = (runs) => runs.reduce((m, x) => (x.date > m.date ? x : m), runs[0]);

// A small synthetic history: five trading days with only the required fields, so the per-row guards are exercised as well.
const miniRuns = () => [
  { date: '2026-11-02', close_date: '2026-11-02', as_of: 'close', stage: 1, reds: 1, yellows: 8, greens: 16 },
  { date: '2026-11-03', close_date: '2026-11-03', as_of: 'close', stage: 1, reds: 1, yellows: 9, greens: 15 },
  { date: '2026-11-04', close_date: '2026-11-04', as_of: 'close', stage: 2, reds: 2, yellows: 9, greens: 14 },
  { date: '2026-11-05', close_date: '2026-11-05', as_of: 'close', stage: 2, reds: 2, yellows: 9, greens: 14 },
  { date: '2026-11-06', close_date: '2026-11-06', as_of: 'close', stage: 3, reds: 4, yellows: 9, greens: 12 },
];

// ---- cases -----------------------------------------------------------------------------------------------------
test('1 real data renders both pages and #now-body contains "Stage"', async () => {
  const a = await index();
  clean(a);
  has(a, 'now-body', 'Stage');
  hasNot(a, 'now-body', 'class="err"');
  has(a, 'live', 'trading days');
  has(a, 'trend', '<tbody><tr');
  has(a, 'score', 'class="pillar"');
  has(a, 'log', '<li>');
  has(a, 'framework-body', 'Source register');
  ok(a.els['baseline-body'].innerHTML.length > 100, '#baseline-body should hold the reference fragment');
  eq(a.timers.length, 1, 'timers registered');
  eq(a.timers[0].ms, 120000, 'timer period');
  const b = await retro();
  clean(b);
  has(b, 'retro', 'Stage calls');
  hasNot(b, 'retro', 'class="err"');
  has(b, 'retro', '<th>Rules</th>');
  has(b, 'retro', 'Calls made under earlier rules were not re-scored when the rules changed.');
  has(b, 'live', 'concerns logged');
});

test('2 with no runs both pages show the empty message and do not throw', async () => {
  for (const empty of [[], {}, null, [null, 7, { stage: 1 }]]) {
    const label = JSON.stringify(empty);
    const a = await index({ 'data/runs.json': empty });
    clean(a);
    has(a, 'now-body', 'No scored days yet.');
    eq(a.els.trend.innerHTML, '', '#trend for runs=' + label);
    eq(a.timers.length, 0, 'timers for runs=' + label);
    const b = await retro({ 'data/runs.json': empty });
    clean(b);
    has(b, 'retro', 'No scored days yet.');
  }
  const gone = await index({ 'data/runs.json': MISSING });
  clean(gone);
  has(gone, 'now-body', 'Could not load data');
});

test('3 hostile changed[0] and top[0].url are escaped or dropped everywhere', async () => {
  const runs = json('data/runs.json');
  const latest = latestOf(runs);
  latest.changed = [{ signal: '<img src=x onerror=alert(1)>', from: 'Y', to: 'R', why: '<script>x</script>' }].concat((latest.changed || []).slice(1));
  latest.top = (latest.top && latest.top.length) ? latest.top : [{ kind: 'HARD', t: 'A development' }];
  latest.top[0].url = 'javascript:alert(1)';
  const files = { 'data/runs.json': runs };
  const a = await index(files);
  clean(a);
  noNeedles(a, 'index');
  has(a, 'now-body', '&lt;img src=x onerror=alert(1)&gt;');     // still shown, as text
  has(a, 'now-body', '&lt;script&gt;x&lt;/script&gt;');
  has(a, 'trend', '&lt;img src=x onerror=alert(1)&gt; Y&rarr;R');
  const b = await retro(files);
  clean(b);
  noNeedles(b, 'retro');
});

test('4 rule-change rows appear in the trend table and the retro Rules column when fw.rule_changes is supplied', async () => {
  const fw = json('data/framework.json');
  fw.rule_changes = [
    { date: '2026-10-30', t: 'Before the first run' },
    { date: '2026-11-04', t: 'On a run date' },
    { date: '2026-11-05', t: 'On the next run date <b>' },
    { date: '2026-11-10', t: 'After the last run' },
  ];
  const files = { 'data/runs.json': miniRuns(), 'data/framework.json': fw };
  const a = await index(files);
  clean(a);
  const trend = a.els.trend.innerHTML;
  const cols = countOf(trend.slice(0, trend.indexOf('</thead>')), '<th>');
  eq(countOf(trend, '<tr class="rulechange">'), 4, 'rule-change rows');
  eq(countOf(trend, `<tr class="rulechange"><td colspan="${cols}">`), 4, `rule-change rows spanning all ${cols} columns`);
  has(a, 'trend', 'Rules changed Wed, Nov 4: On a run date');
  has(a, 'trend', 'On the next run date &lt;b&gt;');
  // newest first: each marker sits below the first run on or after its date and above the last run before it
  const order = [...trend.slice(trend.indexOf('<tbody>')).matchAll(/<tr( class="rulechange")?><td[^>]*>(?:Rules changed )?([A-Z][a-z]{2}, [A-Z][a-z]{2} \d+)/g)].map((m) => (m[1] ? 'rules ' : 'run ') + m[2]);
  eq(order.join(' | '), ['rules Tue, Nov 10', 'run Fri, Nov 6', 'run Thu, Nov 5', 'rules Thu, Nov 5', 'run Wed, Nov 4', 'rules Wed, Nov 4', 'run Tue, Nov 3', 'run Mon, Nov 2', 'rules Fri, Oct 30'].join(' | '), 'row order');
  // without the field there are no marker rows
  const plainFw = clone(fw); delete plainFw.rule_changes;
  const plain = await index({ 'data/runs.json': miniRuns(), 'data/framework.json': plainFw });
  clean(plain);
  eq(countOf(plain.els.trend.innerHTML, 'rulechange'), 0, 'rule-change rows without fw.rule_changes');
  // retro: each stage call names the rule set in force on its date
  const b = await retro(files);
  clean(b);
  const calls = [...b.els.retro.innerHTML.matchAll(/<tr><td>([^<]+)<\/td><td>([^<]+)<\/td><td>([^<]+)<\/td>/g)].map((m) => m.slice(1, 4).join(' / '));
  eq(calls.join(' | '), ['Mon, Nov 2 / 1 / Fri, Oct 30', 'Wed, Nov 4 / 2 / Wed, Nov 4', 'Fri, Nov 6 / 3 / Thu, Nov 5'].join(' | '), 'stage calls');
  const c = await retro({ 'data/runs.json': miniRuns(), 'data/framework.json': plainFw });
  clean(c);
  has(c, 'retro', '<td>Mon, Nov 2</td><td>1</td><td>—</td>');
});

test('5 backfilled concerns are marked and kept out of the hit rate', async () => {
  const c = (id, status, extra) => Object.assign({ id, opened: '2026-10-0' + id.slice(1), concern: 'Concern ' + id, signals: ['C4'], status, resolved: status === 'open' ? null : '2026-10-20', outcome: status === 'open' ? null : 'Outcome ' + id }, extra);
  const concerns = [
    c('c1', 'materialized', { backfilled: true }), c('c2', 'materialized', { backfilled: true }),
    c('c3', 'materialized'), c('c4', 'partly'), c('c5', 'did_not'), c('c6', 'open', { deadline: '2026-12-31', resolve_if: 'x' }),
  ];
  const b = await retro({ 'data/concerns.json': concerns });
  clean(b);
  has(b, 'retro', 'Of the 3 settled concerns that were logged before their outcome was known, 67% came true at least in part and 33% in full.');
  has(b, 'retro', 'Another 2 were written with hindsight on Nov 4, 2026; they are listed but not counted in that rate.');
  has(b, 'retro', '<b>3</b></span> materialized');                       // the counts sentence still covers every concern
  hasNot(b, 'retro', 'settled, ');                                        // the old single percentage is gone
  const all = b.els.retro.innerHTML.slice(b.els.retro.innerHTML.indexOf('Every concern'));
  eq(countOf(all, '<span class="mark">Backfilled</span>'), 2, 'Backfilled marks in the full list');
  // no backfilled flags: the rate sentence stands alone
  const d = await retro({ 'data/concerns.json': concerns.map((x) => { const y = clone(x); delete y.backfilled; return y; }) });
  clean(d);
  has(d, 'retro', 'Of the 5 settled concerns that were logged before their outcome was known, 80% came true at least in part and 60% in full.');
  hasNot(d, 'retro', 'hindsight');
  hasNot(d, 'retro', 'Backfilled');
});

test('6 optional fields: coverage line, basis marks, as_of, snippet events, method note and evidence rule', async () => {
  const runs = miniRuns();
  const fw = json('data/framework.json');
  const ids = fw.pillars.flatMap((p) => p.signals.map((s) => s.id));
  const latest = runs[runs.length - 1];
  latest.signals = {};
  ids.forEach((id, i) => { latest.signals[id] = { c: 'G', v: 'reading ' + id, basis: i < 3 ? 'carried' : i < 5 ? 'snippet' : i < 6 ? 'none' : 'opened' }; });
  latest.signals[ids[0]].as_of = '2026-11-05';
  latest.signals[ids[7]].c = 'N';                                          // opened, but not scored
  // the Dec 11 flags: a red too narrow to move the stage, and a red past its age limit
  Object.assign(latest, { credit_stress: true, revenue_stress: true, capex_stress: false });
  Object.assign(latest.signals.C1, { c: 'R', stale: true, as_of: '2026-10-15' });
  latest.signals.D1.c = 'R';
  fw.method_note = 'Method note text.';
  fw.evidence = { rule: 'Evidence rule text.' };
  const events = [
    { date: '2026-11-06', type: 'hard', tier: 'T2', basis: 'snippet', signals: ['B2'], t: 'A lead', url: 'https://example.com/a' },
    { date: '2026-11-05', type: 'hard', tier: 'T1', basis: 'opened', signals: ['B1'], t: 'A filing', url: 'docs/x.md' },
  ];
  const a = await index({ 'data/runs.json': runs, 'data/framework.json': fw, 'data/events.json': events });
  clean(a);
  has(a, 'now-body', `Coverage today: ${ids.length - 7} read at source, 3 carried, 2 unopened leads, 2 not scored.`);
  const score = a.els.score.innerHTML;
  eq(countOf(score, '<span class="mark">carried</span>'), 3, 'carried marks');
  eq(countOf(score, '<span class="mark">lead, not opened</span>'), 2, 'lead marks');
  eq(countOf(score, 'as of Nov 5'), 1, 'as_of notes');
  has(a, 'now-body', 'Revenue stress</span> one revenue signal is red. Stage 3 needs two.');
  has(a, 'now-body', 'Credit stress</span> in the leveraged layer');
  has(a, 'now-body', 'Unconfirmed since Oct 15: the reading is past its age limit.');
  hasNot(a, 'now-body', 'Capex stress');
  eq(countOf(score, 'unconfirmed: past its age limit'), 1, 'age marks');
  eq(countOf(a.els.log.innerHTML, 'lead, not opened'), 1, 'lead marks in the event log');
  has(a, 'log', '<a href="docs/x.md">source</a>');
  ok(a.els['framework-body'].innerHTML.startsWith('<p>Method note text.</p>'), 'method note should be the first paragraph');
  const f = a.els['framework-body'].innerHTML;
  ok(f.indexOf('<h3>Evidence rule</h3><p>Evidence rule text.</p>') > f.indexOf('<h3>Scoring notes</h3>'), 'evidence rule should follow the scoring notes');
  ok(f.indexOf('<h3>Evidence rule</h3>') < f.indexOf('<h3>Source register</h3>'), 'evidence rule should precede the source register');
  // rows without any basis: no coverage line, no marks
  const b = await index({ 'data/runs.json': miniRuns(), 'data/events.json': events.map((e) => { const y = clone(e); delete y.basis; return y; }) });
  clean(b);
  hasNot(b, 'now-body', 'Coverage today');
  hasNot(b, 'log', 'lead, not opened');
});

test('7 hostile values in every data field never reach the page as markup or as a script link', async () => {
  const PAYLOAD = '"><img src=x onerror=alert(1)><script>x</script>';
  const isUrlKey = (k) => /url$/i.test(k);
  // gentle: keep dates, ids and enumerations so every branch still runs; poison free text and links
  const gentle = (v, k) => Array.isArray(v) ? v.map((x) => gentle(x, k))
    : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, gentle(x, kk)]))
    : typeof v !== 'string' ? v
    : isUrlKey(k || '') ? 'javascript:alert(1)'
    : (/^\d{4}-\d{2}-\d{2}/.test(v) || /^[A-Za-z0-9_]{1,12}$/.test(v)) ? v
    : v + PAYLOAD;
  // harsh: every leaf, numbers and dates included, becomes the payload (numbered, so no two values compare equal)
  let serial = 0;
  const harsh = (v, k) => Array.isArray(v) ? v.map((x) => harsh(x, k))
    : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, harsh(x, kk)]))
    : isUrlKey(k || '') ? 'javascript:alert(1)' : PAYLOAD + (serial++);
  const DATA = ['data/runs.json', 'data/events.json', 'data/concerns.json', 'data/framework.json', 'data/status.json'];
  const real = Object.fromEntries(DATA.map((p) => [p, json(p)]));
  // make sure the optional fields are present, whether or not the repository's data carries them yet
  real['data/runs.json'].forEach((r) => Object.values(r.signals || {}).forEach((sig, i) => { sig.basis = ['carried', 'snippet', 'opened', 'none'][i % 4]; sig.as_of = r.date; }));
  real['data/events.json'].forEach((e) => { e.basis = e.basis || 'snippet'; });
  real['data/concerns.json'].forEach((c, i) => { if (i % 2) c.backfilled = true; });
  const rfw = real['data/framework.json'];
  rfw.rule_changes = (rfw.rule_changes && rfw.rule_changes.length) ? rfw.rule_changes : [{ date: '2026-11-06', t: 'A rule change' }];
  rfw.method_note = rfw.method_note || 'A method note';
  rfw.evidence = rfw.evidence || { rule: 'An evidence rule' };
  const poison = (fn, keepRunDates) => {
    const files = Object.fromEntries(DATA.map((p) => [p, fn(clone(real[p]))]));
    if (keepRunDates) files['data/runs.json'].forEach((r, i) => { r.date = real['data/runs.json'][i].date; });
    return files;
  };
  // mixed: hostile rows, events and concerns under intact run dates and an intact framework, so lookups by date and signal id still hit
  const mixed = () => Object.assign(poison(harsh, true), { 'data/framework.json': gentle(clone(real['data/framework.json'])) });
  // put the overnight strip on screen with a hostile note: a trading morning after the latest row, with today's heartbeat
  const last = latestOf(real['data/runs.json']).date;
  const next = new RealDate(last + 'T14:00:00Z'); do { next.setUTCDate(next.getUTCDate() + 1); } while ([0, 6].includes(next.getUTCDay()));
  const today = next.toISOString().slice(0, 10);
  const stripOn = (files) => { files['data/framework.json'].market_holidays = []; files['data/status.json'] = { overnight: { date: today, result: 'alert', note: PAYLOAD, last_run_utc: PAYLOAD } }; return files; };
  try {
    setNow(next.toISOString());
    const variants = [['gentle', stripOn(poison(gentle))], ['harsh', poison(harsh)], ['harsh with real run dates', stripOn(poison(harsh, true))], ['mixed', stripOn(mixed())]];
    for (const [label, files] of variants) {
      const a = await index(files);
      clean(a);
      noNeedles(a, 'index, ' + label);
      const b = await retro(files);
      clean(b);
      noNeedles(b, 'retro, ' + label);
      if (label === 'gentle') {   // make sure the poisoned branches really rendered
        has(a, 'now-body', '&lt;img src=x');
        has(a, 'score', '&lt;img src=x');
        has(a, 'score', 'lead, not opened');
        has(a, 'trend', 'class="rulechange"');
        has(a, 'framework-body', 'Evidence rule');
        has(a, 'log', '&lt;img src=x');
        has(a, 'strip', '&lt;img src=x');
        eq(a.els.strip.hidden, false, 'strip shown');
        hasNot(a, 'log', '>source</a>');                                   // every event link was a javascript: URL
        has(b, 'retro', '&lt;img src=x');
        has(b, 'retro', 'Backfilled');
      }
      if (label === 'mixed') {
        has(a, 'score', 'as of &quot;&gt;&lt;img src=x');                   // a hostile as_of is shown as text
        has(a, 'score', 'vs prev &quot;&gt;&lt;img src=x');                 // and so is a hostile color
      }
    }
  } finally { setNow(null); }
});

test('8 the two-minute timer refreshes the overnight strip and the event log, and reloads when a new row lands', async () => {
  const fw = json('data/framework.json'); fw.market_holidays = [];
  const ev = (i, extra) => Object.assign({ date: '2026-12-' + String(1 + (i % 9)).padStart(2, '0'), type: 'hard', tier: 'T2', signals: [], t: 'Event ' + i }, extra);
  const events = Array.from({ length: 35 }, (_, i) => ev(i));
  const files = {
    'data/runs.json': [{ date: '2026-12-10', close_date: '2026-12-10', as_of: 'close', stage: 4, reds: 7, yellows: 10, greens: 8 }],
    'data/framework.json': fw,
    'data/events.json': events,
    'data/status.json': { overnight: { date: '2026-12-10', result: 'quiet', note: 'yesterday' } },
  };
  const lis = (page) => countOf(page.els.log.innerHTML, '<li>');
  try {
    setNow('2026-12-11T14:00:00Z');                                        // Friday, an hour after the overnight slot
    const a = await index(files);
    clean(a);
    eq(a.els.strip.hidden, false, 'strip shown at load');
    eq(a.els.strip.className, 'strip missing', 'strip class at load');
    eq(lis(a), 30, 'events shown at load');
    eq(a.els['log-more'].hidden, false, '"Show all events" visible at load');
    const timer = a.timers[0].fn;

    // the morning alert arrives while the tab is open
    files['data/status.json'] = { overnight: { date: '2026-12-11', result: 'alert', note: 'Morning alert note', last_run_utc: '2026-12-11T13:05:00Z' } };
    files['data/events.json'] = events.concat([ev(99, { date: '2026-12-11', type: 'overnight', t: 'Morning alert event' })]);
    a.fetched.length = 0;
    await timer(); await tick();
    ok(a.fetched.includes('data/status.json') && a.fetched.includes('data/events.json'), 'timer should re-fetch status.json and events.json');
    eq(a.els.strip.className, 'strip alert', 'strip class after the alert');
    has(a, 'strip', 'Morning alert note');
    has(a, 'log', 'Morning alert event');
    eq(lis(a), 30, 'events shown while collapsed');
    eq(a.reloads, 0, 'reloads so far');

    // expanding the log survives the next refresh
    a.els['log-more'].onclick();
    eq(lis(a), 36, 'events shown after "Show all events"');
    eq(a.els['log-more'].hidden, true, '"Show all events" hidden once expanded');
    files['data/events.json'] = files['data/events.json'].concat([ev(100, { date: '2026-12-11', t: 'A later event' })]);
    await timer(); await tick();
    eq(lis(a), 37, 'events shown after a refresh while expanded');
    eq(a.els['log-more'].hidden, true, '"Show all events" still hidden');

    // a failed refresh keeps what is on screen
    files['data/status.json'] = MISSING; files['data/events.json'] = MISSING;
    await timer(); await tick();
    eq(a.els.strip.className, 'strip alert', 'strip class after a failed refresh');
    eq(lis(a), 37, 'events after a failed refresh');
    files['data/events.json'] = events;

    // the strip hides when nothing is expected (Saturday)
    setNow('2026-12-12T10:00:00Z');
    await timer(); await tick();
    eq(a.els.strip.hidden, true, 'strip hidden on Saturday');
    eq(a.reloads, 0, 'no reload while the row is unchanged');

    // a tick with nothing new reads the heartbeat and nothing else
    const beat = { overnight: { date: '2026-12-11', result: 'alert', note: 'Morning alert note', last_run_utc: '2026-12-11T13:05:00Z' },
      daily: { last_run_utc: '2026-12-10T23:14:30Z', row_date: '2026-12-10', scored_through: '2026-12-10', as_of: 'close' } };
    files['data/status.json'] = beat;
    for (let i = 0; i < 6; i++) { await timer(); await tick(); }             // lets the ten minutes of event re-reads after the alert run out
    a.fetched.length = 0;
    await timer(); await tick();
    eq(a.fetched.join(','), 'data/status.json', 'files read on a quiet tick');

    // the evening row lands, but the heartbeat has not moved yet: the page does not download the history to find out
    files['data/runs.json'] = files['data/runs.json'].concat([{ date: '2026-12-11', close_date: '2026-12-11', as_of: 'close', stage: 4, reds: 7, yellows: 10, greens: 8 }]);
    a.fetched.length = 0;
    await timer(); await tick();
    ok(!a.fetched.includes('data/runs.json'), 'the history is not read while the heartbeat is unchanged');
    eq(a.reloads, 0, 'no reload before the heartbeat moves');

    // the heartbeat names the new row: the history is read once and the page reloads
    files['data/status.json'] = Object.assign({}, beat, { daily: { last_run_utc: '2026-12-11T23:14:30Z', row_date: '2026-12-11', scored_through: '2026-12-11', as_of: 'close' } });
    a.fetched.length = 0;
    await timer(); await tick();
    ok(a.fetched.includes('data/runs.json'), 'the history is read when the heartbeat names a newer row');
    eq(a.reloads, 1, 'reload when a new row lands');
  } finally { setNow(null); }
});

test('9 the changelog lists the newest entry first', async () => {
  const fw = json('data/framework.json');
  fw.changelog = [
    { date: '2026-09-17', t: 'Entry one' }, { date: '2026-12-11', t: 'Entry two' }, { date: '2026-11-06', t: 'Entry three' },
    { date: '2026-12-11', t: 'Entry four, added later the same day' }, { t: 'Entry five, undated' },
  ];
  const a = await index({ 'data/framework.json': fw });
  clean(a);
  const f = a.els['framework-body'].innerHTML;
  const shown = [...f.slice(f.indexOf('<h3>Changelog</h3>')).matchAll(/<div>(Entry \w+)/g)].map((m) => m[1]);
  eq(shown.join(' | '), 'Entry four | Entry two | Entry three | Entry one | Entry five', 'changelog order');
  // the real changelog: dates never increase down the page
  const real = await index();
  clean(real);
  const r = real.els['framework-body'].innerHTML;
  const dates = [...r.slice(r.indexOf('<h3>Changelog</h3>')).matchAll(/<span class="d">(\d{4}-\d\d-\d\d)<\/span>/g)].map((m) => m[1]);
  eq(dates.length, json('data/framework.json').changelog.length, 'changelog entries shown');
  ok(dates.every((d, i) => i === 0 || d <= dates[i - 1]), 'changelog dates should run newest to oldest');
});

test('10 the trackers strip shows the three gauges E3 reads, each with its trend line, and not the retired one', async () => {
  const a = await index();
  clean(a);
  const t = a.els.trackers.innerHTML;
  eq((t.match(/<div class="tile">/g) || []).length, 3, 'tracker tiles');
  eq((t.match(/<svg class="tspark"/g) || []).length, 3, 'tracker trend lines');
  for (const name of ['aibubble.watch', 'aibubblemonitor.com', 'Polymarket']) has(a, 'trackers', '>' + name + '</a>');
  hasNot(a, 'trackers', 'Exponential View');
  hasNot(a, 'trackers', 'boomorbubble');
  ok(json('data/runs.json').some((r) => r.trackers && r.trackers.boomorbubble), 'the rows still hold the retired reading, so the page is what leaves it out');
  ok(!read('classic.html').includes('Exponential View'), 'the page text should not mention the retired tracker');
});

(async () => {
  for (const t of pending) {
    try { await t.fn(); await tick(); console.log('PASS ' + t.name); }
    catch (e) { failed++; console.log('FAIL ' + t.name + ': ' + String(e && e.message || e).split('\n')[0]); }
  }
  if (unhandled.length) { failed++; console.log('FAIL unhandled promise rejection: ' + String(unhandled[0] && unhandled[0].message || unhandled[0]).split('\n')[0]); }
  console.log(failed ? `${failed} case(s) failed` : 'all cases passed');
  process.exit(failed ? 1 : 0);
})();
