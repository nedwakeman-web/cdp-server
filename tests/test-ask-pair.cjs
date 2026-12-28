/*
 * A question, and a reading, as the real app sends them.
 *
 * The request bodies in tests/fixture-client-*.json were captured from the app itself: the
 * real pages driven in a browser, with invented people. This test sends them
 * to the real server, with a local stand-in for the model, and reads the
 * prompt the model was given.
 *
 * It exists because a question asked from the compatibility page reached the
 * Oracle with one person's details and the other person's name, so the Oracle
 * asked for birth data the app was displaying; and because, given nothing
 * computed, it described a rising sign and houses that CDP does not cast.
 * Component tests passed throughout. Only the real payload shows the fault.
 *
 * It fails if:
 *   - a question about two people reaches the model without both of them cast
 *   - the model is not told that rising sign and houses are not cast
 *   - a reading is told nothing of the person's roles, people or intentions
 *   - a reading is told natal anchors are unavailable when a birth date was sent
 *   - a dash, or a space before a comma, survives into an answer
 */
'use strict';
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture-' + name), 'utf8'));

let failures = 0;
function check(label, cond, detail) {
  if (cond) { console.log('  ok    ' + label); return; }
  failures++;
  console.log('  FAIL  ' + label + (detail ? '\n          ' + String(detail).slice(0, 300) : ''));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

// The stand-in model: records each prompt, answers in the streaming format.
const calls = [];
const PLAIN = 'A reply \u2014 with a dash in it, and a range of 2\u20133 days.';
const JSONISH = JSON.stringify({ tradition: 'T.', science: 'S.', everyday: 'E.', headline: 'H', body: 'B', citations: [] });
function startModel(port) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (_e) { body = {}; }
        const sys = typeof body.system === 'string' ? body.system : JSON.stringify(body.system || '');
        const m = (body.messages && body.messages[0] && body.messages[0].content) || '';
        const user = typeof m === 'string' ? m : JSON.stringify(m);
        calls.push({ sys, user });
        const text = /JSON/.test(sys) ? JSONISH : PLAIN;
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write('event: content_block_delta\ndata: ' + JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text } }) + '\n\n');
        res.write('event: message_stop\ndata: ' + JSON.stringify({ type: 'message_stop' }) + '\n\n');
        res.end();
      });
    });
    srv.listen(port, '127.0.0.1', () => resolve(srv));
  });
}

