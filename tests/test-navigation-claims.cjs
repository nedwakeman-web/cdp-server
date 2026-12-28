/**
 * Navigation layer tests.
 *
 * Three things this must hold:
 *   1. Every claim key the selector names resolves against bibliography.json.
 *      The phantom-key failure that left two reading sections with no
 *      bibliography at all must not recur.
 *   2. Written situations select the claim a practitioner would expect.
 *   3. Nothing written returns nothing. The section is required to say so
 *      rather than compose a false convergence.
 */

'use strict';

const path = require('path');
const nav = require(path.join(__dirname, '..', 'navigation-claims.js'));
const bib = require(path.join(__dirname, '..', 'bibliography.json'));

let fails = 0;
function check(cond, msg) {
  if (!cond) { console.log('  FAIL: ' + msg); fails += 1; }
}

console.log('');
console.log('NAVIGATION LAYER');
console.log('');

// ---- 1. every claim key resolves -------------------------------------
const missing = nav.validateClaims(bib);
check(missing.length === 0, 'claim keys that do not resolve: ' + missing.join(', '));
console.log('  claim keys resolving against the bibliography: ' +
            (missing.length === 0 ? 'all' : 'MISSING ' + missing.length));

// ---- 2. the section library has no phantom keys ----------------------
const orchSrc = require('fs').readFileSync(
  path.join(__dirname, '..', 'reading-orchestrator.js'), 'utf8');
