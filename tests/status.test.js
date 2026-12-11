// Schedule logic in assets/status.js. Run: node tests/status.test.js  (no dependencies; exits 1 if any case fails)
'use strict';
const path = require('path');
const S = require(path.join(__dirname, '..', 'assets', 'status.js'));

let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log('PASS ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.message || e)); }
};
const eq = (got, want, what) => { if (got !== want) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };
const at = (iso) => new Date(iso);

const THANKSGIVING = ['2026-11-26'];
const wed = { date: '2026-11-25', close_date: '2026-11-25', as_of: 'close' };

// (a) Thanksgiving. Thu Nov 26 2026 is a market holiday, so early Friday UTC the Wednesday close is still the latest one due.
test('a1 holiday: Wednesday row is ok on Thanksgiving night, next slot is Fri Nov 27 23:00 UTC', () => {
  const d = S.daily(wed, at('2026-11-27T01:00:00Z'), THANKSGIVING);
  eq(d.state, 'ok', 'state');
  eq(d.expected, '2026-11-25', 'expected close');
  eq(d.next.toISOString(), '2026-11-27T23:00:00.000Z', 'next slot');
});
test('a2 holiday: without the holiday list the same call is not ok', () => {
  const d = S.daily(wed, at('2026-11-27T01:00:00Z'));
  eq(d.state !== 'ok', true, 'state is not ok (' + d.state + ')');
  eq(d.expected, '2026-11-26', 'expected close');
});
test('a3 holiday: headerHTML and stripHTML take the list too', () => {
  const now = at('2026-11-27T01:00:00Z');
  eq(/Next scoring/.test(S.headerHTML(wed, 52, now, THANKSGIVING)), true, 'header with holidays says next scoring');
  eq(/class="late"/.test(S.headerHTML(wed, 52, now)), true, 'header without holidays says late');
  eq(S.stripHTML(wed, null, [], at('2026-11-26T15:00:00Z'), THANKSGIVING), null, 'strip on the holiday');
  eq(S.stripHTML(wed, null, [], at('2026-11-26T15:00:00Z')).cls, 'missing', 'strip without the list');
});

// (b) Freshness is judged by close_date, not by the row's own date.
test('b1 close_date: a row dated Fri that only covers Thu is not ok after the Friday slot', () => {
  const d = S.daily({ date: '2026-11-20', close_date: '2026-11-19', as_of: 'close' }, at('2026-11-21T00:30:00Z'));
  eq(d.state !== 'ok', true, 'state is not ok (' + d.state + ')');
  eq(d.through, '2026-11-19', 'through');
});
test('b2 close_date: a row covering the Friday close is ok', () => {
  const d = S.daily({ date: '2026-11-20', close_date: '2026-11-20', as_of: 'close' }, at('2026-11-21T00:30:00Z'));
  eq(d.state, 'ok', 'state');
  eq(d.next.toISOString(), '2026-11-23T23:00:00.000Z', 'next slot is Monday');
});
test('b3 close_date: a pre-close open row is ok before the slot, running just after it, late past 75 minutes', () => {
  const open = { date: '2026-11-20', close_date: '2026-11-19', as_of: 'open' };
  eq(S.daily(open, at('2026-11-20T15:00:00Z')).state, 'ok', 'before the slot');
  eq(S.daily(open, at('2026-11-20T15:00:00Z')).pre, true, 'pre flag');
  eq(S.daily(open, at('2026-11-20T23:30:00Z')).state, 'running', '30 minutes after the slot');
  eq(S.daily(open, at('2026-11-21T00:30:00Z')).state, 'late', '90 minutes after the slot');
});
test('b4 close_date: rows without close_date fall back to date', () => {
  eq(S.daily({ date: '2026-11-20', as_of: 'close' }, at('2026-11-21T00:30:00Z')).state, 'ok', 'state');
  eq(S.daily({ date: '2026-11-19', as_of: 'close' }, at('2026-11-21T00:30:00Z')).state, 'late', 'state for an older row');
});

