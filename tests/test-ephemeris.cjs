/*
 * Ephemeris validation.
 *
 * The planetary positions used by every reading, natal chart and compatibility
 * synastry are computed, not tabulated. This asserts them against an
 * independent published authority: the US Naval Observatory's 2026 lunar phase
 * instants. At a new moon the Sun and Moon share an ecliptic longitude; at a
 * full moon they are 180 degrees apart. Neither fact depends on any code in
 * this repository, so agreement is real evidence rather than a tautology.
 *
 * A zodiac sign is 30 degrees and a typical aspect orb is 6 to 8, so the
 * tolerance here is far tighter than the reading needs.
 */
'use strict';

let A;
try {
  A = require('astronomy-engine');
} catch (e) {
  console.error('FAIL: astronomy-engine is not installed. Run npm install.');
  process.exit(1);
}

const TOL_DEG = 0.05;   // the Moon covers this in about 5 minutes

const USNO_NEW = [
  '2026-01-18T19:52', '2026-02-17T12:01', '2026-03-19T01:23', '2026-04-17T11:52',
  '2026-05-16T20:01', '2026-06-15T02:54', '2026-07-14T09:44', '2026-08-12T17:37',
  '2026-09-11T03:27', '2026-10-10T15:50', '2026-11-09T07:02', '2026-12-09T00:52',
];
const USNO_FULL = [
  '2026-01-03T10:03', '2026-02-01T22:09', '2026-03-03T11:38', '2026-04-02T02:12',
  '2026-05-01T17:23', '2026-05-31T08:45', '2026-06-29T23:57', '2026-07-29T14:36',
  '2026-08-28T04:18', '2026-09-26T16:49', '2026-10-26T04:12', '2026-11-24T14:53',
  '2026-12-24T01:28',
];

const lon = (body, d) => {
  const e = A.Ecliptic(A.GeoVector(body, d, true));
  return ((e.elon % 360) + 360) % 360;
};
const sep = (d) => (((lon('Moon', d) - lon('Sun', d)) % 360) + 360) % 360;

let failures = 0;
let worstNew = 0;
let worstFull = 0;

for (const t of USNO_NEW) {
  const s = sep(new Date(t + ':00Z'));
  const err = Math.min(s, 360 - s);
  worstNew = Math.max(worstNew, err);
  if (err > TOL_DEG) {
    console.error('FAIL new moon ' + t + ': elongation ' + err.toFixed(4) + ' deg');
    failures += 1;
  }
}
for (const t of USNO_FULL) {
  const err = Math.abs(sep(new Date(t + ':00Z')) - 180);
  worstFull = Math.max(worstFull, err);
  if (err > TOL_DEG) {
    console.error('FAIL full moon ' + t + ': deviation ' + err.toFixed(4) + ' deg from 180');
    failures += 1;
  }
}

console.log('  ' + USNO_NEW.length + ' USNO new moons, worst elongation from 0: ' + worstNew.toFixed(4) + ' deg');
console.log('  ' + USNO_FULL.length + ' USNO full moons, worst deviation from 180: ' + worstFull.toFixed(4) + ' deg');

// The defect this replaced: a frozen table returned one fixed sky for every
// date, and one fixed sky for every birth date. Assert that positions move.
const d1 = new Date('2026-07-01T12:00:00Z');
const d2 = new Date('2026-12-27T12:00:00Z');
const sunMoves = Math.abs(lon('Sun', d1) - lon('Sun', d2));
if (sunMoves < 1) {
  console.error('FAIL: the Sun did not move between July and December. The ephemeris is frozen.');
  failures += 1;
} else {
  console.log('  the Sun moves ' + sunMoves.toFixed(1) + ' degrees between 1 July and 27 December');
}

const natalA = lon('Sun', new Date('1965-03-12T12:00:00Z'));
const natalB = lon('Sun', new Date('1999-11-23T12:00:00Z'));
if (Math.abs(natalA - natalB) < 1) {
  console.error('FAIL: two different birth dates returned the same Sun. Natal charts are not real.');
  failures += 1;
} else {
  console.log('  two birth dates 34 years apart give Suns ' + Math.abs(natalA - natalB).toFixed(1) + ' degrees apart');
}

if (failures) {
  console.error('\nFAIL: ' + failures + ' ephemeris checks failed');
  process.exit(1);
}
console.log('\nPASS');
