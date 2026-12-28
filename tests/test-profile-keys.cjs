/*
 * A profile reaches the numerology, and the numerology is the one the pages show.
 *
 * This test runs against the real server. It replaces an earlier version that
 * carried hand copies of two server functions and so tested the copies: it
 * would have passed whatever the server did, and it pinned a Life Path the
 * profile page has never shown.
 *
 * It fails if:
 *   - the birth date key the app sends (dob), or either older spelling, does
 *     not reach the personal numerology
 *   - a profile with no birth date is given personal numbers anyway
 *   - Life Path, Personal Year, Month or Day differ from what the profile and
 *     compatibility pages compute, for any birthday from 1900 to 2026
 *
 * The page arithmetic is written out again below, independently of the server:
 *   Life Path      month, day and year each reduced, then the sum reduced
 *   Personal Year  digit sums of birth month, birth day and the current year
 *   Personal Month reduced Personal Year plus the current month
 *   Personal Day   reduced Personal Month plus the current day
 * Master numbers 11, 22, 33 and 44 are kept wherever they appear.
 * All birthdays here are invented.
 */
'use strict';
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');

let failures = 0;
function check(label, cond, detail) {
  if (cond) { console.log('  ok    ' + label); return; }
  failures++;
  console.log('  FAIL  ' + label + (detail ? '\n          ' + String(detail).slice(0, 300) : ''));
}

