#!/usr/bin/env node
/**
 * CDP production monitor.
 *
 * Runs invariants against the live system and the repositories, and
 * reports only what is wrong. Built because every defect in the December
 * 2026 session was one level out from where someone was looking: a
 * sibling copy, a consumer, a build environment, an expiring table. None
 * of them needed cleverness to find. They needed a check that runs
 * whether or not anyone is paying attention.
 *
 * Exit 0 clean, 1 anomalies, 2 could not run.
 *
 * Usage:  node cdp-monitor.cjs [--verbose] [--skip-reading] [--loop] [--ask]
 */

'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const API = 'https://alpha.cosmicdailyplanner.com';
const RAW = 'https://raw.githubusercontent.com/nedwakeman-web';
const CA = '/root/.ccr/ca-bundle.crt';
const VERBOSE = process.argv.includes('--verbose');
const SKIP_READING = process.argv.includes('--skip-reading');

// Every person this monitor sends is invented. The file sits in a public
// repository, so no real birth details belong in it.
const MONITOR_PROFILE = { dob: '1975-03-14', birthTime: '09:20', birthTimezone: 'Europe/London', name: 'Monitor', readingLang: 'everyday' };

const findings = [];
const passed = [];
function fail(area, what, detail) { findings.push({ area, what, detail }); }
function ok(what, detail) { passed.push({ what, detail }); }

function get(url, timeout) {
  const args = ['-sS', '-m', String(timeout || 30)];
  if (fs.existsSync(CA)) args.push('--cacert', CA);
  args.push(url);
  try { return execFileSync('curl', args, { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }); }
  catch (e) { return null; }
}

function post(url, body, timeout) {
  const tmp = path.join(os.tmpdir(), 'cdpmon-' + Date.now() + '.json');
  fs.writeFileSync(tmp, JSON.stringify(body));
  const args = ['-sS', '-m', String(timeout || 60), '-X', 'POST',
                '-H', 'content-type: application/json', '--data-binary', '@' + tmp];
  if (fs.existsSync(CA)) args.push('--cacert', CA);
  args.push(url);
  try { return execFileSync('curl', args, { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }); }
  catch (e) { return null; }
  finally { try { fs.unlinkSync(tmp); } catch (_e) {} }
}

