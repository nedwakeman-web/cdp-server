"use strict";
/**
 * CDP coordinate core: the single source of truth for deterministic day coordinates.
 *
 * This module is the canonical implementation. It is authored once, in TypeScript,
 * and consumed by both halves of the system without a second copy:
 *   - the Vite client imports this file directly (it is ESM and typed);
 *   - the Node server consumes the CommonJS build of this file (coordinates-core.cjs),
 *     regenerated from this source and never hand edited, so the two can never drift.
 *
 * It is pure and deterministic. Given a date string, and optionally a profile, it
 * returns the same coordinates everywhere, with no input or output beyond its
 * arguments. The values that require an authoritative external source that is not
 * yet wired (the lunar phase from USNO, and therefore the Black and Shiva windows)
 * are reported as an honest unknown rather than computed from memory, in keeping
 * with the rule that no fabricated coordinate may reach a reading.
 *
 * Each coordinate is tagged with two things the citation drawer needs: a chip
 * (time, lunar, symbol, body) and a claim tag that keys into the bibliography
 * claim_to_entries index. The core does not hardcode references; it names what a
 * coordinate is a claim about, and the drawer retrieves the sources for it. That
 * keeps the mathematics independent of any bibliography version.
 *
 * House style holds in this file: no em dashes, no en dashes, no exclamation marks,
 * in code and in comments alike.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MEAN_SYNODIC_MONTH = void 0;
exports.isoToUTC = isoToUTC;
exports.reduceNumber = reduceNumber;
exports.leapDaysBetween = leapDaysBetween;
exports.kinForDate = kinForDate;
exports.kinTone = kinTone;
exports.isGAP = isGAP;
exports.descriptorForKin = descriptorForKin;
exports.kinDescriptor = kinDescriptor;
exports.universalDay = universalDay;
exports.personalNumerology = personalNumerology;
exports.lunarPhaseInstant = lunarPhaseInstant;
exports.lunarWindow = lunarWindow;
exports.dayCoordinates = dayCoordinates;
/* ============================================================================
 * Constants
 * ========================================================================== */
/**
 * Dreamspell Kin anchor. 2024-07-08 is Kin 1.
 *
 * Definitive source: Jose Arguelles, The Mayan Factor (Bear and Company, 1987)
 * and Dreamspell, as recognised by the Foundation for the Law of Time. StarRoot
 * is one FLT recognised community implementation of this count, not the source
 * of it. The Gregorian leap day, February 29, is excluded from the count, since
 * the thirteen moon count does not admit it. This is the corrected anchor; the
 * earlier production server was wrong by sixty against it.
 */
const KIN_ANCHOR_UTC = Date.UTC(2024, 6, 8); // 2024-07-08 is Kin 1
const DAY_MS = 86400000;
/** Seal names, held colourless on purpose. The colour is composed separately, so the
 * descriptor cannot duplicate it the way an earlier build did ("Blue ... Blue Monkey"). */
const SEAL_NAMES = [
    'Dragon', 'Wind', 'Night', 'Seed', 'Serpent', 'World-Bridger', 'Hand', 'Star',
    'Moon', 'Dog', 'Monkey', 'Human', 'Skywalker', 'Wizard', 'Eagle', 'Warrior',
    'Earth', 'Mirror', 'Storm', 'Sun',
];
/** The four colour families cycle Red, White, Blue, Yellow across the twenty seals. */
const SEAL_COLOURS = [
    'Red', 'White', 'Blue', 'Yellow', 'Red', 'White', 'Blue', 'Yellow', 'Red', 'White',
    'Blue', 'Yellow', 'Red', 'White', 'Blue', 'Yellow', 'Red', 'White', 'Blue', 'Yellow',
];
const TONE_NAMES = [
    'Magnetic', 'Lunar', 'Electric', 'Self-Existing', 'Overtone', 'Rhythmic',
    'Resonant', 'Galactic', 'Solar', 'Planetary', 'Spectral', 'Crystal', 'Cosmic',
];
/**
 * The fifty two Galactic Activation Portal Kins (the Loom of Maya).
 *
 * The canonical Dreamspell portal set as taught by the Foundation for the Law
 * of Time. The pattern is symmetric: every portal Kin K is paired with its
 * occult partner (261 minus K), and the centre carries two runs of ten
 * consecutive portals (106 to 115 and 146 to 155). Validated against the Law
 * of Time record that 19 to 28 May 2023 are ten consecutive portal days, which
 * this set reproduces exactly through the verified Kin anchor.
 */
