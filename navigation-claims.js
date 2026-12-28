/**
 * CDP Navigation Layer, claim selection.
 *
 * The reference library holds 383 pointers across 101 claim keys. Before
 * this module, three keys were reachable by any code path, and every
 * reading section was keyed to a calendar framework, so only framework
 * literature could ever be cited.
 *
 * This module selects claim keys from what a person actually wrote, so
 * the practice literature (CBT, ACT, behavioural activation, Stoic
 * appraisal, Gestalt contact, somatic and contemplative traditions,
 * meaning-making, strategic discovery) becomes reachable from the
 * situation rather than from the calendar.
 *
 * Selection is deterministic and testable. It returns nothing when
 * nothing matches, and the section that consumes it is required to say
 * so rather than compose a false convergence.
 *
 * Every claim key named here is verified against bibliography.json at
 * load time. A key that does not resolve is dropped and logged, so the
 * phantom-key failure that left two sections with no bibliography at all
 * cannot recur silently.
 */

'use strict';

/**
 * The situation vocabulary.
 *
 * Each entry names a human state, the claim keys that answer it, and the
 * surface forms people actually write. Patterns are matched against the
 * lowercased text of what the person wrote today, what they were
 * carrying yesterday, and their named threads.
 *
 * `depth` keys are the bulk section indexes that sit behind the topical
 * key and supply the fuller literature.
 */