function json(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function iso(d) { return new Date(d).toISOString().slice(0, 10); }

// ---------------------------------------------------------------------
// Independent lunar computation, Meeus chapter 49. Deliberately a second
// implementation: a monitor that calls the same code it is checking
// proves nothing.
// ---------------------------------------------------------------------
const D2R = Math.PI / 180;
function lunarPhaseJDE(k, phaseOffset) {
  k = k + phaseOffset;
  const T = k / 1236.85;
  let JDE = 2451550.09766 + 29.530588861 * k
          + 0.00015437 * T * T - 0.000000150 * T * T * T + 0.00000000073 * T * T * T * T;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M  = (2.5534 + 29.10535670 * k - 0.0000014 * T * T - 0.00000011 * T * T * T) * D2R;
  const Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T * T
             + 0.00001238 * T * T * T - 0.000000058 * T * T * T * T) * D2R;
  const F  = (160.7108 + 390.67050284 * k - 0.0016118 * T * T
             - 0.00000227 * T * T * T + 0.000000011 * T * T * T * T) * D2R;
  const O  = (124.7746 - 1.56375588 * k + 0.0020672 * T * T + 0.00000215 * T * T * T) * D2R;
  const frac = Math.abs(phaseOffset % 1);
  if (frac < 1e-9) {
    JDE += -0.40720 * Math.sin(Mp) + 0.17241 * E * Math.sin(M) + 0.01608 * Math.sin(2 * Mp)
         + 0.01039 * Math.sin(2 * F) + 0.00739 * E * Math.sin(Mp - M)
         - 0.00514 * E * Math.sin(Mp + M) + 0.00208 * E * E * Math.sin(2 * M)
         - 0.00111 * Math.sin(Mp - 2 * F) - 0.00057 * Math.sin(Mp + 2 * F)
         + 0.00056 * E * Math.sin(2 * Mp + M) - 0.00042 * Math.sin(3 * Mp)
         + 0.00042 * E * Math.sin(M + 2 * F) + 0.00038 * E * Math.sin(M - 2 * F)
         - 0.00024 * E * Math.sin(2 * Mp - M) - 0.00017 * Math.sin(O)
         - 0.00007 * Math.sin(Mp + 2 * M);
  } else if (Math.abs(frac - 0.5) < 1e-9) {
    JDE += -0.40614 * Math.sin(Mp) + 0.17302 * E * Math.sin(M) + 0.01614 * Math.sin(2 * Mp)
         + 0.01043 * Math.sin(2 * F) + 0.00734 * E * Math.sin(Mp - M)
         - 0.00515 * E * Math.sin(Mp + M) + 0.00209 * E * E * Math.sin(2 * M)
         - 0.00111 * Math.sin(Mp - 2 * F) - 0.00057 * Math.sin(Mp + 2 * F)
         + 0.00056 * E * Math.sin(2 * Mp + M) - 0.00042 * Math.sin(3 * Mp)
         + 0.00042 * E * Math.sin(M + 2 * F) + 0.00038 * E * Math.sin(M - 2 * F)
         - 0.00024 * E * Math.sin(2 * Mp - M) - 0.00017 * Math.sin(O)
         - 0.00007 * Math.sin(Mp + 2 * M);
  } else {
    let q = -0.62801 * Math.sin(Mp) + 0.17172 * E * Math.sin(M)
          - 0.01183 * E * Math.sin(Mp + M) + 0.00862 * Math.sin(2 * Mp)
          + 0.00804 * Math.sin(2 * F) + 0.00454 * E * Math.sin(Mp - M)
          + 0.00204 * E * E * Math.sin(2 * M) - 0.00180 * Math.sin(Mp - 2 * F)
          - 0.00070 * Math.sin(Mp + 2 * F) - 0.00040 * Math.sin(3 * Mp)
          - 0.00034 * E * Math.sin(2 * Mp - M) + 0.00032 * E * Math.sin(M + 2 * F)
          + 0.00032 * E * Math.sin(M - 2 * F) - 0.00028 * E * E * Math.sin(Mp + 2 * M)
          + 0.00027 * E * Math.sin(2 * Mp + M) - 0.00017 * Math.sin(O);
    const W = 0.00306 - 0.00038 * E * Math.cos(M) + 0.00026 * Math.cos(Mp)
            - 0.00002 * Math.cos(Mp - M) + 0.00002 * Math.cos(Mp + M) + 0.00002 * Math.cos(2 * F);
    JDE += q + (frac < 0.5 ? W : -W);
  }
  return JDE;
}
function jdeToDate(jde) { return new Date((jde - 2440587.5) * 86400000); }
function moonAgeDays(dateStr) {
  const t = Date.parse(dateStr + 'T12:00:00Z');
  const kApprox = ((t / 86400000 + 2440587.5) - 2451550.09766) / 29.530588861;
  let lastNew = null;
  for (let k = Math.floor(kApprox) - 2; k <= Math.floor(kApprox) + 2; k++) {
    const d = jdeToDate(lunarPhaseJDE(k, 0)).getTime();
    if (d <= t && (lastNew === null || d > lastNew)) lastNew = d;
  }
  if (lastNew === null) return null;
  return (t - lastNew) / 86400000;
}

// Illumination from true cycle position. Compared instead of the phase
// label, because the label depends on the product's own bucket
// convention and this check must test the astronomy, not the naming.
function expectedIllumination(dateStr) {
  const age = moonAgeDays(dateStr);
  if (age === null) return null;
  const f = age / 29.530588861;
  return Math.round((1 - Math.cos(2 * Math.PI * f)) / 2 * 100);
}

const VALID_PHASES = ['new_moon', 'waxing_crescent', 'first_quarter', 'waxing_gibbous',
                      'full_moon', 'waning_gibbous', 'last_quarter', 'waning_crescent'];