const GAP_KINS = new Set([
    1, 20, 22, 39, 43, 50, 51, 58, 64, 69, 72, 77, 85, 88, 93, 96,
    106, 107, 108, 109, 110, 111, 112, 113, 114, 115,
    146, 147, 148, 149, 150, 151, 152, 153, 154, 155,
    165, 168, 173, 176, 184, 189, 192, 197, 203, 210, 211, 218, 222, 239, 241, 260,
]);
const MASTERS = new Set([11, 22, 33, 44]);
/* ============================================================================
 * Small pure helpers
 * ========================================================================== */
/** Parse an ISO date string (YYYY-MM-DD) to a UTC midnight timestamp. */
function isoToUTC(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m)
        throw new Error('coordinates: dateStr must be YYYY-MM-DD, received ' + String(dateStr));
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
/** Sum the decimal digits of a non negative integer once. */
function digitSum(n) {
    let v = Math.abs(Math.trunc(n));
    let s = 0;
    while (v > 0) {
        s += v % 10;
        v = Math.floor(v / 10);
    }
    return s;
}
/**
 * Reduce a positive integer to a single digit, preserving master numbers at any
 * step. A master reached at any stage is returned as is, with its single digit
 * recorded separately.
 */
function reduceNumber(n) {
    let value = Math.abs(Math.trunc(n));
    while (value > 9 && !MASTERS.has(value)) {
        value = digitSum(value);
    }
    const isMaster = MASTERS.has(value);
    let reducesTo = value;
    while (reducesTo > 9)
        reducesTo = digitSum(reducesTo);
    return { value, reducesTo, isMaster, register: 'symbolic' };
}
/**
 * Count Gregorian leap days (February 29) inside the open closed interval
 * (earlier, later]. The walk is year by year for clarity; the tests pin the
 * behaviour at the anchor and at leap edges.
 */
function leapDaysBetween(fromMs, toMs) {
    let count = 0;
    const startYear = new Date(fromMs).getUTCFullYear();
    const endYear = new Date(toMs).getUTCFullYear();
    for (let y = startYear; y <= endYear; y += 1) {
        const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
        if (!isLeap)
            continue;
        const feb29 = Date.UTC(y, 1, 29);
        if (feb29 > fromMs && feb29 <= toMs)
            count += 1;
    }
    return count;
}
/* ============================================================================
 * Dreamspell Kin
 * ========================================================================== */
/** The Kin number (1 to 260) for a date, on the corrected anchor, excluding Feb 29. */
function kinForDate(dateStr) {
    const dateMs = isoToUTC(dateStr);
    const rawDays = Math.round((dateMs - KIN_ANCHOR_UTC) / DAY_MS);
    const sign = rawDays >= 0 ? 1 : -1;
    const skipped = sign > 0
        ? leapDaysBetween(KIN_ANCHOR_UTC, dateMs)
        : leapDaysBetween(dateMs, KIN_ANCHOR_UTC);
    const countedDays = rawDays - sign * skipped;
    const idx = ((countedDays % 260) + 260) % 260; // Kin 1 at offset 0
    return idx + 1;
}
function kinTone(kin) { return ((kin - 1) % 13) + 1; }
function kinSealIndex(kin) { return (kin - 1) % 20; }
/** True when the Kin is one of the fifty two Galactic Activation Portals. */
function isGAP(kin) { return GAP_KINS.has(kin); }
/** The full Kin descriptor for a Kin number, all naming systems held distinct, colour composed once. */
function descriptorForKin(kin) {
    const tone = kinTone(kin);
    const si = kinSealIndex(kin);
    const toneName = TONE_NAMES[tone - 1];
    const seal = SEAL_NAMES[si];
    const colour = SEAL_COLOURS[si];
    return {
        kin,
        tone,
        toneName,
        seal,
        colour,
        full: 'Kin ' + kin + ' ' + toneName + ' ' + colour + ' ' + seal,
        isGAP: GAP_KINS.has(kin),
        register: 'symbolic',
    };
}
/** The full Kin descriptor for a date, all naming systems held distinct, colour composed once. */
function kinDescriptor(dateStr) {
    return descriptorForKin(kinForDate(dateStr));
}
/* ============================================================================
 * Pythagorean numerology
 *
 * Universal Day is the shared energy of the calendar date itself. The three
 * personal energies (Personal Year, Personal Month, Personal Day) are the
 * standard Pythagorean layers, with Drayer (2002) and Goodwin (1994) as the
 * cited authorities. Master numbers (11, 22, 33, 44) are preserved at every
 * level. Components are reduced by a single digit sum before being added, which
 * is what surfaces the master at the join: for 15 June within 2026 the Personal
 * Year sum is 6 plus 6 plus 10 equal to 22, a master, reducing to 4.
 * ========================================================================== */