// (c) A weekend "now" resolves to Friday's slot.
test('c1 weekend: Saturday and Sunday resolve to Friday', () => {
  const fri = { date: '2026-11-20', close_date: '2026-11-20', as_of: 'close' };
  for (const now of ['2026-11-21T15:00:00Z', '2026-11-22T23:30:00Z']) {
    const d = S.daily(fri, at(now));
    eq(d.expected, '2026-11-20', 'expected close at ' + now);
    eq(d.state, 'ok', 'state at ' + now);
    eq(d.next.toISOString(), '2026-11-23T23:00:00.000Z', 'next slot at ' + now);
  }
});
test('c2 weekend: with Friday a holiday the weekend resolves to Thursday, and the next slot skips a Monday holiday', () => {
  const d = S.daily({ date: '2026-11-19', close_date: '2026-11-19', as_of: 'close' }, at('2026-11-21T15:00:00Z'), ['2026-11-20', '2026-11-23']);
  eq(d.expected, '2026-11-19', 'expected close');
  eq(d.state, 'ok', 'state');
  eq(d.next.toISOString(), '2026-11-24T23:00:00.000Z', 'next slot');
});

// (d) The overnight watch.
test('d1 overnight: null on a holiday (and on a weekend), whatever the hour', () => {
  eq(S.overnight(wed, null, [], at('2026-11-26T14:00:00Z'), THANKSGIVING), null, 'holiday');
  eq(S.overnight(wed, null, [], at('2026-11-28T14:00:00Z'), THANKSGIVING), null, 'Saturday');
  eq(S.overnight(wed, null, [], at('2026-11-26T14:00:00Z')).state, 'missing', 'same moment without the list');
});
test('d2 overnight: missing after 13:45 UTC on a trading day with no heartbeat', () => {
  eq(S.overnight(wed, null, [], at('2026-11-27T13:30:00Z'), THANKSGIVING), null, '13:30, inside the grace period');
  eq(S.overnight(wed, null, [], at('2026-11-27T13:46:00Z'), THANKSGIVING).state, 'missing', '13:46');
  eq(S.overnight(wed, { overnight: { date: '2026-11-25', result: 'quiet' } }, [], at('2026-11-27T14:00:00Z'), THANKSGIVING).state, 'missing', 'stale heartbeat');
});
test('d3 overnight: a heartbeat or an overnight event for today replaces the missing report', () => {
  const now = at('2026-11-27T14:00:00Z');
  eq(S.overnight(wed, { overnight: { date: '2026-11-27', result: 'quiet', last_run_utc: '2026-11-27T13:05:00Z' } }, [], now, THANKSGIVING).state, 'quiet', 'quiet heartbeat');
  eq(S.overnight(wed, { overnight: { date: '2026-11-27', result: 'alert', note: 'x' } }, [], now, THANKSGIVING).state, 'alert', 'alert heartbeat');
  eq(S.overnight(wed, null, [{ type: 'overnight', date: '2026-11-27', t: 'something moved' }], now, THANKSGIVING).state, 'alert', 'event only');
});
test('d4 overnight: "the day is scored" compares close_date with today', () => {
  const now = at('2026-11-20T23:30:00Z');
  eq(S.overnight({ date: '2026-11-20', close_date: '2026-11-20', as_of: 'close' }, null, [], now), null, 'row covering today');
  eq(S.overnight({ date: '2026-11-20', close_date: '2026-11-19', as_of: 'close' }, null, [], now).state, 'missing', 'row dated today that covers yesterday');
});