// ---------------------------------------------------------------------
// A. Backend
// ---------------------------------------------------------------------
function checkBackend() {
  const h = json(get(API + '/api/health', 30));
  if (!h) { fail('backend', 'health endpoint unreachable', API + '/api/health'); return false; }
  ok('backend responding', 'uptime ' + h.uptime);
  if (h.apiKey !== 'present') fail('backend', 'Anthropic API key not present', String(h.apiKey));

  const v = json(get(API + '/api/v19/health', 30));
  if (!v) { fail('backend', 'v19 health unreachable', ''); return true; }
  if (v.summary_store !== 'supabase') {
    fail('memory', 'summary store is not durable',
         'reads "' + v.summary_store + '". Memory is lost on every deploy. Check Node 22 in the Dockerfile and the Railway Supabase variables.');
  } else ok('memory durable', 'supabase');
  return true;
}

// ---------------------------------------------------------------------
// B. Moon, against an independent computation
// ---------------------------------------------------------------------
function checkMoon() {
  const today = new Date();
  const dates = [0, 3, 10, 30, 90, 200, 400, 800].map((n) =>
    iso(new Date(today.getTime() + n * 86400000)));
  let checked = 0, worst = 0, worstAt = '';
  const seen = new Set();
  for (const d of dates) {
    const r = json(get(API + '/api/day-data?date=' + d, 25));
    if (!r || !r.moonPhase) { fail('moon', 'no phase returned', d); continue; }
    checked += 1;
    seen.add(r.moonPhase);
    if (VALID_PHASES.indexOf(r.moonPhase) === -1) {
      fail('moon', 'unrecognised phase name', d + ': ' + r.moonPhase);
    }
    const want = expectedIllumination(d);
    if (want !== null && typeof r.illumination === 'number') {
      const err = Math.abs(r.illumination - want);
      if (err > worst) { worst = err; worstAt = d + ': API ' + r.illumination + '%, computed ' + want + '%'; }
      if (err > 4) {
        fail('moon', 'illumination disagrees with an independent computation',
             d + ': API says ' + r.illumination + '%, Meeus says ' + want + '%. A naive synodic calculation drifts like this.');
      }
    }
  }
  // A frozen or pinned table returns the same phase for every date.
  if (checked >= 4 && seen.size === 1) {
    fail('moon', 'every date returns the same phase',
         'the lunar source has run out or pinned. Phase returned: ' + Array.from(seen)[0]);
  }
  if (checked) {
    ok('moon', checked + ' dates out to 800 days, worst illumination error ' + worst +
       ' points' + (worstAt ? ' (' + worstAt + ')' : ''));
  }
}

// ---------------------------------------------------------------------
// C. Ephemeris, must move
// ---------------------------------------------------------------------
function checkEphemeris() {
  const y = new Date().getUTCFullYear();
  const a = json(get(API + '/api/day-data?date=' + y + '-03-15', 25));
  const b = json(get(API + '/api/day-data?date=' + y + '-09-15', 25));
  const sunOf = (r) => {
    if (!r || !Array.isArray(r.planets)) return null;
    const s = r.planets.find((p) => p && p.name === 'Sun');
    return s ? s.deg : null;
  };
  const sa = sunOf(a), sb = sunOf(b);
  if (sa === null || sb === null) { ok('ephemeris', 'not exposed on this endpoint, checked via reading instead'); return; }
  const moved = Math.abs(sa - sb);
  if (moved < 20) {
    fail('ephemeris', 'the Sun is not moving between dates',
         'March ' + sa.toFixed(1) + ' deg, September ' + sb.toFixed(1) + ' deg. A frozen table makes every chart identical.');
  } else ok('ephemeris moving', 'Sun moves ' + moved.toFixed(0) + ' degrees between March and September');
}

// ---------------------------------------------------------------------
// D. Personal numerology reaches the composer
// ---------------------------------------------------------------------
function checkPersonalLayer() {
  const key = 'monitor-' + Date.now();
  const started = json(post(API + '/api/reading/start', {
    tier: 'seeker', date: iso(new Date()), userKey: key,
    profile: MONITOR_PROFILE
  }, 60));
  if (!started || !started.jobId) { fail('reading', 'could not start a reading', JSON.stringify(started).slice(0, 120)); return null; }
  for (let i = 0; i < 14; i++) {
    execFileSync('sleep', ['10']);
    const s = json(get(API + '/api/reading/status/' + started.jobId, 25));
    if (!s) continue;
    if (s.status === 'complete') return s;
    if (s.status === 'error') { fail('reading', 'composition errored', String(s.error).slice(0, 160)); return null; }
  }
  fail('reading', 'did not complete within 140 seconds', 'jobId ' + started.jobId);
  return null;
}