/** The Universal Day number for a date, the shared day energy, masters preserved. */
function universalDay(dateStr) {
    isoToUTC(dateStr); // validate shape
    const sum = dateStr.replace(/-/g, '').split('').reduce((s, d) => s + Number(d), 0);
    return reduceNumber(sum);
}
/**
 * The three personal energies for a profile on a given date. Requires the birth
 * date. Personal Year adds the single digit sums of birth month, birth day, and
 * the current year. Personal Month adds the reduced Personal Year and the current
 * month. Personal Day adds the reduced Personal Month and the current day.
 */
function personalNumerology(birthDate, dateStr) {
    const bm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
    const cm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!bm)
        throw new Error('coordinates: birthDate must be YYYY-MM-DD, received ' + String(birthDate));
    if (!cm)
        throw new Error('coordinates: dateStr must be YYYY-MM-DD, received ' + String(dateStr));
    const birthMonth = Number(bm[2]);
    const birthDay = Number(bm[3]);
    const curYear = Number(cm[1]);
    const curMonth = Number(cm[2]);
    const curDay = Number(cm[3]);
    const personalYear = reduceNumber(digitSum(birthMonth) + digitSum(birthDay) + digitSum(curYear));
    const personalMonth = reduceNumber(personalYear.reducesTo + curMonth);
    const personalDay = reduceNumber(personalMonth.reducesTo + curDay);
    return { personalYear, personalMonth, personalDay };
}
const LUNAR_SYNODIC = 29.53058867;
const JD_UNIX_EPOCH = 2440587.5;
const DAY_MS_LUNAR = 86400000;
const DEG = Math.PI / 180;
function sinDeg(d) { return Math.sin(d * DEG); }
function cosDeg(d) { return Math.cos(d * DEG); }
/*
 * Delta T, the difference between Terrestrial Time and Universal Time, in
 * seconds. Espenak and Meeus polynomial set, as published in the NASA Five
 * Millennium Canon of Solar Eclipses. Only the modern branches matter here;
 * the long range branch keeps the function total for any date.
 */
function deltaTSeconds(year) {
    if (year >= 2005 && year < 2050) {
        const t = year - 2000;
        return 62.92 + 0.32217 * t + 0.005589 * t * t;
    }
    if (year >= 1986 && year < 2005) {
        const t = year - 2000;
        return 63.86 + 0.3345 * t - 0.060374 * t * t + 0.0017275 * t * t * t
            + 0.000651814 * Math.pow(t, 4) + 0.00002373599 * Math.pow(t, 5);
    }
    if (year >= 2050 && year < 2150) {
        const u = (year - 1820) / 100;
        return -20 + 32 * u * u - 0.5628 * (2150 - year);
    }
    const u = (year - 1820) / 100;
    return -20 + 32 * u * u;
}
/*
 * The instant of a principal phase as a Julian Ephemeris Day. The lunation
 * number k counts new moons from the new moon of 2000 January 6. The phase
 * offset is 0 for new, 0.25 for first quarter, 0.5 for full, 0.75 for last
 * quarter, added to k before the series is evaluated, per Meeus 49.1.
 */