function request(port, method, urlPath, body) {
  return new Promise((resolve) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = http.request({ hostname: '127.0.0.1', port, path: urlPath, method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch (_e) { json = null; }
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('error', () => resolve({ status: 0, json: null, text: '' }));
    if (data) req.write(data);
    req.end();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Personal Year as the server computes it, for the year this test runs in.
function serverPersonalYear(day, month) {
  const reduce = (n) => { while (n > 9 && [11, 22, 33, 44].indexOf(n) < 0) n = String(n).split('').reduce((a, d) => a + Number(d), 0); return n; };
  const yRaw = String(new Date().getUTCFullYear()).split('').reduce((a, d) => a + Number(d), 0);
  return reduce(day + month + yRaw);
}

(async () => {
  const modelPort = await freePort();
  const appPort = await freePort();
  const model = await startModel(modelPort);
  let log = '';
  const env = Object.assign({}, process.env, {
    PORT: String(appPort), ANTHROPIC_API_KEY: 'test-not-real',
    CDP_TEST_MODEL_URL: 'http://127.0.0.1:' + modelPort,
    SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '',
  });
  const app = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  app.stdout.on('data', (d) => { log += d.toString(); });
  app.stderr.on('data', (d) => { log += d.toString(); });
  const stop = () => { try { app.kill(); } catch (_e) {} try { model.close(); } catch (_e) {} };

  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { await sleep(500); const h = await request(appPort, 'GET', '/api/health'); up = h.status === 200; }
    check('the server starts with the model stand-in', up, log.slice(-300));
    if (!up) throw new Error('server did not start');
    check('it says model calls are going to the stand-in', /\[TEST\] model calls are going to a local stand-in/.test(log));

    // ── 1. a question from the compatibility page, exactly as the app sends it ──
    console.log('\nA question asked from the compatibility page');
    const pair = fixture('client-ask-compatibility.json');
    check('the app sends both people', Array.isArray(pair.people) && pair.people.length === 2);
    check('each with a birth date', pair.people.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(String(p.birthDate || ''))));
    check('and nothing about a cycle', !/cycle|lastPeriod/i.test(JSON.stringify(pair)));
    calls.length = 0;
    const r1 = await request(appPort, 'POST', '/api/ask', pair);
    check('the route answers', r1.status === 200 && r1.json && typeof r1.json.answer === 'string', r1.text);
    const c1 = calls[calls.length - 1] || { sys: '', user: '' };
    const [pa, pb] = pair.people;
    check('the model is given a CAST section', c1.user.indexOf('CAST (computed by CDP for this request') >= 0);
    check('with the first person born on their date', c1.user.indexOf(pa.name + '\nBorn 14 March 1975 at 09:20') >= 0, c1.user.slice(0, 400));
    check('and the second person born on theirs', c1.user.indexOf(pb.name + '\nBorn 2 November 1980 at 21:45') >= 0);
    check('both charts are cast', /Sun in Pisces/.test(c1.user) && /Sun in Scorpio/.test(c1.user));
    check('the page\'s own Life Path is used for each', c1.user.indexOf('Life Path ' + pa.shown.lifePath) >= 0 && c1.user.indexOf('Life Path ' + pb.shown.lifePath) >= 0);
    check('contacts between the two charts are computed', /Closest contacts between the two charts/.test(c1.user));
    check('the second person\'s life context arrives', c1.user.indexOf(pb.roles) >= 0 && c1.user.indexOf(pb.context) >= 0);
    check('it is told what was not cast', /Not cast: rising sign \(Ascendant\), houses, house cusps/.test(c1.user));
    check('it is told never to ask for birth data it holds', /Never ask for a birth date, time or place that appears there/.test(c1.sys));
    check('and what to do about someone who was not sent', /does not appear in the CAST section/.test(c1.sys) && /Never ask for birth details to be typed/.test(c1.sys));
    check('it is told rising sign and houses are not cast', /rising sign \(Ascendant\), houses and house cusps have not been cast for anyone/.test(c1.sys));
    check('the answer leaves with no dash', !/[\u2013\u2014]/.test(r1.json ? r1.json.answer : '\u2014'));
    check('and no space before a comma', !/ ,/.test(r1.json ? r1.json.answer : ' ,'), r1.json && r1.json.answer);
    check('a range reads as words', /2 to 3 days/.test(r1.json ? r1.json.answer : ''));

    // ── 2. a question asked inside a reading for a saved person ──
    console.log('\nA question asked inside a reading for someone else');
    const other = fixture('client-ask-other-person.json');
    calls.length = 0;
    await request(appPort, 'POST', '/api/ask', other);
    const c2 = calls[calls.length - 1] || { sys: '', user: '' };
    const otherFirst = String(other.profile.name).split(' ')[0];
    check('it is about that person, not the reader', c2.user.indexOf('Question from ' + otherFirst) >= 0 && c2.user.indexOf(other.profile.name + '\nBorn 2 November 1980') >= 0, c2.user.slice(0, 300));

    // ── 3. what the model is told when something is not known ──
    console.log('\nWhat is not known is said, not guessed');
    calls.length = 0;
    await request(appPort, 'POST', '/api/ask', { question: 'Compare us.', profile: { name: 'Robin', birthDate: '1990-09-23' },
      people: [{ name: 'Robin', birthDate: '1990-09-23' }, { name: 'Casey', relationship: 'Brother' }], date: '2026-12-28' });
    const c3 = calls[calls.length - 1] || { sys: '', user: '' };
    check('a missing birth date is stated', /No birth date is saved for Casey, so no chart has been cast/.test(c3.user));
    check('a sign that depends on the birth time is not chosen', /Sun sign not settled: Virgo or Libra/.test(c3.user) && /Do not state it as fact/.test(c3.user));
    const bad = await request(appPort, 'POST', '/api/ask', { question: 'x', people: [null, 7, { name: { a: 1 }, birthDate: '9999-99-99', birthTimezone: 'Not/AZone' }] });
    check('malformed people do not break the route', bad.status === 200);
    const none = await request(appPort, 'POST', '/api/ask', { question: 'What is today good for?' });
    check('a question with no profile is still answered', none.status === 200 && none.json && !!none.json.answer);

    // ── 4. the reader's own reading, exactly as the app starts it ──
    console.log('\nThe reader\'s own reading');
    const reading = fixture('client-reading-own.json');
    check('the app sends the life on the profile', !!(reading.profile && reading.profile.roles && reading.profile.keyPeople && reading.profile.currentIntentions));
    calls.length = 0;
    const started = await request(appPort, 'POST', '/api/reading/start', reading);
    check('the reading starts', started.status === 200 && started.json && !!started.json.jobId, started.text);
    const first = String(reading.profile.name).split(' ')[0];
    let sec = null;
    for (let i = 0; i < 60 && !sec; i++) { await sleep(500); sec = calls.find((c) => c.user.indexOf('Person: ' + first) >= 0) || null; }
    check('a section prompt is composed', !!sec);
    const u = sec ? sec.user : '';
    check('it is told the person\'s roles', u.indexOf('Their life, from their profile: Roles: ' + reading.profile.roles) >= 0, u.slice(0, 400));
    check('and the people who matter to them', u.indexOf('People who matter to them: ' + reading.profile.keyPeople) >= 0);
    check('and their standing intentions', u.indexOf('Standing intentions: ' + reading.profile.currentIntentions) >= 0);
    check('natal anchors are cast, not "not available"', /Natal anchors: natal Sun in Pisces, natal Moon in Aries/.test(u) && !/Natal anchors: not available/.test(u));
    check('it is told rising sign and houses are not cast', /rising sign and houses have not been cast/.test(u));
    check('the lunar day is a number', /day \d+(\.\d+)? of the cycle/.test(u) && !/day undefined/.test(u));
    check('an ordinary day is not called a master number', !/\(master /.test(u));

    // ── 4b. the context builder on its own, without the server's own summary ──
    console.log('\nThe reading context, built directly');
    const orch = require(path.join(ROOT, 'reading-orchestrator.js'));
    const bare = orch.buildSharedContext({ profile: { name: 'Alex Morgan' }, dateStr: '2026-12-28', planets: [],
      moon: { phase: 'Waning Gibbous', cycle: 19.5 }, kin: { kin: 124, full: 'Resonant Yellow Seed' },
      num: { ud: 5, udM: { n: 'Freedom & Change' } }, aspects: [],
      natalPlanets: [{ name: 'Sun', deg: 353.2 }, { name: 'Moon', deg: 12.0 }] });
    check('a chart given as degrees yields natal anchors', /Sun in Pisces/.test(bare.natalSummary) && /Moon in Aries/.test(bare.natalSummary), bare.natalSummary);
    check('the lunar day comes from the moon', bare.daysSinceNew === 19.5);
    check('an ordinary day carries no master number', bare.universalDayMaster === null);
    const masterDay = orch.buildSharedContext({ profile: { name: 'A' }, dateStr: '2026-12-29', planets: [], moon: { phase: 'x' }, kin: {},
      num: { ud: 22, udM: { n: 'Master Builder' } }, aspects: [] });
    check('a master day is flagged by its number', masterDay.universalDayMaster === 22);

    // ── 5. the compatibility reading reads the personal year against today ──
    console.log('\nThe compatibility reading');
    calls.length = 0;
    const comp = await request(appPort, 'POST', '/api/compatibility', {
      personA: { name: 'Alex Morgan', birthYear: 1975, birthMonth: 3, birthDay: 14, birthTime: '09:20', birthTimezone: 'Europe/London' },
      personB: { name: 'Jordan Reyes', birthYear: 1980, birthMonth: 11, birthDay: 2 }, topic: 'their connection in general' });
    check('the route accepts both people', comp.status === 200, comp.text.slice(0, 200));
    let cp = null;
    for (let i = 0; i < 40 && !cp; i++) { await sleep(500); cp = calls.find((c) => /PERSON A, Alex Morgan/.test(c.sys + c.user)) || null; }
    const ct = cp ? (cp.sys + '\n' + cp.user) : '';
    const wantA = serverPersonalYear(14, 3), wantB = serverPersonalYear(2, 11);
    const got = ct.match(/Personal Year: (\d+)/g) || [];
    check('each personal year is this year\'s', got[0] === 'Personal Year: ' + wantA && got[1] === 'Personal Year: ' + wantB, 'wanted ' + wantA + ' and ' + wantB + ', prompt has ' + got.join(' / '));
  } catch (e) {
    failures++;
    console.log('  FAIL  the test could not finish: ' + (e && e.message));
    console.log(log.slice(-600));
  } finally {
    stop();
  }
  console.log('');
  if (failures) { console.log('FAIL: ' + failures + ' check(s) failed'); process.exit(1); }
  console.log('PASS: questions and readings reach the model with everyone cast, as the real app sends them');
  process.exit(0);
})();