// (e) The overnight watch runs at 8:00 in New York: 13:00 UTC in winter, 12:00 UTC in summer.
const none = { date: '2026-01-02', close_date: '2026-01-02', as_of: 'close' };
test('e1 overnight: in summer the report is missing from 12:46 UTC, in winter from 13:46 UTC', () => {
  eq(S.overnight(none, null, [], at('2027-07-15T12:30:00Z')), null, 'summer 12:30, inside the grace period');
  eq(S.overnight(none, null, [], at('2027-07-15T12:46:00Z')).state, 'missing', 'summer 12:46');
  eq(S.overnight(none, null, [], at('2026-12-11T12:46:00Z')), null, 'winter 12:46');
  eq(S.overnight(none, null, [], at('2026-12-11T13:46:00Z')).state, 'missing', 'winter 13:46');
});
test('e2 overnight: the clock changes on the right days', () => {
  eq(S.overnight(none, null, [], at('2027-03-12T12:46:00Z')), null, 'Fri Mar 12 2027, still winter time');
  eq(S.overnight(none, null, [], at('2027-03-15T12:46:00Z')).state, 'missing', 'Mon Mar 15 2027, summer time');
  eq(S.overnight(none, null, [], at('2027-11-05T12:46:00Z')).state, 'missing', 'Fri Nov 5 2027, still summer time');
  eq(S.overnight(none, null, [], at('2027-11-08T12:46:00Z')), null, 'Mon Nov 8 2027, winter time');
});
test('e3 overnight: a report for today shows as soon as it exists, before the slot', () => {
  const hb = { overnight: { date: '2027-07-15', result: 'alert', note: 'x', last_run_utc: '2027-07-15T12:04:00Z' } };
  eq(S.overnight(none, hb, [], at('2027-07-15T12:05:00Z')).state, 'alert', 'summer, a minute after the run');
  eq(S.overnight(none, { overnight: { date: '2026-12-11', result: 'quiet' } }, [], at('2026-12-11T12:30:00Z')).state, 'quiet', 'winter, before 13:00 UTC');
  eq(S.overnight(none, null, [{ type: 'overnight', date: '2026-12-11', t: 'moved' }], at('2026-12-11T12:30:00Z')).state, 'alert', 'event only, before the slot');
});

// (f) What the two-minute refresh downloads.
const row = { date: '2026-12-10', close_date: '2026-12-10', as_of: 'close' };
const beatOf = (d, o) => ({ daily: d, overnight: o });
const D10 = { last_run_utc: '2026-12-10T23:14:30Z', row_date: '2026-12-10', scored_through: '2026-12-10', as_of: 'close' };
const O10 = { last_run_utc: '2026-12-10T13:08:49Z', date: '2026-12-10', result: 'alert' };
const many = (n, mem, st, latest, due) => Array.from({ length: n }, () => { const p = S.plan(mem, st, latest, due); return (p.rows ? 'R' : '-') + (p.events ? 'E' : '-'); }).join(' ');
test('f1 plan: an unchanged heartbeat downloads nothing more, whether or not a scoring is due', () => {
  const st = beatOf(D10, O10);
  eq(many(12, { ovn: S.ovnKey(st) }, st, row, true), Array(12).fill('--').join(' '), 'due');
  eq(many(12, { ovn: S.ovnKey(st) }, st, row, false), Array(12).fill('--').join(' '), 'not due');
});
test('f2 plan: a new overnight report reads the events for five ticks', () => {
  const st = beatOf(D10, O10), mem = { ovn: S.ovnKey(st) };
  eq(many(2, mem, st, row, false), '-- --', 'before');
  const st2 = beatOf(D10, { last_run_utc: '2026-12-11T13:05:00Z', date: '2026-12-11', result: 'quiet' });
  eq(many(7, mem, st2, row, false), '-E -E -E -E -E -- --', 'after');
});
test('f3 plan: a heartbeat that names a newer row reads the history, fifteen times and then every fifth tick', () => {
  const st = beatOf(Object.assign({}, D10, { row_date: '2026-12-11', scored_through: '2026-12-11' }), O10), mem = { ovn: S.ovnKey(st) };
  const got = many(25, mem, st, row, true).split(' ').map((x) => x[0]).join('');
  eq(got, 'RRRRRRRRRRRRRRR----R----R', 'pattern');
  eq(S.plan({ ovn: S.ovnKey(st) }, beatOf(Object.assign({}, D10, { as_of: 'open' }), O10), row, false).rows, true, 'same date, as_of changed');
  eq(S.plan({ ovn: S.ovnKey(st) }, beatOf(Object.assign({}, D10, { scored_through: '2026-12-09' }), O10), row, false).rows, true, 'same date, another close');
});
test('f4 plan: an older or partial heartbeat is not taken for a newer row', () => {
  eq(S.plan({}, beatOf({ row_date: '2026-12-09' }, O10), row, true).rows, false, 'older row_date');
  eq(S.plan({}, beatOf({ row_date: '2026-12-10' }, O10), row, true).rows, false, 'no as_of or scored_through');
});
test('f5 plan: with no daily heartbeat the history is read every fifth tick, and only while a scoring is due', () => {
  eq(many(11, {}, { overnight: O10 }, row, true).split(' ').map((x) => x[0]).join(''), '----R----R-', 'due');
  eq(many(11, {}, null, row, true).split(' ').map((x) => x[0]).join(''), '----R----R-', 'no status file at all');
  eq(many(11, {}, { overnight: O10 }, row, false).split(' ').map((x) => x[0]).join(''), '-----------', 'not due');
});