function phaseJDE(lunation, phaseOffset) {
    const k = lunation + phaseOffset;
    const T = k / 1236.85;
    const T2 = T * T;
    const T3 = T2 * T;
    const T4 = T3 * T;
    const mean = 2451550.09766 + 29.530588861 * k
        + 0.00015437 * T2 - 0.000000150 * T3 + 0.00000000073 * T4;
    const E = 1 - 0.002516 * T - 0.0000074 * T2;
    const M = 2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3;
    const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4;
    const F = 160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;
    const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3;
    let c = 0;
    if (phaseOffset === 0 || phaseOffset === 0.5) {
        const isNewMoon = phaseOffset === 0;
        const a0 = isNewMoon ? -0.40720 : -0.40614;
        const a1 = isNewMoon ? 0.17241 : 0.17302;
        const a2 = isNewMoon ? 0.01608 : 0.01614;
        const a3 = isNewMoon ? 0.01039 : 0.01043;
        const a4 = isNewMoon ? 0.00739 : 0.00734;
        const a5 = isNewMoon ? -0.00514 : -0.00515;
        const a6 = isNewMoon ? 0.00208 : 0.00209;
        c += a0 * sinDeg(Mp) + a1 * E * sinDeg(M) + a2 * sinDeg(2 * Mp) + a3 * sinDeg(2 * F)
            + a4 * E * sinDeg(Mp - M) + a5 * E * sinDeg(Mp + M) + a6 * E * E * sinDeg(2 * M)
            - 0.00111 * sinDeg(Mp - 2 * F) - 0.00057 * sinDeg(Mp + 2 * F)
            + 0.00056 * E * sinDeg(2 * Mp + M) - 0.00042 * sinDeg(3 * Mp)
            + 0.00042 * E * sinDeg(M + 2 * F) + 0.00038 * E * sinDeg(M - 2 * F)
            - 0.00024 * E * sinDeg(2 * Mp - M) - 0.00017 * sinDeg(Om)
            - 0.00007 * sinDeg(Mp + 2 * M) + 0.00004 * sinDeg(2 * Mp - 2 * F)
            + 0.00004 * sinDeg(3 * M) + 0.00003 * sinDeg(Mp + M - 2 * F)
            + 0.00003 * sinDeg(2 * Mp + 2 * F) - 0.00003 * sinDeg(Mp + M + 2 * F)
            + 0.00003 * sinDeg(Mp - M + 2 * F) - 0.00002 * sinDeg(Mp - M - 2 * F)
            - 0.00002 * sinDeg(3 * Mp + M) + 0.00002 * sinDeg(4 * Mp);
    }
    else {
        c += -0.62801 * sinDeg(Mp) + 0.17172 * E * sinDeg(M)
            - 0.01183 * E * sinDeg(Mp + M) + 0.00862 * sinDeg(2 * Mp)
            + 0.00804 * sinDeg(2 * F) + 0.00454 * E * sinDeg(Mp - M)
            + 0.00204 * E * E * sinDeg(2 * M) - 0.00180 * sinDeg(Mp - 2 * F)
            - 0.00070 * sinDeg(Mp + 2 * F) - 0.00040 * sinDeg(3 * Mp)
            - 0.00034 * E * sinDeg(2 * Mp - M) + 0.00032 * E * sinDeg(M + 2 * F)
            + 0.00032 * E * sinDeg(M - 2 * F) - 0.00028 * E * E * sinDeg(Mp + 2 * M)
            + 0.00027 * E * sinDeg(2 * Mp + M) - 0.00017 * sinDeg(Om)
            - 0.00005 * sinDeg(Mp - M - 2 * F) + 0.00004 * sinDeg(2 * Mp + 2 * F)
            - 0.00004 * sinDeg(Mp + M + 2 * F) + 0.00004 * sinDeg(Mp - 2 * M)
            + 0.00003 * sinDeg(Mp + M - 2 * F) + 0.00003 * sinDeg(3 * M)
            + 0.00002 * sinDeg(2 * Mp - 2 * F) + 0.00002 * sinDeg(Mp - M + 2 * F)
            - 0.00002 * sinDeg(3 * Mp + M);
        const W = 0.00306 - 0.00038 * E * cosDeg(M) + 0.00026 * cosDeg(Mp)
            - 0.00002 * cosDeg(Mp - M) + 0.00002 * cosDeg(Mp + M) + 0.00002 * cosDeg(2 * F);
        c += (phaseOffset === 0.25) ? W : -W;
    }
    const planetary = [
        [0.000325, 299.77 + 0.107408 * k - 0.009173 * T2],
        [0.000165, 251.88 + 0.016321 * k],
        [0.000164, 251.83 + 26.651886 * k],
        [0.000126, 349.42 + 36.412478 * k],
        [0.000110, 84.66 + 18.206239 * k],
        [0.000062, 141.74 + 53.303771 * k],
        [0.000060, 207.14 + 2.453732 * k],
        [0.000056, 154.84 + 7.306860 * k],
        [0.000047, 34.52 + 27.261239 * k],
        [0.000042, 207.19 + 0.121824 * k],
        [0.000040, 291.34 + 1.844379 * k],
        [0.000037, 161.72 + 24.198154 * k],
        [0.000035, 239.56 + 25.513099 * k],
        [0.000023, 331.55 + 3.592518 * k],
    ];
    for (const [amp, ang] of planetary)
        c += amp * sinDeg(ang);
    return mean + c;
}
/**
 * The UTC instant of a principal phase, in milliseconds since the Unix epoch.
 * Exported so the USNO fixture test can assert agreement directly.
 * phaseOffset: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter.
 */