const SITUATIONS = [
  {
    key: 'stuck_starting',
    claims: ['action_before_mood', 'behavioural_activation'],
    depth: ['section_xxvi_behavioural_activation_action_precedes_mood'],
    gloss: 'Cannot begin. Waiting to feel ready before acting.',
    patterns: [
      /\bcan(?:'|no)?t (?:get )?start/i, /\bputting (?:it|this) off/i,
      /\bprocrastinat/i, /\bavoid(?:ing)? (?:it|this|the)/i,
      /\bkeep(?:s)? not doing/i, /\bno motivation/i, /\bcannot face/i,
      /\bnot in the mood/i, /\bwaiting (?:un)?til I feel/i, /\bstuck on\b/i
    ]
  },
  {
    key: 'dreading_ahead',
    claims: ['anticipatory_worry', 'fear_examination', 'cognitive_appraisal'],
    depth: ['section_xxix_stoic_buddhist_and_contemplative_traditions_and_modern_devotional_teachers',
            'section_xxv_cognitive_behavioural_therapy_cognitive_change_as_practice'],
    gloss: 'Dread or anxiety about something not yet here.',
    patterns: [
      /\bdread/i, /\bnervous about/i, /\banxious about/i, /\bworried about/i,
      /\bscared (?:of|about)/i, /\bwhat if (?:it|they|he|she|we)/i,
      /\bcoming up\b.{0,30}\b(?:worr|nerv|dread)/i, /\bbefore the (?:call|meeting|pitch)/i
    ]
  },
  {
    key: 'circling_decision',
    claims: ['cognitive_appraisal', 'cognitive_appraisal_theory', 'stoic_appraisal'],
    depth: ['section_xxix_stoic_buddhist_and_contemplative_traditions_and_modern_devotional_teachers',
            'section_xxxv_strategic_and_value_discovery_frameworks'],
    gloss: 'A decision being turned over without resolution.',
    patterns: [
      /\bcan(?:'|no)?t decide/i, /\bgoing (?:back and forth|round in circles)/i,
      /\bkeep (?:thinking|turning|circling)/i, /\btwo minds/i,
      /\bnot sure (?:whether|if) (?:I|we|to)/i, /\bshould I\b/i,
      /\bweighing up/i, /\bwhich (?:way|option|path)/i
    ]
  },
  {
    key: 'not_in_my_control',
    claims: ['stoic_appraisal', 'stoic_doctrine', 'stoicism_cbt_bridge'],
    depth: ['section_xxix_stoic_buddhist_and_contemplative_traditions_and_modern_devotional_teachers'],
    gloss: 'Energy spent on what cannot be influenced.',
    patterns: [
      /\bout of my (?:control|hands)/i, /\bnothing I can do/i,
      /\bwaiting (?:on|for) (?:them|him|her|a decision|an answer)/i,
      /\bup to (?:them|him|her|someone else)/i, /\bcan(?:'|no)?t control/i,
      /\bpowerless/i, /\bhelpless/i
    ]
  },
  {
    key: 'carrying_a_feeling',
    claims: ['affect_labeling', 'amygdala_regulation', 'present_moment'],
    depth: ['section_xxiv_gestalt_psychology_perception_and_present_moment_field',
            'section_xxvii_mindfulness_mbsr_mbct_act_attention_as_cultivated_practice'],
    gloss: 'A feeling present and unnamed, asking to be met.',
    patterns: [
      /\bfeel(?:ing)? (?:off|heavy|flat|low|raw|tight|wired|hollow|numb)/i,
      /\bcan(?:'|no)?t shake/i, /\bsitting (?:with|on) (?:a|this|some)/i,
      /\bsomething(?:'s| is) (?:off|bothering)/i, /\bunsettled/i,
      /\bout of sorts/i, /\bnot myself/i
    ]
  },
  {
    key: 'body_first',
    claims: ['interoception', 'vagal_tone', 'neuroception', 'somatic_experiencing',
             'embodied_cognition', 'body_somatic'],
    depth: ['section_xxviii_somatic_and_embodied_traditions_the_body_knows',
            'section_vii_interoception_primary_sources_and_consensus_statement'],
    gloss: 'The body is reporting before the mind has words.',
    patterns: [
      /\b(?:tired|exhausted|knackered|wiped|shattered)\b/i, /\bnot sleep/i,
      /\bslept (?:badly|poorly)/i, /\btense\b/i, /\bshoulders/i, /\bchest\b/i,
      /\bgut\b/i, /\bheadache/i, /\brun(?:ning)? on empty/i, /\bburn(?:t|ed) out/i,
      /\bno energy/i
    ]
  },
  {
    key: 'spread_thin',
    claims: ['daily_reflection', 'default_mode_network'],
    depth: ['section_xxiii_selective_attention_and_salience',
            'section_xxxi_executive_function_and_self_regulation'],
    gloss: 'Too many open loops, attention fragmented.',
    patterns: [
      /\btoo (?:much|many)\b/i, /\bspread (?:too )?thin/i, /\bpulled in/i,
      /\beverything at once/i, /\bjuggling/i, /\boverwhelm/i,
      /\bdon(?:'|o)?t know where to start/i, /\bso much (?:to do|on)/i,
      /\bback to back/i
    ]
  },
  {
    key: 'conflict_with_person',
    claims: ['present_moment', 'affect_labeling'],
    depth: ['section_viii_attachment_theory_foundational_sources_for_the_relationship_reading',
            'section_xxiv_gestalt_psychology_perception_and_present_moment_field'],
    gloss: 'A relationship under strain, or a conversation pending.',
    patterns: [
      /\bdifficult conversation/i, /\bfell out/i, /\bargu(?:ed|ment|ing)/i,
      /\btension with/i, /\bnot speaking/i, /\bupset with/i,
      /\bneed(?:s)? to (?:talk|speak) to/i, /\bconfront/i, /\bawkward with/i
    ]
  },
  {
    key: 'meaning_and_direction',
    claims: [],
    depth: ['section_xv_meaning_making_and_narrative_identity',
            'section_xxxvi_constructivist_meaning_making_and_transformational_education',
            'section_xiii_jungian_depth_psychology_and_shadow_work'],
    gloss: 'Direction, purpose, or whether the course still fits.',
    patterns: [
      /\bwhat(?:'s| is|s)? the point\b/i, /\bwhat the point\b/i, /\bwhy am I\b/i, /\bwhere (?:am I|this is) going/i,
      /\bpurpose\b/i, /\bmeaning\b/i, /\blost (?:my|the) (?:way|thread)/i,
      /\bnot sure (?:this|it)(?:'|i)?s (?:right|what)/i, /\bbigger picture/i,
      /\bnext (?:chapter|phase|stage)/i
    ]
  },
  {
    key: 'strategic_choice',
    claims: [],
    depth: ['section_xxxv_strategic_and_value_discovery_frameworks'],
    gloss: 'A commercial or strategic judgement with real stakes.',
    patterns: [
      /\binvestor/i, /\braise\b/i, /\bfundrais/i, /\bpitch\b/i, /\bboard\b/i,
      /\bterm sheet/i, /\bvaluation/i, /\bdeal\b/i, /\bnegotiat/i,
      /\bhire\b/i, /\bcustomer/i, /\bstrategy\b/i, /\brunway/i
    ]
  },
  {
    key: 'self_criticism',
    claims: ['cognitive_appraisal'],
    depth: ['section_xxx_positive_psychology_and_self_compassion',
            'section_xxv_cognitive_behavioural_therapy_cognitive_change_as_practice'],
    gloss: 'Harsh self-judgement following a setback.',
    patterns: [
      /\bshould have\b/i, /\bstupid\b/i, /\bidiot\b/i, /\bmessed (?:it )?up/i,
      /\bmy fault/i, /\bnot good enough/i, /\bfail(?:ed|ure|ing)/i,
      /\bkick(?:ing)? myself/i, /\bembarrass/i
    ]
  },
  {
    key: 'wants_to_settle',
    claims: ['present_moment', 'affect_labeling', 'vagal_tone'],
    depth: ['section_xxvii_mindfulness_mbsr_mbct_act_attention_as_cultivated_practice',
            'section_xxix_stoic_buddhist_and_contemplative_traditions_and_modern_devotional_teachers'],
    gloss: 'Explicitly seeking to settle, steady or centre.',
    patterns: [
      /\bsettle\b/i, /\bsteady\b/i, /\bcentre\b/i, /\bcenter\b/i, /\bground(?:ed)?\b/i,
      /\bcalm\b/i, /\bslow (?:down|it)/i, /\bbreathe\b/i, /\bpresent\b/i,
      /\bquiet (?:my|the) mind/i
    ]
  }
];

/**
 * Counterweight keys. Where a contested practice is reached, the
 * sceptical literature travels with it. Charter: where evidence is
 * contested, surface the sceptical counterweight.
 */
const COUNTERWEIGHT_FOR = {
  'section_xxvii_mindfulness_mbsr_mbct_act_attention_as_cultivated_practice':
    ['mindfulness_critique', 'mindfulness_adverse_events', 'mindfulness_heterogeneity'],
  'section_xxviii_somatic_and_embodied_traditions_the_body_knows':
    ['polyvagal_critique'],
  'section_xxxiii_reiki_and_energy_based_touch_practices':
    ['reiki_sceptical']
};

/**
 * bibliography.json ships `entries` as an array of objects carrying `id`
 * (and sometimes `ref`). server.js replaces it with an id-keyed object at
 * load time. Accept both, so the same code is correct in a test harness
 * reading the raw file and in the running server.
 */
function indexEntries(bibliography) {
  const e = bibliography && bibliography.entries;
  if (!e) return {};
  if (!Array.isArray(e)) return e;
  const out = {};
  for (const item of e) {
    const k = item && (item.id || item.ref);
    if (k) out[k] = item;
  }
  return out;
}

/**
 * Validate every claim key this module names against the loaded
 * bibliography. Returns the keys that do not resolve, so a caller can
 * log them. Nothing is silently dropped without being reported.
 */
function validateClaims(bibliography) {
  const cm = (bibliography && bibliography.claim_to_entries) || {};
  const missing = [];
  for (const s of SITUATIONS) {
    for (const k of s.claims.concat(s.depth)) {
      if (!cm[k] && missing.indexOf(k) === -1) missing.push(k);
    }
  }
  for (const list of Object.values(COUNTERWEIGHT_FOR)) {
    for (const k of list) {
      if (!cm[k] && missing.indexOf(k) === -1) missing.push(k);
    }
  }
  for (const k of FLOOR_CLAIMS) {
    if (!cm[k] && missing.indexOf(k) === -1) missing.push(k);
  }
  return missing;
}

/**
 * Select situations from what the person wrote.
 *
 * @param {string} text  what they wrote today, yesterday, and their threads,
 *                       concatenated by the caller
 * @param {number} max   how many situations to return (default 3)
 * @returns {Array} [{ key, claims, depth, gloss, hits }] ordered by match strength
 */
function selectSituations(input, max) {
  // Accept either a plain string (every match weighted 1) or the weighted
  // segments that situationTextFrom returns. A match in what the person
  // wrote today outranks a match in standing background context.
  const segs = Array.isArray(input)
    ? input
    : (String(input || '').trim() ? [{ text: String(input), weight: 1 }] : []);
  if (!segs.length) return [];
  const limit = typeof max === 'number' ? max : 3;
  const scored = [];
  for (const s of SITUATIONS) {
    let score = 0, hits = 0;
    for (const seg of segs) {
      const t = String(seg.text || '');
      const w = typeof seg.weight === 'number' ? seg.weight : 1;
      // A segment either evidences a situation or it does not. Counting
      // once per segment rather than once per pattern stops a
      // keyword-dense category from crowding out the person's actual state.
      let matched = false;
      for (const p of s.patterns) { if (p.test(t)) { matched = true; break; } }
      if (matched) { score += w; hits += 1; }
    }
    if (hits > 0) {
      scored.push({ key: s.key, claims: s.claims, depth: s.depth, gloss: s.gloss, hits: hits, score: score });
    }
  }
  scored.sort((a, b) => (b.score - a.score) || (b.hits - a.hits) || a.key.localeCompare(b.key));
  return scored.slice(0, limit);
}

/**
 * Resolve selected situations to bibliography entry ids.
 *
 * Topical claims first, then depth sections, then any counterweight the
 * depth sections require. Caps at `cap` ids (default 14) so the model is
 * not drowned.
 */
function resolveSituationRefs(bibliography, situations, cap) {
  const cm = (bibliography && bibliography.claim_to_entries) || {};
  // bibliography.json ships entries as an array; server.js normalises it to
  // an id-keyed object at load. Accept either shape so this module is
  // correct whether it is given the raw file or the normalised one.
  const entries = indexEntries(bibliography);
  const limit = typeof cap === 'number' ? cap : 14;
  const out = [];
  const seen = new Set();
  const push = (id) => {
    if (!id || seen.has(id)) return;
    if (!entries[id]) return;
    seen.add(id); out.push(id);
  };
  for (const s of situations) { for (const k of s.claims) for (const id of (cm[k] || [])) push(id); }
  for (const s of situations) { for (const k of s.depth)   for (const id of (cm[k] || [])) push(id); }
  for (const s of situations) {
    for (const k of s.depth) {
      for (const cwKey of (COUNTERWEIGHT_FOR[k] || [])) {
        for (const id of (cm[cwKey] || [])) push(id);
      }
    }
  }
  return out.slice(0, limit);
}

/**
 * Build the text the selector reads: today's intention, what was carried
 * from yesterday, and named threads.
 */
function situationTextFrom(sharedContext) {
  const c = sharedContext || {};
  const segs = [];
  const seen = new Set();
  const add = (text, weight) => {
    const t = String(text || '').trim();
    if (!t) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    segs.push({ text: t, weight: weight });
  };
  // Weights put what the person wrote today above standing background.
  // Field names follow buildSharedContext in reading-orchestrator.js.
  add(c.intention, 3);
  add(c.yesterdayThread, 2);
  add(c.yesterdayIntention, 2);
  for (const t of (Array.isArray(c.todaysThreads) ? c.todaysThreads : [])) {
    add(typeof t === 'string' ? t : (t && t.label), 2);
  }
  add(c.historySummary, 1);
  for (const t of (Array.isArray(c.namedThreads) ? c.namedThreads : [])) {
    add(typeof t === 'string' ? t : (t && t.label), 1);
  }
  for (const h of (Array.isArray(c.recentHistory) ? c.recentHistory : [])) {
    add(h && h.summary, 1);
  }
  if (typeof c.threads === 'string') add(c.threads, 1);
  // Standing context shapes register, not the day's situation. Lowest weight.
  add(c.profileContext, 0.5);
  return segs;
}

/**
 * General sources used when the person wrote something that no indexed
 * situation matched. The deterministic matcher is narrow on purpose, so
 * without this floor a real line such as "my mother is ill and I do not know
 * how to be with her" would get no practice literature at all. The model is
 * told the match failed and may say that nothing here speaks to it.
 */
const FLOOR_CLAIMS = ['present_moment', 'affect_labeling', 'stoic_appraisal',
                      'cognitive_appraisal', 'daily_reflection'];

/**
 * True when the person has given the section something of their own to work
 * from: a line written today, one carried from a previous day, or a thread
 * dated today. Standing profile context alone does not count. When this is
 * false the section is not composed at all.
 */
function hasPersonInput(sharedContext) {
  const c = sharedContext || {};
  if (c.intention && String(c.intention).trim()) return true;
  if (c.yesterdayThread && String(c.yesterdayThread).trim()) return true;
  if (c.yesterdayIntention && String(c.yesterdayIntention).trim()) return true;
  if (Array.isArray(c.todaysThreads) && c.todaysThreads.length) return true;
  return false;
}

/** Entry ids for the general floor, in claim order, capped. */
function resolveFloorRefs(bibliography, cap) {
  const cm = (bibliography && bibliography.claim_to_entries) || {};
  const entries = indexEntries(bibliography);
  const out = []; const seen = new Set();
  for (const k of FLOOR_CLAIMS) {
    for (const id of (cm[k] || [])) {
      if (!seen.has(id) && entries[id]) { seen.add(id); out.push(id); }
    }
  }
  return out.slice(0, typeof cap === 'number' ? cap : 10);
}

/** The gloss table, for the section prompt. */
function glossTable() {
  return SITUATIONS.map((s) => '  ' + s.key + ': ' + s.gloss).join('\n');
}

module.exports = {
  SITUATIONS,
  FLOOR_CLAIMS,
  hasPersonInput,
  resolveFloorRefs,
  indexEntries,
  COUNTERWEIGHT_FOR,
  validateClaims,
  selectSituations,
  resolveSituationRefs,
  situationTextFrom,
  glossTable
};
