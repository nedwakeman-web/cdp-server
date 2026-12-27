const NUM = new Proxy({}, { get: () => ({ n: 'x', k: 'x' }) });
function threeLayerNumerology(){ return null; }
function reduce(n){
  while(n>9&&n!==11&&n!==22&&n!==33&&n!==44)
    n=String(n).split('').reduce((a,b)=>a+parseInt(b),0);
  return n;
}
function normaliseProfileFields(p) {
  if (!p || typeof p !== 'object') return p;
  const n = Object.assign({}, p);
  // The Vessel sends the birth date as "dob"; older clients send "birthDate" or
  // "birth_date". Accept all of them, otherwise the personal numerology and the
  // natal chart are silently computed from nothing.
  if (!n.birthDate && (n.dob || n.birth_date || n.dateOfBirth)) {
    n.birthDate = n.dob || n.birth_date || n.dateOfBirth;
  }
  if (!n.birthTime && (n.birth_time || n.timeOfBirth)) n.birthTime = n.birth_time || n.timeOfBirth;
  if (!n.birthTimezone && (n.birth_timezone || n.timezone || n.tz)) {
    n.birthTimezone = n.birth_timezone || n.timezone || n.tz;
  }
  if (n.birthDate && (!n.birthYear || !n.birthMonth || !n.birthDay)) {
    const m = String(n.birthDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      n.birthYear = n.birthYear || Number(m[1]);
      n.birthMonth = n.birthMonth || Number(m[2]);
      n.birthDay = n.birthDay || Number(m[3]);
    }
  }
  if (!n.birthLocation && n.birthPlace) n.birthLocation = n.birthPlace;
  if (!n.name && n.fullName) n.name = n.fullName;
  if (!n.relationships && n.keyPeople) n.relationships = n.keyPeople;
  if (!n.active_threads && n.projects) n.active_threads = n.projects;
  if (!n.intentions && n.currentIntentions) n.intentions = n.currentIntentions;
  return n;
}
function getNumerology(dateStr,bDay,bMonth,bYear){
  const[y,m,d]=dateStr.split('-').map(Number);
  const udRaw=m+d+String(y).split('').reduce((a,b)=>a+parseInt(b),0);
  const ud=reduce(udRaw);
  const mEn=reduce(m);
  const yRaw=String(y).split('').reduce((a,b)=>a+parseInt(b),0);
  const yEn=reduce(yRaw);
  let lp=null,py=null,pm=null,pd=null;
  if(bDay&&bMonth&&bYear){
    lp=reduce(bDay+bMonth+String(bYear).split('').reduce((a,b)=>a+parseInt(b),0));
    py=reduce(bDay+bMonth+yRaw);
    pm=reduce(py+m);
    pd=reduce(pm+d);
  }
  // Three energies: morning=Personal Day (or UD if no birth), afternoon=Personal Month (or mEn), evening=Personal Year (or yEn)
  const morningNum = pd||ud;
  const afternoonNum = pm||mEn;
  const eveningNum = py||yEn;
  const threeEnergies = {
    morning: { num: morningNum, name: NUM[morningNum]?.n||'', desc: NUM[morningNum]?.morning||NUM[morningNum]?.k||'', isMaster: [11,22,33,44].includes(morningNum) },
    afternoon: { num: afternoonNum, name: NUM[afternoonNum]?.n||'', desc: NUM[afternoonNum]?.afternoon||NUM[afternoonNum]?.k||'', isMaster: [11,22,33,44].includes(afternoonNum) },
    evening: { num: eveningNum, name: NUM[eveningNum]?.n||'', desc: NUM[eveningNum]?.evening||NUM[eveningNum]?.k||'', isMaster: [11,22,33,44].includes(eveningNum) },
  };
  const isMasterDay=[11,22,33,44].includes(ud);
  const isSpecialDay=[7,9].includes(ud); // 7=introspection, 9=completion, always noteworthy
  return{ud,udM:NUM[ud],mEn,mEnM:NUM[mEn],yEn,yEnM:NUM[yEn],
    lp,lpM:lp?NUM[lp]:null,py,pyM:py?NUM[py]:null,
    pm,pmM:pm?NUM[pm]:null,pd,pdM:pd?NUM[pd]:null,
    threeEnergies,isMasterDay,isSpecialDay,
    ud3: (() => {
      try { return threeLayerNumerology(dateStr); } catch(e) { return null; }
    })()
  };
}

const cases = [
  ['Vessel payload  (dob)',       { dob: '1958-06-15', birthTime: '16:23', name: 'T' }],
  ['legacy payload (birthDate)',  { birthDate: '1958-06-15', name: 'T' }],
  ['no birth data at all',        { name: 'T' }],
];
for (const [label, p] of cases) {
  const n = normaliseProfileFields(p);
  const num = getNumerology('2026-12-27', n.birthDay, n.birthMonth, n.birthYear);
  console.log('  %s -> ud=%s pd=%s pm=%s py=%s lp=%s  threeEnergies.morning=%s',
    label.padEnd(27), num.ud, num.pd, num.pm, num.py, num.lp, num.threeEnergies.morning.num);
}

// Regression guard: the key the Vessel sends must reach the numerology.
let fails = 0;
function assert(cond, msg) { if (!cond) { console.log('  FAIL: ' + msg); fails++; } }
const v = normaliseProfileFields({ dob: '1958-06-15', birthTime: '16:23', name: 'T' });
assert(v.birthDate === '1958-06-15', 'dob must map to birthDate');
assert(v.birthYear === 1958 && v.birthMonth === 6 && v.birthDay === 15, 'dob must yield Y/M/D');
const nv = getNumerology('2026-12-27', v.birthDay, v.birthMonth, v.birthYear);
assert(nv.pd === 7, 'Personal Day from a dob payload must be 7, got ' + nv.pd);
assert(nv.lp === 44, 'Life Path from a dob payload must be 44, got ' + nv.lp);
const l = normaliseProfileFields({ birthDate: '1958-06-15' });
assert(l.birthYear === 1958, 'legacy birthDate must still work');
const none = getNumerology('2026-12-27', null, null, null);
assert(none.pd === null, 'with no birth date, pd must stay null, not fall back to ud');
console.log(fails === 0 ? '\n  PASS: all 6 assertions' : '\n  ' + fails + ' FAILED');
process.exit(fails === 0 ? 0 : 1);