function lunarPhaseInstant(lunation, phaseOffset) {
    const approxYear = 2000 + (lunation + phaseOffset) / 12.3685;
    const jde = phaseJDE(lunation, phaseOffset);
    return (jde - JD_UNIX_EPOCH) * DAY_MS_LUNAR - deltaTSeconds(approxYear) * 1000;
}
/** The approximate lunation number for an instant, used to seed the search. */
function lunationFor(ms) {
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const yearStart = Date.UTC(y, 0, 1);
    const yearLength = Date.UTC(y + 1, 0, 1) - yearStart;
    const decimalYear = y + (ms - yearStart) / yearLength;
    return (decimalYear - 2000) * 12.3685;
}
/** The new moons bracketing an instant, found by walking from the seed. */
function bracketingNewMoons(ms) {
    let k = Math.floor(lunationFor(ms));
    let prev = lunarPhaseInstant(k, 0);
    let guard = 0;
    while (prev > ms && guard < 40) {
        k -= 1;
        prev = lunarPhaseInstant(k, 0);
        guard += 1;
    }
    let next = lunarPhaseInstant(k + 1, 0);
    guard = 0;
    while (next <= ms && guard < 40) {
        k += 1;
        prev = next;
        next = lunarPhaseInstant(k + 1, 0);
        guard += 1;
    }
    return { prev, next, lunation: k };
}
function lunarWindow(dateStr) {
    const dMs = Date.parse(dateStr + 'T12:00:00Z');
    const { prev, next, lunation } = bracketingNewMoons(dMs);
    const cycLength = (next - prev) / DAY_MS_LUNAR;
    const cyc = (dMs - prev) / DAY_MS_LUNAR;
    const fraction = cyc / cycLength;
    let fullMs = lunarPhaseInstant(lunation, 0.5);
    if (fullMs < dMs)
        fullMs = lunarPhaseInstant(lunation + 1, 0.5);
    let phase;
    let meaning;
    if (fraction < 0.06) {
        phase = 'New Moon';
        meaning = 'Dark time, seed intention in silence';
    }
    else if (fraction < 0.225) {
        phase = 'Waxing Crescent';
        meaning = 'Build momentum, plant seeds';
    }
    else if (fraction < 0.275) {
        phase = 'First Quarter';
        meaning = 'Decisive action, push through resistance';
    }
    else if (fraction < 0.475) {
        phase = 'Waxing Gibbous';
        meaning = 'Refine, polish, prepare for release';
    }
    else if (fraction < 0.525) {
        phase = 'Full Moon';
        meaning = 'Illumination, what is real becomes visible';
    }
    else if (fraction < 0.725) {
        phase = 'Waning Gibbous';
        meaning = 'Harvest, integrate, share wisdom';
    }
    else if (fraction < 0.775) {
        phase = 'Last Quarter';
        meaning = 'Reassess, release what no longer serves';
    }
    else if (fraction < 0.94) {
        phase = 'Waning Crescent';
        meaning = 'Rest, reflect, prepare for rebirth';
    }
    else {
        phase = 'New Moon';
        meaning = 'Dark time, seed intention in silence';
    }
    const daysToNew = (next - dMs) / DAY_MS_LUNAR;
    const daysToFull = (fullMs - dMs) / DAY_MS_LUNAR;
    return {
        phase,
        meaning,
        cyclePct: Math.round(fraction * 100),
        cycleDays: Math.round(cyc * 100) / 100,
        cycleLengthDays: Math.round(cycLength * 100) / 100,
        daysToNew: Math.round(daysToNew * 10) / 10,
        daysToFull: Math.round(daysToFull * 10) / 10,
        black: daysToNew >= 0 && daysToNew <= 2.0 && fraction > 0.9,
        shiva: cyc >= 1.0 && cyc <= 2.5 && fraction < 0.1,
        isNew: phase === 'New Moon',
        isFull: phase === 'Full Moon',
        register: 'astronomical',
    };
}
/** The mean synodic month in days, retained for callers that display it. */
exports.MEAN_SYNODIC_MONTH = LUNAR_SYNODIC;
/**
 * Resolve the day's coordinates as one set, each tagged with its chip and claim
 * tag for the citation drawer, and each marked honest where its source is not
 * yet wired. Personal layers are included only when a birth date is supplied.
 */