const cm = bib.claim_to_entries || {};
const blocks = orchSrc.match(/bibliographyClaims: \[([^\]]*)\]/g) || [];
let phantom = [];
for (const b of blocks) {
  const keys = (b.match(/'([a-z_0-9]+)'/g) || []).map((k) => k.replace(/'/g, ''));
  for (const k of keys) { if (!cm[k] && phantom.indexOf(k) === -1) phantom.push(k); }
}
check(phantom.length === 0, 'section library phantom claim keys: ' + phantom.join(', '));
console.log('  section library phantom keys: ' + (phantom.length === 0 ? 'none' : phantom.length));

// ---- 3. selection ----------------------------------------------------
const CASES = [
  ['I cannot get started on the deck', 'stuck_starting'],
  ['Dreading the board call on Thursday', 'dreading_ahead'],
  ['I keep going back and forth on the term sheet', 'circling_decision'],
  ['Waiting on them, nothing I can do', 'not_in_my_control'],
  ['Feeling off today and I cannot shake it', 'carrying_a_feeling'],
  ['Exhausted, slept badly, shoulders tight', 'body_first'],
  ['Too much on, pulled in every direction', 'spread_thin'],
  ['Need to have a difficult conversation', 'conflict_with_person'],
  ['Not sure what the point of any of this is', 'meaning_and_direction'],
  ['Pitch to the investor on valuation', 'strategic_choice'],
  ['I should have caught that, my fault', 'self_criticism'],
  ['Want to settle and ground before the day', 'wants_to_settle'],
  ['Procrastinating again, no motivation', 'stuck_starting'],
  ['Anxious about the results coming up', 'dreading_ahead'],
  ['Argued with my son last night', 'conflict_with_person'],
  ['Running on empty, no energy', 'body_first'],
  ['Which way should I go on the hire', 'circling_decision'],
  ['Lost the thread of why I started this', 'meaning_and_direction'],
  ['Overwhelmed, back to back all day', 'spread_thin'],
  ['Just need to breathe and slow down', 'wants_to_settle']
];
let hit = 0;
for (const [text, expect] of CASES) {
  const keys = nav.selectSituations(text, 3).map((s) => s.key);
  if (keys.indexOf(expect) !== -1) hit += 1;
  else console.log('  MISS: "' + text + '" expected ' + expect + ', got ' + (keys.join(', ') || 'none'));
}
console.log('  situations selected correctly: ' + hit + ' of ' + CASES.length);
check(hit >= 19, 'selection accuracy below floor: ' + hit + ' of ' + CASES.length);

// ---- 4. nothing in, nothing out --------------------------------------
check(nav.selectSituations('').length === 0, 'empty text must select nothing');
check(nav.selectSituations('The weather is mild and the cat is asleep').length === 0,
      'unrelated text must select nothing');
check(nav.situationTextFrom({}).length === 0, 'empty context must yield no segments');
console.log('  nothing written selects nothing: ok');

// ---- 5. today outranks standing background ---------------------------
const ctx = {
  intention: 'I cannot get started on the investor deck',
  namedThreads: [{ label: 'Series A raise' }],
  profileContext: 'Building a venture.'
};
const picked = nav.selectSituations(nav.situationTextFrom(ctx), 3).map((s) => s.key);
check(picked.indexOf('stuck_starting') !== -1,
      'what the person wrote today must survive ranking against background threads');
console.log('  today outranks background: ok');

// ---- 6. references actually resolve, and counterweights travel -------
const sits = nav.selectSituations('Exhausted and tense, want to settle', 3);
const ids = nav.resolveSituationRefs(bib, sits, 14);
check(ids.length > 0, 'a matched situation must resolve to references');
const E = nav.indexEntries(bib);
check(ids.every((id) => !!E[id]), 'every resolved id must exist in the bibliography');
// polyvagal is contested; Grossman 2023 is the refutation that must travel with it
const hasPolyvagal = ids.some((id) => /porges/i.test(id));
const hasCounter  = ids.some((id) => /grossman/i.test(id));
check(!hasPolyvagal || hasCounter,
      'polyvagal literature reached without its sceptical counterweight');
console.log('  references resolve: ' + ids.length + ', counterweight travels: ' +
            (hasPolyvagal ? (hasCounter ? 'yes' : 'NO') : 'n/a'));

// ---- 7. reach: how many distinct claim keys the layer can touch ------
const reachable = new Set();
for (const s of nav.SITUATIONS) { for (const k of s.claims.concat(s.depth)) reachable.add(k); }
for (const l of Object.values(nav.COUNTERWEIGHT_FOR)) { for (const k of l) reachable.add(k); }
let pointers = 0;
for (const k of reachable) pointers += (cm[k] || []).length;
console.log('  claim keys now reachable from what a person writes: ' + reachable.size);
console.log('  bibliography pointers behind them: ' + pointers);
check(reachable.size >= 30, 'reach below floor: ' + reachable.size + ' keys');

// ---- 8. the three states: matched, wrote but unmatched, wrote nothing ----
check(nav.hasPersonInput({}) === false, 'empty context must not count as person input');
check(nav.hasPersonInput({ profileContext: 'Founder raising a round.' }) === false,
      'standing profile context alone must not trigger the section');
check(nav.hasPersonInput({ intention: 'My mother is ill and I do not know how to be with her' }) === true,
      'a line written today must count as person input');
check(nav.hasPersonInput({ yesterdayThread: 'the call' }) === true, 'a carried line must count');
const floor = nav.resolveFloorRefs(bib, 10);
check(floor.length >= 4, 'the general floor must resolve to references, got ' + floor.length);
check(nav.selectSituations('My mother is ill and I do not know how to be with her', 3).length === 0,
      'this line is expected to miss the index, which is what the floor is for');
console.log('  wrote nothing: section skipped.  wrote, unmatched: ' + floor.length + ' general references');

// ---- 9. the wiring that was missing: projection, today's line, plan filter ----
const serverSrc = require('fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
check(/reading\.navigation = projectSection\(sm\.navigation/.test(serverSrc),
      'server.js must project the navigation section where the client reads it');
check(/async function resolveTodaysIntention/.test(serverSrc) && /resolveTodaysIntention\(readerKey, ds\)/.test(serverSrc),
      'server.js must attach the line written today to the reading request');
check(/navigationClaims\.hasPersonInput\(sharedContext\)/.test(orchSrc),
      'the orchestrator must skip the section when the person wrote nothing');
console.log('  projection, today line and plan filter are wired: ' + (fails === 0 ? 'ok' : 'see failures'));

console.log('');
console.log(fails === 0 ? 'PASS' : fails + ' FAILED');
process.exit(fails === 0 ? 0 : 1);
