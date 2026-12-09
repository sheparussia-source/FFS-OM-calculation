'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
global.window = {
  localStorage: { getItem: () => null, setItem() {} },
  indexedDB: { open() { throw new Error('no-idb'); } }
};
global.document = { getElementById: () => null };
require(path.join(root, 'js/presets.js'));
require(path.join(root, 'js/geometry.js'));
require(path.join(root, 'js/artwork.js'));
const F = window.FFS;

const failures = [];
function fail(check, input, expected, actual) {
  if (failures.length < 40) failures.push({ check, input, expected, actual });
  counts[check] = (counts[check] || 0) + 1;
}
const counts = { oracleMismatch: 0, pitchFalseError: 0, channelOkWhileOutside: 0, hostileNan: 0, profileNan: 0 };

function mulberry(seed) {
  let s = seed >>> 0;
  return function rnd() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pick(min, max, r) {
  const t = r();
  if (t < 0.08) return min;
  if (t < 0.16) return max;
  if (t < 0.4) return Math.round((min + (max - min) * r()) * 10) / 10;
  return Math.round(min + (max - min) * r());
}

function oracle(st) {
  const b3Net = st.t1InB3 ? Math.max(0, st.B3 - st.T1) : st.B3;
  const b4Eff = Math.max(0, st.B4);
  const sumB = st.T1 + b3Net + 2 * st.B2 + st.B1 + b4Eff + st.T2;
  const autoB4 = st.B - (st.T1 + b3Net + 2 * st.B2 + st.B1 + st.T2);
  const seamS1 = st.T1 + 2 * st.B1 + 2 * st.B2;
  const seamS3 = st.S3atS1 && st.S3off === 0 ? seamS1 : (st.S3off === 0 ? (st.T1 + b3Net + 2 * st.B2 + st.B1 + b4Eff) : seamS1 + st.S3off);
  return {
    sumB,
    autoB4,
    backOverlap: b3Net + st.B4 - st.B1,
    seamS1,
    seamS2: seamS1 + st.S2off,
    seamS3,
    film: Math.max(st.B, sumB, 1)
  };
}

function near(a, b) { return Math.abs(a - b) <= 1e-6; }

function randomState(rnd) {
  const T1 = pick(0, 150, rnd);
  const t1InB3 = rnd() < 0.5;
  const B3min = t1InB3 ? Math.min(1200, T1 + 10) : 10;
  const raw = {
    A: pick(150, 2500, rnd),
    B: pick(200, 3000, rnd),
    B1: pick(80, 1500, rnd),
    B2: pick(10, 600, rnd),
    T1, T2: pick(0, 150, rnd),
    t1InB3,
    B3: pick(B3min, 1200, rnd),
    B4: pick(0, 1200, rnd),
    autoB: false,
    autoB4: false,
    S1: rnd() < 0.85,
    S2: rnd() < 0.45,
    S3: rnd() < 0.55,
    S2off: pick(-400, 400, rnd),
    S3off: pick(-400, 400, rnd),
    S3atS1: false,
    mirror2d: rnd() < 0.5,
    productMode: 'one'
  };
  const mode = rnd();
  if (mode < 0.34) raw.autoB4 = true;
  else if (mode < 0.5) raw.autoB = true;
  if (rnd() < 0.05) raw.S3off = 0;
  if (rnd() < 0.04) { raw.S3off = 0; raw.S3atS1 = true; }
  return F.sanitizeState(raw);
}

function checkGeom(st, tag) {
  const g = F.getGeom(st);
  const o = oracle(st);
  const bad = !near(g.sumB, o.sumB) || !near(g.backOverlap, o.backOverlap) || !near(g.seamS1, o.seamS1)
    || !near(g.seamS2, o.seamS2) || !near(g.seamS3, o.seamS3) || !near(F.filmSpan(st, g), o.film);
  if (st.autoB4 && !near(st.B4, o.autoB4)) {
    fail('autoB4', tag, o.autoB4, st.B4);
    counts.oracleMismatch++;
  } else if (bad) {
    fail('oracle', tag, o, { sumB: g.sumB, seamS1: g.seamS1, seamS3: g.seamS3, back: g.backOverlap });
    counts.oracleMismatch++;
  }
  if (st.autoB && st.autoB4) fail('bothAuto', tag, false, true);
  if (st.S1 && st.S3) {
    const outside = g.seamS1 < 0 || g.seamS1 > st.B || g.seamS3 < 0 || g.seamS3 > st.B;
    const channel = F.describeChannel(st, g);
    if (outside && channel && channel.status === 'ok') {
      fail('channelOkWhileOutside', tag, 'err', channel.status);
      counts.channelOkWhileOutside++;
    }
  }
  for (const text of g.seamErrors) {
    if (!text.includes('выход')) fail('seamExitText', tag, 'выход', text);
  }
  const before = { s2: st.S2off, s3: st.S3off, seamS1: g.seamS1, seamS3: g.seamS3 };
  const pitch = F.seamPitchWarnings(st, g);
  if (pitch.some(row => row.status !== 'warn')) {
    fail('pitchFalseError', tag, 'warn', pitch.map(row => row.status).join(','));
    counts.pitchFalseError++;
  }
  if (st.S2off !== before.s2 || st.S3off !== before.s3 || g.seamS1 !== before.seamS1 || g.seamS3 !== before.seamS3) {
    fail('pitchMoved', tag, before, { s2: st.S2off, s3: st.S3off });
  }
  if (!st.S2 && pitch.some(row => row.label.includes('S2'))) fail('inactiveS2', tag, 'no S2', pitch);
  return g;
}

function runGeoms(seed, n, label) {
  const rnd = mulberry(seed);
  let checksum = 0;
  for (let i = 0; i < n; i++) {
    const st = randomState(rnd);
    const g = checkGeom(st, label + i);
    checksum = (checksum + Math.round(g.seamS1 * 10) + Math.round(g.sumB * 10)) >>> 0;
  }
  return checksum;
}

const SEED = 20261207;
const { inspectProfile, inputFlags } = require('./profile-diagnostics.cjs');
const checksum200000 = runGeoms(SEED, 200000, 'a');
const checksumRepeat = runGeoms(SEED, 2000, 'a2');
const checksumPrefix = runGeoms(SEED, 2000, 'a3');
if (checksumRepeat !== checksumPrefix) fail('seedRepeat', SEED, checksumPrefix, checksumRepeat);

const hostileRnd = mulberry(20261208);
const junk = ['', 'abc', 'нет', '1,2,3', '850/900', '--1', '1e309', null, undefined, '940,5', '1 000'];
for (let i = 0; i < 20000; i++) {
  const raw = F.cloneDefaultState();
  raw.A = junk[i % junk.length];
  raw.B = i % 5 === 0 ? -10 : (i % 5 === 1 ? 99999 : raw.B);
  raw.B2 = i % 9 === 0 ? '120,25' : raw.B2;
  raw.S3off = i % 4 === 0 ? '10' : raw.S3off;
  raw.cutExtPat = i % 6 === 0 ? 'нет' : (i % 6 === 1 ? '100x100' : '3x6');
  const st = F.sanitizeState(raw);
  const g = F.getGeom(st);
  const nums = [g.sumB, g.seamS1, g.seamS3, g.backOverlap, st.B, st.B4];
  if (nums.some(n => !Number.isFinite(n))) {
    fail('hostileNan', i, 'finite', nums);
    counts.hostileNan++;
  }
  if (st.autoB && st.autoB4) fail('hostileBothAuto', i, false, true);
}

const profileSeed = 20261209;
const profileRnd = mulberry(profileSeed);
const kinds = { gussetNotInFace: 0, valveWiderThanFace: 0, backGap: 0, webShorter: 0, wideLip: 0, other: 0, hits: 0, checked: 0 };
const otherExamples = [];
const checkpoints = [0.25, 0.5, 0.75, 1];
const detailedFolds = Array.from({ length: 2001 }, (_, step) => step / 2000);
const diagnosticCases = [];
for (let i = 0; i < 20000; i++) {
  const st = randomState(profileRnd);
  const g = F.getGeom(st);
  counts.profile = (counts.profile || 0) + 1;
  const p0 = F.evalProfile(0, 0.5, st, g);
  const p1 = F.evalProfile(g.filmSpan ? g.sumB : st.B, 1, st, g);
  if (!Number.isFinite(p0.x) || !Number.isFinite(p0.z) || !Number.isFinite(p1.x)) {
    fail('profileNan', i, 'finite', p0);
    counts.profileNan++;
  }
  if (i % 1 === 0) {
    kinds.checked++;
    let hit = false;
    for (const fold of checkpoints) {
      if (F.profileIntersection(st, g, fold)) { hit = true; break; }
    }
    if (!hit) {
      const crossings = inspectProfile(F, st, g, checkpoints);
      if (crossings.length) diagnosticCases.push({
        index: i, legacyTags: [], input: st, flags: inputFlags(F, st, g), crossings
      });
      continue;
    }
    kinds.hits++;
    const tags = [];
    if (st.B2 >= st.B1) tags.push('gussetNotInFace');
    if (st.B4 > st.B1) tags.push('valveWiderThanFace');
    if (g.backOverlap < -0.5) tags.push('backGap');
    if (st.B + 0.5 < g.sumB) tags.push('webShorter');
    if (st.T1 > 20) tags.push('wideLip');
    if (!tags.length) tags.push('other');
    for (const tag of tags) kinds[tag]++;
    diagnosticCases.push({
      index: i, legacyTags: tags, input: st, flags: inputFlags(F, st, g),
      crossings: inspectProfile(F, st, g, tags.includes('other') ? detailedFolds : checkpoints)
    });
    if (tags.includes('other') && otherExamples.length < 6) {
      otherExamples.push({ B: st.B, B1: st.B1, B2: st.B2, B3: st.B3, B4: st.B4, T1: st.T1, T2: st.T2, overlap: g.backOverlap, sumB: g.sumB });
    }
  }
}

const seamRnd = mulberry(20261210);
let seamChecks = 0;
for (let i = 0; i < 20000; i++) {
  const st = randomState(seamRnd);
  checkGeom(st, 'seam' + i);
  seamChecks++;
  const mirror = F.sanitizeState({ ...st, mirror2d: !st.mirror2d });
  const a = F.seamPitchWarnings(st).map(row => row.text).join('|');
  const b = F.seamPitchWarnings(mirror).map(row => row.text).join('|');
  if (a !== b) fail('mirrorPitch', i, a, b);
}

let polytex = 0;
for (const B1 of [190, 200, 210, 250, 260, 289, 290, 300, 320, 400]) {
  for (const B2 of [40, 120, 121, 200, 201, 290, 291]) {
    for (const plus of [0, 10]) {
      const st = F.sanitizeState({ ...F.cloneDefaultState(), B1, B2, B2tolP: plus, B2tolM: 0, autoB: false, autoB4: false });
      const row = F.evalPolytexTooling(st);
      const doubled = F.evalPolytexTooling(F.sanitizeState({ ...st, B2: Math.min(600, B2 * 2) }));
      if (B2 <= 120 && B2 * 2 > 120 && B1 >= 210 && B1 < 260 && row.text === doubled.text && plus === 0) {
        fail('polytexUsesDouble', { B1, B2 }, 'different class', row.text);
      }
      polytex++;
    }
  }
}

// Confirmed nozzle order from T1: S1 → S2 → S3.
const forward = F.sanitizeState({
  ...F.cloneDefaultState(),
  B: 1200, autoB: false, autoB4: false, B4: 400,
  S1: true, S2: true, S3: true, S2off: 35, S3off: 70
});
const forwardGeom = F.getGeom(forward);
const forwardRows = F.seamPitchWarnings(forward, forwardGeom);
if (forwardRows.length !== 0) fail('forwardOrder', '35/70', 0, forwardRows);
if (F.getGeom(forward).seamS3 !== forwardGeom.seamS3 || forward.S3off !== 70) fail('forwardMoved', 70, forward.S3off, '');
const reverse = F.sanitizeState({ ...forward, S2off: -35, S3off: -70 });
const reverseRows = F.seamPitchWarnings(reverse);
if (reverseRows.some(row => row.label.startsWith('Шаг'))) fail('reverseNominal', '-35/-70', 0, reverseRows);
const reverseOrder = reverseRows.find(row => row.label === 'Порядок швов');
if (!reverseOrder || reverseOrder.status !== 'warn') fail('reverseOrder', 'warn', reverseOrder && reverseOrder.status, reverseRows);

for (const bad of ['-3x6', '3.5x6', 'abc3x6', '3x6abc', '3x6.5', '3x-6']) {
  const parsed = F.parseMatrix(bad);
  if (parsed.ok || parsed.empty) fail('matrixWholeString', bad, 'format', parsed);
}
for (const good of ['3x6', '3X6', '3х6', '3Х6', '3×6', '3*6', '']) {
  const parsed = F.parseMatrix(good);
  if (!parsed.ok) fail('matrixKept', good, true, parsed);
}

let auditChecked = 0, auditOld = 0, auditGeometry = 0, auditPicture = 0;
{
  const rnd = mulberry(SEED);
  const folds = [0, 0.25, 0.5, 0.75, 1];
  for (let i = 0; i < 100000; i++) {
    const T1 = pick(0, 150, rnd);
    const t1InB3 = rnd() < 0.5;
    const B3min = t1InB3 ? Math.min(1200, T1 + 10) : 10;
    const raw = {
      A: pick(150, 2500, rnd), B: pick(200, 3000, rnd), B1: pick(80, 1500, rnd), B2: pick(10, 600, rnd),
      B2tolM: -pick(0, 30, rnd), B2tolP: pick(0, 30, rnd), T1, T2: pick(0, 150, rnd), t1InB3,
      B3: pick(B3min, 1200, rnd), B4: pick(0, 1200, rnd), autoB: false, autoB4: false,
      S1: rnd() < 0.85, S2: rnd() < 0.45, S3: rnd() < 0.55,
      S2off: pick(-400, 400, rnd), S3off: pick(-400, 400, rnd), S3atS1: false, mirror2d: rnd() < 0.5
    };
    const modeRoll = rnd();
    if (modeRoll < 0.34) raw.autoB4 = true;
    else if (modeRoll < 0.5) raw.autoB = true;
    if (rnd() < 0.05) { raw.S3off = 0; raw.S3atS1 = false; }
    if (rnd() < 0.04) { raw.S3off = 0; raw.S3atS1 = true; }
    if (rnd() < 0.03) raw.S3off = 70;
    if (rnd() < 0.03) raw.S2off = 35;
    const st = F.sanitizeState(raw);
    if (!(i % 20 === 0 && st.B2 < st.B1 && st.B4 >= 0 && st.B4 <= st.B1 + 50)) continue;
    auditChecked++;
    const g = F.getGeom(st);
    let old = false, geom = false;
    for (const fold of folds) {
      if (F.profileIntersection(st, g, fold)) old = true;
      const hit = F.profileSelfCrossing(st, g, fold);
      if (hit && hit.kind === 'geometry') geom = true;
    }
    if (old) auditOld++;
    if (geom) auditGeometry++;
    else if (old) auditPicture++;
  }
}
if (auditChecked !== 2221 || auditOld !== 114 || auditGeometry !== 75 || auditPicture !== 39) {
  fail('audit114', { auditChecked, auditOld, auditGeometry, auditPicture }, '2221/114/75/39', '');
}

for (const B of [880, 940, 1020, 1030, 1500]) {
  const st = F.sanitizeState({ ...F.cloneDefaultState(), B, autoB4: true, autoB: false });
  const g = F.getGeom(st);
  for (let i = 0; i <= 200; i++) {
    const hit = F.profileSelfCrossing(st, g, i / 200);
    if (hit && hit.kind === 'geometry') fail('productionWidth', B, null, i);
  }
  if (F.profileCrossingWarning(st, g)) fail('productionWarning', B, null, 'warn');
}

const profileControl = diagnosticCases.find(row => row.index === 12718);
if (!profileControl?.crossings.some(hit => hit.kind === 'geometry'
    && hit.segments.some(segment => segment.section === 'T2')
    && hit.segments.some(segment => segment.section === 'B1'))
    || !F.profileCrossingWarning(profileControl.input)) {
  fail('profileControl12718', 12718, 'B1/T2 crossing with current warning', profileControl?.crossings);
}

const summary = {
  seed: SEED,
  checksum200000,
  checksumPrefixMatch: checksumRepeat === checksumPrefix,
  geoms: 200000,
  hostile: 20000,
  profiles: 20000,
  seamChecks,
  polytex,
  audit114: { checked: auditChecked, oldHits: auditOld, geometry: auditGeometry, picture: auditPicture },
  reverseOrder: reverseOrder && reverseOrder.text,
  intersectionKinds: kinds,
  otherExamples,
  counts,
  failed: failures.length,
  failures
};
const outDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ffs-stress-'));
fs.writeFileSync(path.join(outDir, 'stress-summary.json'), JSON.stringify(summary, null, 2));
const csv = ['check,input,expected,actual'];
for (const row of failures) {
  csv.push([row.check, JSON.stringify(row.input), JSON.stringify(row.expected), JSON.stringify(row.actual)]
    .map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','));
}
fs.writeFileSync(path.join(outDir, 'FAILED_CASES_AFTER.csv'), csv.join('\n') + '\n');
const diagnosticKinds = Object.fromEntries(['geometry', 'webTail', 'pictureWithinPackage'].map(kind => [
  kind, diagnosticCases.filter(row => row.crossings.some(hit => hit.kind === kind)).length
]));
fs.writeFileSync(path.join(outDir, 'profile-diagnostics-v1.json'), JSON.stringify({
  version: 1, seed: profileSeed, checked: kinds.checked, checkpoints,
  legacyOtherStep: 1 / 2000, caseCounts: diagnosticKinds, cases: diagnosticCases
}, null, 2));
console.log(JSON.stringify({
  seed: SEED, checksum200000, prefixMatch: summary.checksumPrefixMatch,
  failed: failures.length, audit114: summary.audit114, kinds, counts, polytex, diagnosticKinds, outDir
}, null, 2));
if (failures.length) process.exitCode = 1;