const sig = (c, more) => Object.assign({ c, v: 'x' }, more || {});
test('g1 stress: no flag, no line', () => {
  eq(S.stressHTML({ credit_stress: false, signals: { C1: sig('R') } }), '', 'flag false');
  eq(S.stressHTML(null), '', 'no row');
  eq(S.stressHTML({ credit_stress: 'true' }), '', 'a flag that is not a real true');
});
test('g2 stress: one line for each flag that is set, in the order credit, revenue, capex', () => {
  const html = S.stressHTML({ capex_stress: true, credit_stress: true, revenue_stress: true, signals: { C1: sig('R'), D1: sig('R'), B2: sig('R') } });
  eq((html.match(/<p /g) || []).length, 3, 'three lines');
  eq(html.indexOf('Credit stress') < html.indexOf('Revenue stress') && html.indexOf('Revenue stress') < html.indexOf('Capex stress'), true, 'order');
  eq(/Stage 3 needs two/.test(html) && /Stage 4 needs a hyperscaler cutting its guidance/.test(html) && /two top-tier companies inside 20 trading days/.test(html), true, 'each says what the stage needs');
  eq(/Pauses counted/.test(html), false, 'no list, no names');
  eq(/Unconfirmed/.test(html), false, 'fresh reds carry no age note');
});
test('g3 stress: when every red behind a flag is past its age limit the line says since when', () => {
  const old = S.stressHTML({ credit_stress: true, signals: { C1: sig('R', { stale: true, as_of: '2026-10-15' }), C5: sig('Y') } });
  eq(/Unconfirmed since Oct 15: the reading is past its age limit\./.test(old), true, 'date of the old print');
  const mixed = S.stressHTML({ credit_stress: true, signals: { C1: sig('R', { stale: true, as_of: '2026-10-15' }), C5: sig('R', { as_of: '2026-12-10' }) } });
  eq(/Unconfirmed/.test(mixed), false, 'one fresh red is enough to drop the note');
  const noDate = S.stressHTML({ credit_stress: true, signals: { C1: sig('R', { stale: true, as_of: '<img src=x>' }) } });
  eq(/Unconfirmed: the reading/.test(noDate) && !/<img/.test(noDate), true, 'a bad date is left out, not printed');
});
test('g4 stress: the capex line names the companies whose pauses count, safely', () => {
  const html = S.stressHTML({ capex_stress: true, signals: { B2: sig('R') }, pauses: [{ company: 'Nscale', date: '2026-12-10', url: 'https://example.com' }, { company: '<b>X</b>' }, { company: '  ' }, null] });
  eq(/Pauses counted now: Nscale, &lt;b&gt;X&lt;\/b&gt;\./.test(html), true, 'names, escaped, blanks dropped');
  eq(/Pauses counted/.test(S.stressHTML({ capex_stress: true, signals: { B2: sig('R') }, pauses: 'Nscale' })), false, 'a list that is not a list is ignored');
  eq(/Pauses counted/.test(S.stressHTML({ credit_stress: true, signals: { C1: sig('R') }, pauses: [{ company: 'Nscale' }] })), false, 'only on the capex line');
});

console.log(failed ? `${failed} case(s) failed` : 'all cases passed');
process.exit(failed ? 1 : 0);
