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

console.log(failed ? `${failed} case(s) failed` : 'all cases passed');
process.exit(failed ? 1 : 0);