// ── the pages' arithmetic, independent of the server ──
const MASTERS = [11, 22, 33, 44];
const digitSum = (n) => String(Math.abs(Math.trunc(n))).split('').reduce((a, b) => a + Number(b), 0);
const keep = (n) => { let v = n; while (v > 9 && MASTERS.indexOf(v) < 0) v = digitSum(v); return v; };
const flat = (n) => { let v = n; while (v > 9) v = digitSum(v); return v; };
function pageNumbers(by, bm, bd, cy, cm, cd) {
  const lp = keep(keep(bm) + keep(bd) + keep(digitSum(by)));
  const py = keep(digitSum(bm) + digitSum(bd) + digitSum(cy));
  const pm = keep(flat(py) + cm);
  const pd = keep(flat(pm) + cd);
  return { lp, py, pm, pd };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer(); s.unref(); s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
function post(port, urlPath, body) {
  return new Promise((resolve) => {
    const data = Buffer.from(JSON.stringify(body));
    const req = http.request({ hostname: '127.0.0.1', port, path: urlPath, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': data.length } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => { let j = null; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (_e) { j = null; } resolve({ status: res.statusCode, json: j }); });
    });
    req.on('error', () => resolve({ status: 0, json: null }));
    req.write(data); req.end();
  });
}
function get(port, urlPath) {
  return new Promise((resolve) => {
    http.get({ hostname: '127.0.0.1', port, path: urlPath }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', () => resolve(0));
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // ── 1. every birthday, against the function the server runs ──
  console.log('Every birthday from 1900 to 2026, on six dates');
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const grab = (name) => {
    const i = src.indexOf('function ' + name + '(');
    if (i < 0) return null;
    let depth = 0;
    for (let k = src.indexOf('{', i); k < src.length; k++) {
      if (src[k] === '{') depth++;
      else if (src[k] === '}') { depth--; if (!depth) return src.slice(i, k + 1); }
    }
    return null;
  };
  const _coordinatesCore = require(path.join(ROOT, 'coordinates-core.cjs'));
  const reduceSrc = grab('reduce'), pnSrc = grab('personalNumbers');
  check('server.js has one personalNumbers function', !!pnSrc && src.split('function personalNumbers(').length === 2);
  check('getNumerology takes its personal numbers from it', /pn=personalNumbers\(bYear,bMonth,bDay,dateStr\)/.test(grab('getNumerology') || ''));
  check('the old raw-sum Life Path is gone', !/lp=reduce\(bDay\+bMonth\+/.test(src));
  let diffs = 0, n = 0, first = '';
  if (reduceSrc && pnSrc) {
    /* eslint-disable no-eval */
    const reduce = eval('(' + reduceSrc + ')');            // used by personalNumbers below
    const personalNumbers = eval('(' + pnSrc + ')');
    void reduce; void _coordinatesCore;
    const TODAY = [[2026, 12, 28], [2027, 1, 1], [2027, 6, 15], [2028, 2, 29], [2031, 11, 11], [2038, 9, 29]];
    for (let t = Date.UTC(1900, 0, 1); t <= Date.UTC(2026, 11, 31); t += 86400000) {
      const dt = new Date(t), y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
      for (const [cy, cm, cd] of TODAY) {
        n++;
        const today = cy + '-' + String(cm).padStart(2, '0') + '-' + String(cd).padStart(2, '0');
        const s = personalNumbers(y, m, d, today);
        const p = pageNumbers(y, m, d, cy, cm, cd);
        if (!s || s.lp !== p.lp || s.py !== p.py || s.pm !== p.pm || s.pd !== p.pd) {
          diffs++;
          if (!first) first = dt.toISOString().slice(0, 10) + ' on ' + today + ': server ' + JSON.stringify(s) + ', pages ' + JSON.stringify(p);
        }
      }
    }
  }
  check('the server and the pages agree on all ' + n + ' comparisons', n > 270000 && diffs === 0, diffs + ' differ, first: ' + first);

  // ── 2. worked examples, checked by hand ──
  console.log('\nWorked examples');
  const ex = (by, bm, bd, cy, cm, cd) => pageNumbers(by, bm, bd, cy, cm, cd);
  check('born 2 Nov 1980: Life Path 22, a master number (11 + 2 + 9)', ex(1980, 11, 2, 2026, 12, 28).lp === 22);
  check('born 14 Mar 1975: Life Path 3 (3 + 5 + 22 = 30)', ex(1975, 3, 14, 2026, 12, 28).lp === 3);
  check('a 15 June birthday in 2026: Personal Year 22, a master number (6 + 6 + 10)', ex(1962, 6, 15, 2026, 12, 28).py === 22);
  check('the same birthday in 2027: Personal Year 5 (6 + 6 + 11 = 23)', ex(1962, 6, 15, 2027, 1, 1).py === 5);

  // ── 3. the real server, over HTTP, with the keys the app sends ──
  console.log('\nThe running server');
  const port = await freePort();
  let log = '';
  const env = Object.assign({}, process.env, { PORT: String(port), ANTHROPIC_API_KEY: 'test-not-real', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '' });
  const app = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  app.stdout.on('data', (d) => { log += d.toString(); });
  app.stderr.on('data', (d) => { log += d.toString(); });
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { await sleep(500); up = (await get(port, '/api/health')) === 200; }
    check('the server starts', up, log.slice(-300));
    if (!up) throw new Error('server did not start');
    const DATE = '2026-12-28';
    const want = pageNumbers(1980, 11, 2, 2026, 12, 28);
    const spellings = [
      ['dob, as the app sends it', { dob: '1980-11-02', birthTime: '21:45', name: 'T' }],
      ['birthDate', { birthDate: '1980-11-02', name: 'T' }],
      ['birth_date', { birth_date: '1980-11-02', name: 'T' }],
      ['year, month and day as numbers', { birthYear: 1980, birthMonth: 11, birthDay: 2, name: 'T' }],
    ];
    for (const [label, profile] of spellings) {
      const r = await post(port, '/api/daydetail', { date: DATE, profile });
      const num = (r.json && r.json.num) || {};
      check(label + ' reaches the numerology', r.status === 200 && num.lp === want.lp && num.py === want.py && num.pm === want.pm && num.pd === want.pd,
        'wanted ' + JSON.stringify(want) + ', got lp ' + num.lp + ' py ' + num.py + ' pm ' + num.pm + ' pd ' + num.pd);
    }
    const none = await post(port, '/api/daydetail', { date: DATE, profile: { name: 'T' } });
    const nn = (none.json && none.json.num) || {};
    check('no birth date gives no personal numbers', none.status === 200 && nn.lp === null && nn.py === null && nn.pm === null && nn.pd === null, JSON.stringify({ lp: nn.lp, py: nn.py, pm: nn.pm, pd: nn.pd }));
    check('and the universal day is still there', typeof nn.ud === 'number' && nn.ud > 0);
    // a spread of birthdays through the running server
    let bad = 0, asked = 0, firstBad = '';
    for (let t = Date.UTC(1931, 0, 7); t <= Date.UTC(2012, 11, 31); t += 86400000 * 211) {
      const dt = new Date(t), y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
      const iso = dt.toISOString().slice(0, 10);
      const r = await post(port, '/api/daydetail', { date: '2027-06-15', profile: { dob: iso } });
      const num = (r.json && r.json.num) || {}; const p = pageNumbers(y, m, d, 2027, 6, 15);
      asked++;
      if (num.lp !== p.lp || num.py !== p.py || num.pm !== p.pm || num.pd !== p.pd) { bad++; if (!firstBad) firstBad = iso + ': got ' + JSON.stringify({ lp: num.lp, py: num.py, pm: num.pm, pd: num.pd }) + ', pages ' + JSON.stringify(p); }
    }
    check(asked + ' birthdays through the running server match the pages', asked > 100 && bad === 0, bad + ' differ, first: ' + firstBad);
  } catch (e) {
    failures++;
    console.log('  FAIL  the test could not finish: ' + (e && e.message));
  } finally {
    try { app.kill(); } catch (_e) { /* already gone */ }
  }
  console.log('');
  if (failures) { console.log('FAIL: ' + failures + ' check(s) failed'); process.exit(1); }
  console.log('PASS: a profile reaches the numerology, and it is the numerology the pages show');
  process.exit(0);
})();