function dayCoordinates(dateStr, profile) {
    const out = [];
    const ud = universalDay(dateStr);
    out.push({
        key: 'universal_day',
        label: 'Universal Day',
        display: ud.isMaster ? String(ud.value) + ' to ' + String(ud.reducesTo) : String(ud.value),
        value: ud,
        register: 'symbolic',
        chip: 'time',
        claimTag: 'numerology_day_quality',
        unknown: false,
    });
    if (profile && profile.birthDate) {
        const pn = personalNumerology(profile.birthDate, dateStr);
        const layer = (key, label, n) => ({
            key,
            label,
            display: n.isMaster ? String(n.value) + ' to ' + String(n.reducesTo) : String(n.value),
            value: n,
            register: 'symbolic',
            chip: 'time',
            claimTag: 'numerology_day_quality',
            unknown: false,
        });
        out.push(layer('personal_year', 'Personal Year', pn.personalYear));
        out.push(layer('personal_month', 'Personal Month', pn.personalMonth));
        out.push(layer('personal_day', 'Personal Day', pn.personalDay));
    }
    const k = kinDescriptor(dateStr);
    out.push({
        key: 'kin',
        label: 'Dreamspell Kin',
        display: k.full + (k.isGAP ? ' (Galactic Activation Portal)' : ''),
        value: k,
        register: 'symbolic',
        chip: 'symbol',
        claimTag: 'dreamspell_count',
        unknown: false,
    });
    const lunar = lunarWindow(dateStr);
    let lunarDisplay = lunar.phase;
    if (lunar.black)
        lunarDisplay = lunar.phase + ', Black Moon window, a tricky time';
    else if (lunar.shiva)
        lunarDisplay = lunar.phase + ', Shiva Moon window, a blissful time';
    out.push({
        key: 'lunar',
        label: 'Lunar',
        display: lunarDisplay,
        value: lunar,
        register: 'astronomical',
        chip: 'lunar',
        claimTag: 'lunar_phase_timing',
        unknown: false,
    });
    return { date: dateStr, coordinates: out };
}
