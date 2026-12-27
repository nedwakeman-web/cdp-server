'use strict';
/*
 * Staleness guard for the compiled coordinate core.
 *
 * coordinates-core.cjs is generated from coordinates-core.ts by
 * "npm run build:coordinates". The header of every copy says it is never hand
 * edited, but nothing enforced that, and the two drifted: the committed
 * lib/coordinates-core.ts carried a lunarWindow that returned null while the
 * running .cjs carried a real implementation. Anyone who followed the header
 * instruction and regenerated would have shipped a null lunar layer to
 * production.
 *
 * This test recompiles the TypeScript source to a temporary directory and
 * compares the result with the committed artefact. It fails if they differ,
 * which is the signal to run the build script and commit the output.
 *
 * It also asserts the root copy matches the lib copy, since the server resolves
 * through both paths.
 *
 * TypeScript is a dev tool and is not in the production dependency set, so this
 * runs under "npm test" and never under "npm start". If tsc is unavailable the
 * test skips the recompile and still runs the cheaper checks.
 *
 * Run: node tests/test-coordinates-fresh.cjs
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const TS_SRC = path.join(ROOT, 'lib', 'coordinates-core.ts');
const CJS_LIB = path.join(ROOT, 'lib', 'coordinates-core.cjs');
const CJS_ROOT = path.join(ROOT, 'coordinates-core.cjs');

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log('  ok    ' + name);
  } catch (err) {
    failures += 1;
    console.log('  FAIL  ' + name);
    console.log('        ' + err.message.split('\n')[0]);
  }
}

console.log('Coordinate core freshness');
console.log('');

check('lib and root copies of coordinates-core.cjs are identical', () => {
  const a = fs.readFileSync(CJS_LIB, 'utf8');
  const b = fs.readFileSync(CJS_ROOT, 'utf8');
  assert.strictEqual(a, b, 'lib/coordinates-core.cjs and coordinates-core.cjs differ');
});

check('the TypeScript source exports a real lunarWindow, not a stub', () => {
  const ts = fs.readFileSync(TS_SRC, 'utf8');
  assert.ok(
    !/lunarWindow[^\n]*\{\s*\n?\s*return null/.test(ts),
    'lib/coordinates-core.ts still contains a lunarWindow stub returning null'
  );
  assert.ok(ts.indexOf('lunarPhaseInstant') !== -1, 'source is missing the phase computation');
});

check('the compiled artefact matches the TypeScript source', () => {
  let tsc;
  try {
    tsc = execFileSync('npx', ['--no-install', 'tsc', '--version'], { encoding: 'utf8' }).trim();
  } catch (err) {
    console.log('        skipped, tsc not available in this environment');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-coords-'));
  execFileSync('npx', [
    '--no-install', 'tsc', TS_SRC,
    '--module', 'commonjs', '--target', 'es2020',
    '--lib', 'es2020,dom', '--strict', '--outDir', tmp,
  ], { encoding: 'utf8' });
  const rebuilt = fs.readFileSync(path.join(tmp, 'coordinates-core.js'), 'utf8');
  const committed = fs.readFileSync(CJS_LIB, 'utf8');
  fs.rmSync(tmp, { recursive: true, force: true });
  assert.strictEqual(
    rebuilt, committed,
    'coordinates-core.cjs is stale. Run: npm run build:coordinates, then commit the result. (tsc ' + tsc + ')'
  );
});

check('the loaded module answers for a date well past any hardcoded table', () => {
  const core = require(CJS_LIB);
  const w = core.lunarWindow('2031-04-17');
  assert.ok(w && typeof w.phase === 'string' && w.phase.length > 0, 'no phase returned for 2031-04-17');
  assert.ok(w.cyclePct >= 0 && w.cyclePct <= 100, 'cyclePct out of range: ' + w.cyclePct);
  assert.ok(w.daysToNew >= 0, 'negative daysToNew: ' + w.daysToNew);
});

console.log('');
if (failures > 0) {
  console.log(failures + ' check(s) failed');
  process.exit(1);
}
console.log('PASS');