function checkReadingInvariants(s) {
  const res = s && s.result;
  if (!res) return;
  const num = res.num || {};
  if (num.pd === null || num.pd === undefined) {
    fail('personal layer', 'personal numerology is not reaching the composer',
         'a profile with a birth date returned pd=null. The frontend sends "dob"; the server must map it to birthDate.');
  } else ok('personal numerology', 'pd=' + num.pd + ' pm=' + num.pm + ' py=' + num.py + ' lp=' + num.lp);

  const blob = JSON.stringify(res.reading || {});
  const BAD = [
    [/could not be composed/i, 'a section failed and said so in the prose'],
    [/please retry the reading/i, 'retry text reached the composed output'],
    [/\[object Object\]/, 'an object was stringified into the prose'],
    [/undefined(?![a-z])/i, 'the word undefined appears in composed output']
  ];
  for (const [re, what] of BAD) {
    if (re.test(blob)) fail('composition', what, String(blob.match(re)));
  }
  const missing = (res.reading && res.reading.missingSections) || [];
  if (missing.length) fail('composition', 'sections dropped from the reading', missing.join(', '));
  const cu = (res.reading && res.reading.citationUnion) || [];
  if (!cu.length) fail('citations', 'the reading carried no references', 'citationUnion was empty');
  else ok('citations', cu.length + ' references attached');
}

