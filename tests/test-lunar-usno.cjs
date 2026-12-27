'use strict';
/*
 * Lunar correctness fixture.
 *
 * The phase computation in coordinates-core is Meeus, Astronomical Algorithms,
 * 2nd edition, chapter 49. This test holds it against the published USNO phase
 * instants for 2026 and fails if the two diverge by more than two minutes.
 *
 * The USNO table is the fixture, not the implementation. That is the point of
 * this file: the previous implementation carried a hardcoded table, which both
 * expired (every date from 2027-01-08 reported a permanent New Moon) and
 * disagreed with USNO on every first quarter and eleven of twelve last
 * quarters, by as much as 1.9 days. A computed phase with a fixture test
 * cannot do either.
 *
 * Source: US Naval Observatory, Astronomical Applications Department,
 * phases of the moon for 2026, times in UTC.
 *
 * Run: node tests/test-lunar-usno.cjs
 */

const assert = require('assert');
const path = require('path');
const core = require(path.join(__dirname, '..', 'lib', 'coordinates-core.cjs'));

const NEW_MOON = 0;
const FIRST_QUARTER = 0.25;
const FULL_MOON = 0.5;
const LAST_QUARTER = 0.75;

const USNO_2026 = {
  'new moon': [
    '2026-01-18T19:52Z', '2026-02-17T12:01Z', '2026-03-19T01:23Z', '2026-04-17T11:52Z',
    '2026-05-16T20:01Z', '2026-06-15T02:54Z', '2026-07-14T09:43Z', '2026-08-12T17:37Z',
    '2026-09-11T03:27Z', '2026-10-10T15:50Z', '2026-11-09T07:02Z', '2026-12-09T00:52Z',
  ],
  'first quarter': [
    '2026-01-26T04:47Z', '2026-02-24T12:27Z', '2026-03-25T19:18Z', '2026-04-24T02:32Z',
    '2026-05-23T11:11Z', '2026-06-21T21:55Z', '2026-07-21T11:05Z', '2026-08-20T02:46Z',
    '2026-09-18T20:44Z', '2026-10-18T16:12Z', '2026-11-17T11:48Z', '2026-12-17T05:42Z',
  ],
  'full moon': [
    '2026-01-03T10:03Z', '2026-02-01T22:09Z', '2026-03-03T11:38Z', '2026-04-02T02:12Z',
    '2026-05-01T17:23Z', '2026-05-31T08:45Z', '2026-06-29T23:56Z', '2026-07-29T14:36Z',
    '2026-08-28T04:18Z', '2026-09-26T16:49Z', '2026-10-26T04:12Z', '2026-11-24T14:53Z',
    '2026-12-24T01:28Z',
  ],
  'last quarter': [
    '2026-01-10T15:48Z', '2026-02-09T12:43Z', '2026-03-11T09:38Z', '2026-04-10T04:51Z',
    '2026-05-09T21:10Z', '2026-06-08T10:00Z', '2026-07-07T19:29Z', '2026-08-06T02:21Z',
    '2026-09-04T07:51Z', '2026-10-03T13:25Z', '2026-11-01T20:28Z', '2026-12-01T06:08Z',
    '2026-12-30T18:59Z',
  ],
};

const PHASE_OFFSET = {
  'new moon': NEW_MOON,
  'first quarter': FIRST_QUARTER,
  'full moon': FULL_MOON,
  'last quarter': LAST_QUARTER,
};

const TOLERANCE_MINUTES = 2;
const DAY_MS = 86400000;

function nearestComputed(targetMs, offset) {
  const approxLunation = Math.round((new Date(targetMs).getUTCFullYear() + 0.5 - 2000) * 12.3685);
  let best = null;
  for (let k = approxLunation - 20; k <= approxLunation + 20; k += 1) {
    const ms = core.lunarPhaseInstant(k, offset);
    if (best === null || Math.abs(ms - targetMs) < Math.abs(best - targetMs)) best = ms;
  }
  return best;
}

function eachDay(year, fn) {
  let d = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  while (d < end) {
    fn(new Date(d).toISOString().slice(0, 10));
    d += DAY_MS;
  }
}

let checks = 0;
let worstMinutes = 0;
let worstLabel = '';

console.log('Lunar phase computation against USNO 2026');
console.log('');

for (const [label, instants] of Object.entries(USNO_2026)) {
  for (const iso of instants) {
    const target = Date.parse(iso);
    const computed = nearestComputed(target, PHASE_OFFSET[label]);
    const diffMinutes = (computed - target) / 60000;
    checks += 1;
    if (Math.abs(diffMinutes) > Math.abs(worstMinutes)) {
      worstMinutes = diffMinutes;
      worstLabel = label + ' ' + iso;
    }
    assert.ok(
      Math.abs(diffMinutes) <= TOLERANCE_MINUTES,
      label + ' ' + iso + ' computed ' + new Date(computed).toISOString()
      + ', off by ' + diffMinutes.toFixed(1) + ' minutes'
    );
  }
}
console.log('  ' + checks + ' USNO instants, all within ' + TOLERANCE_MINUTES + ' minutes');
console.log('  worst divergence: ' + worstMinutes.toFixed(1) + ' minutes (' + worstLabel + ')');
console.log('');

/* The expiry regression. The previous table based implementation returned a
 * permanent New Moon from 2027-01-08 onward, with cyclePct climbing past 100
 * and daysToNew going negative. Every year below must show all eight phases
 * and stay inside the cycle. */
const ALL_PHASES = [
  'New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous',
  'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent',
];

for (const year of [2026, 2027, 2028, 2030, 2035]) {
  const seen = new Set();
  let black = 0;
  let shiva = 0;
  eachDay(year, (dateStr) => {
    const w = core.lunarWindow(dateStr);
    seen.add(w.phase);
    if (w.black) black += 1;
    if (w.shiva) shiva += 1;
    assert.ok(w.cyclePct >= 0 && w.cyclePct <= 100, year + ' ' + dateStr + ' cyclePct out of range: ' + w.cyclePct);
    assert.ok(w.daysToNew >= 0, year + ' ' + dateStr + ' negative daysToNew: ' + w.daysToNew);
    assert.ok(w.daysToFull >= 0, year + ' ' + dateStr + ' negative daysToFull: ' + w.daysToFull);
  });
  for (const p of ALL_PHASES) {
    assert.ok(seen.has(p), year + ' never reports phase: ' + p);
  }
  assert.ok(black >= 20 && black <= 30, year + ' Black Moon days out of expected range: ' + black);
  assert.ok(shiva >= 10 && shiva <= 30, year + ' Shiva Moon days out of expected range: ' + shiva);
  console.log('  ' + year + ': all 8 phases present, ' + black + ' Black Moon days, ' + shiva + ' Shiva Moon days');
}

console.log('');
console.log('PASS');