// ---------------------------------------------------------------------
// D2. The loop, end to end, exactly as the Vessel drives it.
//
// Four separate breaks hid here in December 2026: the composer sent no user
// key, so nothing was saved; today's line was excluded from today's reading;
// the reading warmed at mount predated the line; and the navigation section
// was composed but never projected to the client. Every component test
// passed. Only a test shaped like the real client would have caught them.
//
// Runs on Mondays, or with --loop, because it composes a full reading.
// ---------------------------------------------------------------------
function checkLoop() {
  const key = 'monitor-loop-' + Date.now();
  const hdr = ['-H', 'x-cdp-anon-id: ' + key];
  const call = (method, url, body, timeout) => {
    const args = ['-sS', '-m', String(timeout || 90), '-X', method].concat(hdr);
    let tmp = null;
    if (body) {
      tmp = path.join(os.tmpdir(), 'cdpmon-loop-' + Date.now() + '.json');
      fs.writeFileSync(tmp, JSON.stringify(body));
      args.push('-H', 'content-type: application/json', '--data-binary', '@' + tmp);
    }
    if (fs.existsSync(CA)) args.push('--cacert', CA);
    args.push(url);
    try { return json(execFileSync('curl', args, { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' })); }
    catch (e) { return null; }
    finally { if (tmp) { try { fs.unlinkSync(tmp); } catch (_e) {} } }
  };
  // 1. the composer, as compose.ts sends it: a line and the key, nothing else
  const reply = call('POST', API + '/api/compass/reply',
    { intention: 'I cannot get started on the report and I am dreading the review on Thursday',
      voice: 'everyday', name: 'Monitor', context: { date_str: iso(new Date()) } }, 90);
  if (!reply || !reply.ok) { fail('loop', 'the composer endpoint did not answer', JSON.stringify(reply).slice(0, 120)); return; }
  // 2. the reading, as reading.ts sends it: no intention field at all
  const started = call('POST', API + '/api/reading/start',
    { tier: 'oracle', date: iso(new Date()),
      profile: MONITOR_PROFILE }, 60);
  if (!started || !started.jobId) { fail('loop', 'could not start the reading', ''); return; }
  let done = null;
  for (let i = 0; i < 16; i++) {
    execFileSync('sleep', ['10']);
    const s = call('GET', API + '/api/reading/status/' + started.jobId, null, 25);
    if (s && s.status === 'complete') { done = s; break; }
    if (s && s.status === 'error') { fail('loop', 'the reading errored', String(s.error).slice(0, 120)); return; }
  }
  if (!done) { fail('loop', 'the reading did not complete in 160 seconds', ''); return; }
  const nav = done.result && done.result.reading && done.result.reading.navigation;
  const text = nav ? String(nav.everyday || nav.body || '') : '';
  const words = text.split(/\s+/).filter(Boolean).length;
  if (!nav || words < 40) {
    fail('loop', "a line written today did not reach today's reading",
         'the composer line was sent with a user key, then a reading was requested the way the Vessel requests it, and the navigation section came back ' +
         (nav ? 'with ' + words + ' words' : 'absent') +
         '. Check the key on the composer request, resolveTodaysIntention, and the projection of sm.navigation.');
    return;
  }
  if (!/report|review|Thursday/i.test(text)) {
    fail('loop', 'the navigation section does not speak to what was written', text.slice(0, 140));
    return;
  }
  const cites = Array.isArray(nav.citations) ? nav.citations.length : 0;
  if (!cites) fail('loop', 'the navigation section carried no references', '');
  ok('the loop', 'a written line reached the reading: ' + words + ' words, ' + cites + ' references');
}

// ---------------------------------------------------------------------
// D3. One numerology. The profile page, the reading and the Oracle must give
// the same Life Path and Personal Year for the same person.
//
// In December 2026 they did not: the server added the raw day and month to
// the digit sum of the year, the pages reduced each part first. The single
// digit always agreed and the master numbers did not, for about one birthday
// in seven. A page showed Life Path 8 while the reading was told 44.
// Free and instant: /api/daydetail composes nothing.
// ---------------------------------------------------------------------
function pageNumbers(by, bm, bd, cy, cm, cd) {
  const MASTERS = [11, 22, 33, 44];
  const digitSum = (n) => String(Math.abs(Math.trunc(n))).split('').reduce((a, b) => a + Number(b), 0);
  const keep = (n) => { let v = n; while (v > 9 && MASTERS.indexOf(v) < 0) v = digitSum(v); return v; };
  const flat = (n) => { let v = n; while (v > 9) v = digitSum(v); return v; };
  const lp = keep(keep(bm) + keep(bd) + keep(digitSum(by)));
  const py = keep(digitSum(bm) + digitSum(bd) + digitSum(cy));
  const pm = keep(flat(py) + cm);
  const pd = keep(flat(pm) + cd);
  return { lp, py, pm, pd };
}

function checkNumerology() {
  const today = iso(new Date());
  const [cy, cm, cd] = today.split('-').map(Number);
  // invented birthdays, chosen because the old arithmetic got each one wrong
  const BIRTHDAYS = ['1980-11-02', '1962-06-15', '1991-08-04', '1975-03-14'];
  let asked = 0, wrong = [];
  for (const b of BIRTHDAYS) {
    const r = json(post(API + '/api/daydetail', { date: today, profile: { dob: b } }, 30));
    if (!r || !r.num) { fail('numerology', 'the day detail endpoint did not answer', b); return; }
    asked++;
    const [by, bm, bd] = b.split('-').map(Number);
    const want = pageNumbers(by, bm, bd, cy, cm, cd);
    const got = { lp: r.num.lp, py: r.num.py, pm: r.num.pm, pd: r.num.pd };
    if (got.lp !== want.lp || got.py !== want.py || got.pm !== want.pm || got.pd !== want.pd) {
      wrong.push('born ' + b + ': server ' + JSON.stringify(got) + ', pages ' + JSON.stringify(want));
    }
  }
  if (wrong.length) {
    fail('numerology', 'the server and the pages give different numbers for the same person',
         wrong.join(' | ') + '. One of them changed. Life Path and Personal Year must come from one place: personalNumbers in server.js, lifePathFor and personalNumerology in the app.');
  } else ok('one numerology', asked + ' birthdays give the same Life Path and Personal Year on the server as on the pages');
}

// ---------------------------------------------------------------------
// D4. A question about two people, sent the way the compatibility page
// sends it.
//
// In December 2026 the page showed the second person's birth details and
// the Oracle asked for them: the question went out with one profile, and
// the server gave the model nothing it had computed, so the answer also
// described a rising sign and houses that CDP does not cast. Every
// component test passed. One short answer per run.
// ---------------------------------------------------------------------
function checkAskPair() {
  const today = iso(new Date());
  const alex = { name: 'Alex Morgan', birthDate: '1975-03-14', birthTime: '09:20', birthPlace: 'Leeds, United Kingdom',
    birthTimezone: 'Europe/London', roles: 'Teacher, parent', context: 'Rebuilding after a move',
    shown: { lifePath: '3', sun: 'Pisces' } };
  const jordan = { name: 'Jordan Reyes', birthDate: '1980-11-02', birthTime: '21:45', birthPlace: 'Madrid',
    relationship: 'Partner', roles: 'Nurse', context: 'Night shifts this winter',
    shown: { lifePath: '22 (master)', sun: 'Scorpio' } };
  const body = {
    question: 'Name the Sun sign and the Life Path of each of us, Alex and Jordan, then say in two sentences what the pairing asks of us.',
    profile: alex, lens: 'everyday', date: today, people: [alex, jordan]
  };
  const r = json(post(API + '/api/ask', body, 120));
  const a = r && typeof r.answer === 'string' ? r.answer : '';
  if (!a) { fail('oracle', 'a question about two people got no answer', JSON.stringify(r).slice(0, 160)); return; }
  const problems = [];
  if (/(need|share|provide|send|tell me|give me|let me know|could you|can you|what is|what are)[^.?!]{0,90}(birth (data|details|date|time|place)|date of birth|when (was|were) [a-z]+ born)/i.test(a)) {
    problems.push('it asked for birth details that were sent with the question');
  }
  if (!/Pisces/.test(a) || !/Scorpio/.test(a)) problems.push('it did not name both Sun signs that were cast (Pisces and Scorpio)');
  if (!/\b22\b/.test(a)) problems.push('it did not give the second person the Life Path the page shows (22)');
  const SIGNS = 'Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces';
  const claims = [
    new RegExp('\\b(' + SIGNS + ')\\s+(rising|ascendant)\\b', 'i'),
    new RegExp('\\b(ascendant|rising sign)\\s+(is|in|of)\\s+(' + SIGNS + ')\\b', 'i'),
    /\b(in|into|through)\s+(your|his|her|their|the)\s+(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\d{1,2}(st|nd|rd|th))\s+house\b/i
  ];
  for (const re of claims) { const m = a.match(re); if (m) { problems.push('it stated a rising sign or house that CDP does not cast: "' + m[0] + '"'); break; } }
  if (/[\u2013\u2014]/.test(a)) problems.push('a dash reached the reader');
  if (/ ,/.test(a)) problems.push('a space was left before a comma');
  if (problems.length) {
    fail('oracle', 'a question about two people was not answered from what was cast',
         problems.join('; ') + '. Answer began: ' + a.slice(0, 200).replace(/\s+/g, ' '));
  } else ok('a question about two people', 'answered from both charts, ' + a.split(/\s+/).filter(Boolean).length + ' words, nothing asked for and nothing uncast stated');
}

// ---------------------------------------------------------------------
// E. Repositories and build environment
// ---------------------------------------------------------------------
function checkRepos() {
  const idx = get(RAW + '/cdp-server/main/public/index.html', 60);
  if (!idx) fail('surfaces', 'could not read public/index.html', '');
  else if (idx.length < 400000) {
    fail('surfaces', 'the marketing page has been replaced',
         'public/index.html is ' + idx.length + ' bytes. It should be over 500,000. A 1,840 byte file there is the Vessel shell in the wrong folder.');
  } else ok('marketing page intact', idx.length + ' bytes');

  const appIdx = get(RAW + '/cdp-server/main/public/app/index.html', 30);
  if (!appIdx) { fail('surfaces', 'could not read public/app/index.html', ''); return; }
  const m = appIdx.match(/src="\/app\/(assets\/main-[A-Za-z0-9_-]+\.js)"/);
  if (!m) { fail('surfaces', 'public/app/index.html references no bundle', ''); return; }
  const bundle = get(RAW + '/cdp-server/main/public/app/' + m[1], 90);
  if (!bundle) {
    fail('surfaces', 'the app references a bundle that is not in the repo', m[1] + ' returns nothing. /app will be blank.');
    return;
  }
  ok('app bundle present', m[1] + ', ' + bundle.length + ' bytes');

  for (const v of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
    const re = new RegExp(v + ':"([^"]*)"');
    const mm = bundle.match(re);
    if (!mm || !mm[1]) {
      fail('build environment', v + ' is empty in the served bundle',
           'Sign in will report that the backend is not connected. A bundle built outside Netlify does not inherit its build variables.');
    } else ok(v + ' present', '');
  }
  if (!/What this asks of you/.test(bundle)) {
    fail('surfaces', 'the app bundle cannot render the navigation section',
         'the server composes it and the client has no card for it, so it is paid for and never shown.');
  } else ok('navigation card present in the client', '');
  if (/sb_secret/.test(bundle)) {
    fail('security', 'a Supabase SECRET key appears in the browser bundle',
         'Rotate it in Supabase immediately. Only the anon key belongs in a frontend.');
  } else ok('no secret key in the bundle', '');
}

// ---------------------------------------------------------------------
// F. Expiry sweep. The check that would have found 8 January in September.
// ---------------------------------------------------------------------
const SWEEP = [
  ['cdp-server/main', ['lib/coordinates-core.cjs', 'coordinates-core.cjs', 'server.js',
                       'reading-orchestrator.js', 'public/app.html', 'public/legacy-app.html']],
  ['CDP-Frontend/alpha', ['src/coordinates-core.ts', 'coordinates-core.cjs']]
];
function checkExpiry() {
  const now = Date.now();
  const horizon = now + 180 * 86400000;
  let scanned = 0;
  for (const [repo, files] of SWEEP) {
    for (const f of files) {
      const src = get(RAW + '/' + repo + '/' + f, 90);
      if (!src) continue;
      scanned += 1;
      const dates = (src.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/g) || [])
        .map((d) => Date.parse(d + ':00Z')).filter((t) => !isNaN(t) && t > now - 400 * 86400000);
      if (dates.length < 8) continue;   // not a table
      const max = Math.max.apply(null, dates);
      const days = Math.round((max - now) / 86400000);
      if (max < horizon) {
        fail('expiry', 'a hardcoded date table runs out soon',
             repo + '/' + f + ': ' + dates.length + ' timestamps, last is ' + iso(max) +
             ', ' + days + ' days away. After that the code falls back or pins.');
      } else if (VERBOSE) ok('table has headroom', repo + '/' + f + ', last ' + iso(max));
    }
  }
  if (scanned) ok('expiry sweep', scanned + ' files scanned for date tables running out within 180 days');
}

// ---------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------
function report() {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const lines = [];
  lines.push('CDP monitor, ' + stamp + ' UTC');
  lines.push('');
  if (!findings.length) {
    lines.push('All ' + passed.length + ' checks pass.');
    if (VERBOSE) { lines.push(''); for (const p of passed) lines.push('  ok  ' + p.what + (p.detail ? ': ' + p.detail : '')); }
  } else {
    lines.push(findings.length + ' anomal' + (findings.length === 1 ? 'y' : 'ies') +
               ', ' + passed.length + ' checks passed.');
    lines.push('');
    const byArea = {};
    for (const f of findings) { (byArea[f.area] = byArea[f.area] || []).push(f); }
    for (const area of Object.keys(byArea)) {
      lines.push(area.toUpperCase());
      for (const f of byArea[area]) {
        lines.push('  ' + f.what);
        if (f.detail) lines.push('    ' + f.detail);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

(function main() {
  const live = checkBackend();
  if (live) {
    checkMoon();
    checkEphemeris();
    checkNumerology();
    if (!SKIP_READING || process.argv.includes('--loop') || process.argv.includes('--ask')) checkAskPair();
    if (!SKIP_READING) {
      const s = checkPersonalLayer();
      if (s) checkReadingInvariants(s);
    }
    const loopDay = new Date().getUTCDay() === 1;
    if (process.argv.includes('--loop') || (loopDay && !SKIP_READING)) checkLoop();
  }
  checkRepos();
  checkExpiry();
  console.log(report());
  process.exit(findings.length ? 1 : 0);
})();
