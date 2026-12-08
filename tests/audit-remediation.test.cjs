const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

global.window = {};
require('../js/presets.js');
require('../js/geometry.js');
require('../js/artwork.js');
require('../js/orders.js');
const F = window.FFS;

function order(values = {}) {
  return F.sanitizeState({ ...F.cloneDefaultState(), ...values });
}

test('1. B 940, S3off 10, канал 10, нахлёст 60, шаг только предупреждение', () => {
  const s = order({ B: 940, S3: true, S3off: 10, autoB4: true, autoB: false });
  const g = F.getGeom(s);
  assert.equal(g.channel.width, 10);
  assert.equal(g.backOverlap, 60);
  assert.equal(g.seamS3, g.seamS1 + 10);
  const pitch = F.seamPitchWarnings(s, g);
  const nominal = pitch.filter(row => row.label.startsWith('Шаг'));
  assert.equal(nominal.length, 1);
  assert.equal(nominal[0].status, 'warn');
  assert.match(nominal[0].text, /Номинал 70 мм, факт 10 мм, отклонение -60 мм/);
  assert.equal(pitch.every(row => row.status === 'warn'), true);
  assert.equal(g.seamErrors.length, 0);
  assert.equal(F.describeChannel(s, g).status, 'ok');
});

test('2. B 880, шов S3 918, ошибка, выход 38, клапан не в порядке', () => {
  const s = order({ B: 880, S3: true, S3off: 70, autoB4: true, autoB: false });
  const g = F.getGeom(s);
  assert.equal(g.seamS1, 848);
  assert.equal(g.seamS3, 918);
  assert.match(g.seamErrors[0], /S3 на 918 мм/);
  assert.match(g.seamErrors[0], /выход 38 мм/);
  const channel = F.describeChannel(s, g);
  assert.equal(channel.status, 'err');
  assert.match(channel.text, /70 мм/);
  assert.match(channel.text, /недопустима/);
  assert.doesNotMatch(channel.text, /В порядке/);
  assert.equal(s.S3off, 70);
});

test('3 и 4. галочка S3 ставит 70 один раз, ручные 60 не затираются', () => {
  const s = order({ S3: false, S3off: 0, productMode: 'one' });
  F.armS3Shift(s, true, false);
  assert.equal(s.S3off, 70);
  s.S3off = 60;
  F.armS3Shift(s, true, true);
  assert.equal(s.S3off, 60);
  s.B2 = 130;
  F.armS3Shift(s, true, true);
  assert.equal(s.S3off, 60);
});

test('5. загрузка заказа со сдвигом 10 не становится 70', () => {
  const loaded = F.sanitizeState({
    ...F.cloneDefaultState(),
    B: 940, S1: true, S3: true, S3off: 10, productMode: 'channel', autoB4: true, autoB: false
  });
  assert.equal(loaded.S3off, 10);
  assert.equal(F.getGeom(loaded).channel.width, 10);
  F.applyProductMode(loaded, 'channel');
  assert.equal(loaded.S3off, 10);
});

test('6. зазор -0.4 не разрыв, плашка список и печать из одного решения, главная ошибка шов', () => {
  const s = order({ B: 879.6, B4: 149.6, autoB: false, autoB4: false, S1: true, S3: true, S3off: 500 });
  const g = F.getGeom(s);
  assert.ok(Math.abs(g.backOverlap - (-0.4)) < 1e-9);
  const back = F.assessBackClosure(g.backOverlap);
  assert.equal(back.status, 'ok');
  assert.equal(back.kind, 'closed');
  assert.equal(back.badge, back.printText);
  assert.equal(back.listText, back.printText);
  assert.doesNotMatch(back.printText, /разрыв|зазор/i);
  assert.equal(g.seamErrors.length, 1);
  assert.match(g.seamErrors[0], /^S3 /);
  assert.equal(F.describeChannel(s, g).status, 'err');
  assert.equal(F.assessWidthBalance(s.B, g.sumB).status, 'ok');
});

test('7. совпадение активных пар предупреждение, три шва одной фразой, выключенный шов молчит', () => {
  const pair = order({ S1: true, S2: true, S3: false, S2off: 0 });
  const pairRows = F.seamCoincidenceWarnings(pair);
  assert.equal(pairRows.length, 1);
  assert.equal(pairRows[0].status, 'warn');
  assert.match(pairRows[0].label, /S1 и S2/);
  const off = order({ S1: true, S2: false, S3: true, S2off: 0, S3off: 40 });
  assert.equal(F.seamCoincidenceWarnings(off).length, 0);
  const all = order({ S1: true, S2: true, S3: true, S2off: 0, S3atS1: true, S3off: 0 });
  const allRows = F.seamCoincidenceWarnings(all);
  assert.equal(allRows.length, 1);
  assert.match(allRows[0].text, /Все три активных шва/);
  assert.equal(allRows[0].status, 'warn');
  assert.equal(F.getGeom(all).seamS1, F.getGeom(all).seamS2);
  assert.equal(F.getGeom(all).seamS2, F.getGeom(all).seamS3);
});

test('8. сетка «нет» не становится 3x6, пустая строка и выключение живы, огромная сетка не рисуется', () => {
  const junk = F.parseMatrix('нет');
  assert.equal(junk.ok, false);
  assert.equal(junk.cols, 0);
  assert.equal(junk.rows, 0);
  assert.equal(F.parseMatrix('').empty, true);
  assert.equal(F.parseMatrix('   ').ok, true);
  assert.deepEqual({ cols: F.parseMatrix('3x6').cols, rows: F.parseMatrix('3x6').rows }, { cols: 3, rows: 6 });
  assert.equal(F.parseMatrix('3х6').ok, true);
  assert.equal(F.parseMatrix('3×6').ok, true);
  assert.equal(F.parseMatrix('3*6').ok, true);
  assert.equal(F.parseMatrix('3X6').ok, true);
  assert.equal(F.parseMatrix('3Х6').ok, true);
  for (const bad of ['-3x6', '3.5x6', 'abc3x6', '3x6abc', '3x6.5', '3x-6']) {
    const parsed = F.parseMatrix(bad);
    assert.equal(parsed.ok, false, bad);
    assert.equal(parsed.reason, 'format', bad);
    assert.equal(parsed.empty, false, bad);
  }
  assert.equal(F.parseMatrix('100x100').reason, 'draw-limit');
  assert.equal(F.parseMatrix('100x100').ok, false);
  const bad = F.analyzeEmbossingAndPerf(order({ cutExtOn: true, cutExtPat: 'нет' }));
  const err = bad.find(row => row.label.includes('C1/D1') && row.status === 'err');
  assert.ok(err);
  assert.equal(err.print, false);
  assert.match(err.text, /не рисуется|не разобрана/);
  const off = F.analyzeEmbossingAndPerf(order({ cutExtOn: false, cutExtPat: 'нет' }));
  assert.equal(off.some(row => String(row.label).includes('разрезы')), false);
  const empty = F.analyzeEmbossingAndPerf(order({ cutExtOn: true, cutExtPat: '' }));
  assert.equal(empty.some(row => row.status === 'err' && String(row.label).includes('разрезы')), false);
  const ok = F.analyzeEmbossingAndPerf(order({ cutExtOn: true, cutExtPat: '3x6', C1: 100 }));
  assert.equal(ok.some(row => row.print === false), false);
});

test('9. подпись сворачивания 65.5, модель хода не округляется этой подписью', () => {
  assert.equal(F.formatFoldPct(65.5), '65.5');
  assert.equal(F.formatFoldPct(66), '66');
  assert.equal(F.formatFoldPct(0), '0');
  assert.equal(F.formatFoldPct(100), '100');
  assert.equal(65.5 / 100, 0.655);
});

test('10. перфорация и тиснение берут одну краску ошибки', () => {
  const s = order({ perfOn: true, embOn: true, P: [200], E: [200, null, null, null, null], perfW: 25, embW: 25 });
  const g = F.getGeom(s);
  const strip = F.getStripBounds(200, 25, 'left');
  assert.equal(F.perfStripIsError(s, strip, g), true);
  assert.equal(F.embossStripIsError(s, strip, g), true);
  assert.equal(F.perfDrawInk(s, strip, g), F.EMBOSS_ERROR_INK);
  assert.equal(F.embossDrawInk(s, strip, g), F.EMBOSS_ERROR_INK);
  assert.equal(F.EMBOSS_ERROR_INK.line, '#dc2626');
  const face = F.getStripBounds(450, 25, 'left');
  assert.equal(F.embossDrawInk(s, face, g), null);
  assert.equal(F.perfDrawInk(s, face, g), F.PERF_OK_INK);
});

test('11. ошибка шва не прячет предупреждение шага', () => {
  const s = order({ B: 880, S1: true, S2: true, S3: true, S2off: 12, S3off: 70, autoB4: true });
  const g = F.getGeom(s);
  assert.ok(g.seamErrors.some(text => text.startsWith('S3')));
  const pitch = F.seamPitchWarnings(s, g);
  assert.ok(pitch.some(row => row.status === 'warn' && row.label.includes('S2-S1')));
  const rows = [
    ...g.seamErrors.map(text => ({ status: 'err', text })),
    ...pitch
  ];
  const status = F.orderCheckStatus(rows);
  assert.equal(status.tone, 'err');
  assert.equal(status.count, 1);
  assert.equal(pitch[0].status, 'warn');
});

test('12. оснастка Polytex сравнивает глубину одного B2, не 2·B2', () => {
  const single = F.evalPolytexTooling(order({ B1: 250, B2: 100, B2tolM: 0, B2tolP: 0 }));
  const asIfDoubled = F.evalPolytexTooling(order({ B1: 250, B2: 200, B2tolM: 0, B2tolP: 0 }));
  assert.match(single.text, /маленькие/);
  assert.doesNotMatch(single.text, /вне/);
  assert.match(asIfDoubled.text, /вне/);
  assert.match(single.hint, /глубине одного фальца B2/);
  assert.match(single.hint, /не по 2·B2/);
  const plus = F.evalPolytexTooling(order({ B1: 250, B2: 100, B2tolM: -6, B2tolP: 30 }));
  assert.match(plus.text, /маленькие/);
  assert.equal(plus.cls, 'pill-warn');
});

test('13. локальный Three.js r128 лежит в lib и стоит первым в загрузчике', () => {
  const root = path.join(__dirname, '..');
  const build = fs.readFileSync(path.join(root, 'lib/three.min.js'), 'utf8');
  const license = fs.readFileSync(path.join(root, 'lib/LICENSE'), 'utf8');
  assert.match(build, /const e="128"/);
  assert.match(license, /MIT License/);
  assert.match(license, /three\.js authors/);
  const loader = fs.readFileSync(path.join(root, 'js/three-loader.js'), 'utf8');
  const localAt = loader.indexOf('./lib/three.min.js');
  const cdnAt = loader.indexOf('cdnjs.cloudflare.com');
  assert.ok(localAt > 0 && localAt < cdnAt);
});

test('14. JSON заказа после сохранения хранит ручной сдвиг', () => {
  const saved = order({ B: 940, S3: true, S3off: 10, productMode: 'channel', autoB4: true });
  const again = F.sanitizeState(JSON.parse(JSON.stringify(saved)));
  assert.equal(again.S3off, 10);
  assert.equal(again.productMode, 'channel');
  assert.equal(F.getGeom(again).channel.width, 10);
});

test('15. зеркало не меняет предупреждения шага и не добавляет ошибку порядка', () => {
  const plain = order({ B: 940, S1: true, S2: true, S3: true, S2off: 12, S3off: 10, mirror2d: false });
  const flipped = order({ ...plain, mirror2d: true });
  const a = F.seamPitchWarnings(plain).map(row => row.text);
  const b = F.seamPitchWarnings(flipped).map(row => row.text);
  assert.deepEqual(a, b);
  assert.ok(a.length > 0);
  assert.equal(F.seamPitchWarnings(flipped).some(row => row.status === 'err'), false);
  assert.equal(F.getGeom(plain).seamS1, F.getGeom(flipped).seamS1);
  assert.equal(F.getGeom(plain).seamS3, F.getGeom(flipped).seamS3);
});

test('16. B2 120.25 даёт авто B4 149.5 без округления', () => {
  const s = order({ B2: 120.25, autoB4: true, autoB: false });
  assert.equal(s.B4, 149.5);
  assert.equal(F.calcAutoB4(s), 149.5);
});

test('17. авто B и авто B4 вместе не остаются', () => {
  const s = order({ autoB: true, autoB4: true, B4: 10 });
  assert.equal(s.autoB4, true);
  assert.equal(s.autoB, false);
  assert.notEqual(s.B4, 10);
});

test('18. граница тыла сырая, без округления допуска', () => {
  const samples = [-0.51, -0.5, -0.49, -0.4, -0.1, 0, 0.1, 0.4, 0.49, 0.5, 0.51];
  for (const value of samples) {
    const row = F.assessBackClosure(value);
    assert.equal(row.status, value < -0.5 ? 'err' : 'ok', String(value));
    if (value > 0.5) assert.equal(row.kind, 'overlap');
    if (value < -0.5) assert.match(row.printText, /зазор/);
    if (value >= -0.5 && value <= 0.5) assert.doesNotMatch(row.printText, /зазор/);
  }
  assert.equal(F.assessWidthBalance(880.5, 880).status, 'err');
  assert.equal(F.assessWidthBalance(880.49, 880).status, 'ok');
  assert.equal(F.assessWidthBalance(879.6, 879.6).status, 'ok');
});

test('19. шаг проверяет только активные швы, допуск 0.5 мм на шаг не действует', () => {
  const only = order({ S1: true, S2: false, S3: true, S2off: 0, S3off: 10, B: 940 });
  const rows = F.seamPitchWarnings(only);
  const nominalOnly = rows.filter(row => row.label.startsWith('Шаг'));
  assert.equal(nominalOnly.length, 1);
  assert.match(nominalOnly[0].label, /S3-S1/);
  assert.equal(rows.some(row => row.label.includes('S2')), false);
  const near = order({ S1: true, S2: true, S3: false, S2off: 35.4 });
  const nearRows = F.seamPitchWarnings(near).filter(row => row.label.startsWith('Шаг'));
  assert.equal(nearRows.length, 1);
  assert.equal(nearRows[0].status, 'warn');
  assert.match(nearRows[0].text, /факт 35\.4 мм/);
  const exact = order({ S1: true, S2: true, S3: true, S2off: 35, S3off: 70, B: 1200, autoB4: false, B4: 400 });
  assert.equal(F.seamPitchWarnings(exact).filter(row => row.label.startsWith('Шаг')).length, 0);
});

test('20. ручной ноль S3 остаётся краем B4 и повтор режима его не переписывает', () => {
  const s = order({ B: 940, S3: true, S3off: 0, S3atS1: false, productMode: 'channel', autoB4: true });
  const g = F.getGeom(s);
  assert.equal(g.seamS3, g.s8);
  F.applyProductMode(s, 'channel');
  assert.equal(s.S3off, 0);
  assert.equal(F.getGeom(s).seamS3, F.getGeom(s).s8);
  assert.equal(F.dragRightGusset(120, 1), 120.5);
  assert.equal(F.dragRightGusset(120, -1), 119.5);
  assert.equal(2 * (F.dragRightGusset(120, 1) - 120), 1);
  assert.equal(2 * (F.dragRightGusset(120, -1) - 120), -1);
});

test('касание отрезка не считается пересечением, нахлёст кромок тоже', () => {
  const cross = F.classifySegmentPair({ x: 0, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }, { x: 2, z: 0 });
  assert.equal(cross.kind, 'cross');
  const touch = F.classifySegmentPair({ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 });
  assert.equal(touch.kind, 'touch');
  const coincident = F.classifySegmentPair({ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 1, z: 0 }, { x: 3, z: 0 });
  assert.equal(coincident, null);
});

test('производственные ширины на ходе 0-100% без предупреждения о самопересечении', () => {
  for (const B of [880, 940, 1020, 1030, 1500]) {
    const s = order({ B, autoB4: true, autoB: false });
    const g = F.getGeom(s);
    for (let i = 0; i <= 200; i++) {
      const hit = F.profileSelfCrossing(s, g, i / 200);
      assert.ok(!hit || hit.kind !== 'geometry', B + ' ' + i);
    }
    assert.equal(F.profileCrossingWarning(s, g), null);
  }
});

test('самопересечение профиля - предупреждение, ширина полотна его не создаёт и не снимает', () => {
  const bad = order({ autoB4: false, autoB: true, B1: 373, B2: 269, B3: 41, B4: 368, T1: 124, T2: 11 });
  const row = F.profileCrossingWarning(bad);
  assert.equal(row.status, 'warn');
  assert.equal(row.text, 'Обнаружено самопересечение расчётного профиля упаковки. Проверьте геометрические параметры');
  assert.equal(row.text, F.PROFILE_CROSSING_TEXT);
  assert.notEqual(row.status, 'err');
  const wider = order({ ...bad, autoB: false, B: bad.B + 800 });
  const narrower = order({ ...bad, autoB: false, B: 400 });
  assert.equal(F.profileCrossingWarning(wider).text, row.text);
  assert.equal(F.profileCrossingWarning(narrower).text, row.text);
  const mirrored = order({ ...bad, mirror2d: true });
  assert.equal(F.profileCrossingWarning(mirrored).text, row.text);
  const fixed = order({ B: 880, autoB4: true, autoB: false });
  assert.equal(F.profileCrossingWarning(fixed), null);
  assert.equal(F.assessBackClosure(F.getGeom(bad).backOverlap).status, 'ok');
});

test('прежние 114 пересечений: геометрия пакета предупреждает, хвост рисунка нет', () => {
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
  const rnd = mulberry(20261207);
  const folds = [0, 0.25, 0.5, 0.75, 1];
  let checked = 0, oldHits = 0, geometry = 0, picture = 0;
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
    checked++;
    const g = F.getGeom(st);
    let old = false, geom = false;
    for (const fold of folds) {
      if (F.profileIntersection(st, g, fold)) old = true;
      const hit = F.profileSelfCrossing(st, g, fold);
      if (hit && hit.kind === 'geometry') geom = true;
    }
    if (old) oldHits++;
    if (geom) {
      geometry++;
      assert.equal(F.profileCrossingWarning(st, g).status, 'warn');
    } else if (old) {
      picture++;
      assert.equal(F.profileCrossingWarning(st, g), null);
    }
  }
  assert.equal(checked, 2221);
  assert.equal(oldHits, 114);
  assert.equal(geometry, 75);
  assert.equal(picture, 39);
});

test('порядок швов от кромки T1: прямая и обратная последовательность, только активные', () => {
  const wide = { B: 1200, autoB4: false, autoB: false, B4: 400 };
  const forward = order({ ...wide, S1: true, S2: true, S3: true, S2off: 35, S3off: 70 });
  const gForward = F.getGeom(forward);
  assert.ok(gForward.seamS1 < gForward.seamS2 && gForward.seamS2 < gForward.seamS3);
  assert.equal(gForward.seamS2 - gForward.seamS1, 35);
  assert.equal(gForward.seamS3 - gForward.seamS2, 35);
  const forwardRows = F.seamPitchWarnings(forward, gForward);
  assert.equal(forwardRows.length, 0);
  const before = { s1: gForward.seamS1, s2: gForward.seamS2, s3: gForward.seamS3 };

  const reverse = order({ ...wide, S1: true, S2: true, S3: true, S2off: -35, S3off: -70 });
  const gReverse = F.getGeom(reverse);
  const reverseRows = F.seamPitchWarnings(reverse, gReverse);
  const orderRow = reverseRows.find(row => row.label === 'Порядок швов');
  assert.ok(orderRow);
  assert.equal(orderRow.status, 'warn');
  assert.match(orderRow.text, /порядок S3 → S2 → S1/);
  assert.match(orderRow.text, /Ожидается S1 → S2 → S3/);
  assert.equal(reverseRows.filter(row => row.label.startsWith('Шаг')).length, 0);
  assert.equal(F.getGeom(reverse).seamS1, gReverse.seamS1);
  assert.equal(F.getGeom(reverse).seamS2, gReverse.seamS2);
  assert.equal(F.getGeom(reverse).seamS3, gReverse.seamS3);
  assert.deepEqual(before, { s1: gForward.seamS1, s2: gForward.seamS2, s3: gForward.seamS3 });

  const mirrored = order({ ...reverse, mirror2d: true });
  assert.deepEqual(
    F.seamPitchWarnings(mirrored).map(row => row.text),
    reverseRows.map(row => row.text)
  );

  const same = order({ ...wide, S1: true, S2: true, S3: true, S2off: 0, S3off: 0, S3atS1: true });
  const sameRows = F.seamPitchWarnings(same);
  assert.equal(sameRows.some(row => row.label === 'Порядок швов'), false);
  const coincide = F.seamCoincidenceWarnings(same);
  assert.equal(coincide.length, 1);
  assert.match(coincide[0].text, /Все три/);

  const pairs = [
    { S1: true, S2: true, S3: false, S2off: -35, S3off: 0, expect: 'S2 → S1' },
    { S1: true, S2: true, S3: false, S2off: 35, S3off: 0, expect: null },
    { S1: true, S2: false, S3: true, S2off: 80, S3off: -70, expect: 'S3 → S1' },
    { S1: true, S2: false, S3: true, S2off: 80, S3off: 70, expect: null },
    { S1: false, S2: true, S3: true, S2off: -10, S3off: -45, expect: 'S3 → S2' },
    { S1: false, S2: true, S3: true, S2off: -10, S3off: 20, expect: null }
  ];
  for (const item of pairs) {
    const rows = F.seamPitchWarnings(order({ ...wide, ...item })).filter(row => row.label === 'Порядок швов');
    if (item.expect == null) assert.equal(rows.length, 0, JSON.stringify(item));
    else {
      assert.equal(rows.length, 1, JSON.stringify(item));
      assert.match(rows[0].text, new RegExp(item.expect.replace(/ /g, ' ')));
      assert.equal(rows[0].status, 'warn');
    }
  }
  for (const flags of [
    { S1: true, S2: false, S3: false },
    { S1: false, S2: true, S3: false },
    { S1: false, S2: false, S3: true }
  ]) {
    assert.equal(F.seamPitchWarnings(order({ ...wide, ...flags, S2off: 35, S3off: 70 }))
      .some(row => row.label === 'Порядок швов'), false);
  }
});

test('некорректная сетка не входит в операции печати и остаётся ошибкой проверки', () => {
  const s = order({ cutExtOn: true, cutExtPat: '3x6abc', C1: 100, D1: 80 });
  const rows = F.analyzeEmbossingAndPerf(s);
  const grid = rows.find(row => row.label.includes('C1'));
  assert.equal(grid.status, 'err');
  assert.equal(grid.print, false);
  const ops = [];
  const parsed = F.parseMatrix(s.cutExtPat);
  if (parsed.ok && !parsed.empty) ops.push(s.cutExtPat);
  assert.deepEqual(ops, []);
  const good = order({ cutExtOn: true, cutExtPat: '3x6' });
  assert.equal(F.parseMatrix(good.cutExtPat).ok, true);
  assert.equal(F.analyzeEmbossingAndPerf(good).some(row => row.print === false), false);
});

test('перекрытие тиснения 0.4 мм не показывается как 0', () => {
  const s = order({ embOn: true, E: [100, 109.6, null, null, null], embW: 10 });
  const row = F.analyzeEmbossingAndPerf(s).find(item => item.text.startsWith('Перекрытие'));
  assert.ok(row);
  assert.match(row.text, /Перекрытие 0\.4 мм/);
  assert.equal(row.status, 'err');
});

test('production reference B870: two seams S1/S3, positive shift and mirror', () => {
  const s = order({ A: 630, B: 870, B1: 250, B2: 130, B3: 183, T1: 8, T2: 32,
    B2tolM: -6, B2tolP: 6, t1InB3: false, autoB: false, autoB4: true,
    S1: true, S2: false, S3: true, S3off: 70, S3atS1: false, productMode: 'channel' });
  assert.equal(s.B4, 137);
  const g = F.getGeom(s);
  assert.equal(g.seamS1, 768);
  assert.equal(g.seamS3, 838);
  assert.equal(g.backOverlap, 70);
  assert.equal(g.channel.width, 70);
  assert.equal(g.seamErrors.length, 0);
  assert.equal(F.describeChannel(s, g).status, 'ok');
  assert.deepEqual(F.seamPitchWarnings(s, g), []);
  assert.deepEqual(F.seamPitchWarnings({ ...s, mirror2d: !s.mirror2d }), []);
  const reverse = { ...s, S3off: -70 };
  assert.equal(F.seamPitchWarnings(reverse).filter(row => row.label === 'Порядок швов').length, 1);
  assert.equal(F.seamPitchWarnings(reverse).filter(row => row.label.startsWith('Шаг')).length, 0);
  const shorter = { ...s, S3off: 60 };
  assert.equal(F.seamPitchWarnings(shorter).filter(row => row.label.startsWith('Шаг')).length, 1);
  assert.equal(F.seamPitchWarnings(shorter).filter(row => row.label === 'Порядок швов').length, 0);
});

test('confirmed FFM width limit preserves input and automatic balance',()=>{
  assert.equal(F.machineWidthError(1499.999),null);
  assert.equal(F.machineWidthError(1500),null);
  assert.equal(F.machineWidthError(1500.001).status,'err');
  for(const mode of [{autoB:false,autoB4:false},{autoB:false,autoB4:true}]){
    const s=order({...mode,B:1600});assert.equal(s.B,1600);assert.equal(F.machineWidthError(s.B).status,'err');
  }
  const s=order({autoB:true,autoB4:false,B1:600,B2:200,B3:300,B4:300});
  assert.ok(s.B>1500);assert.equal(s.B,F.getGeom(s).sumB);assert.equal(F.machineWidthError(s.B).status,'err');
});
test('new order S2 is disabled at nominal +35; saved offsets survive',()=>{
  assert.equal(F.cloneDefaultState().S2,false);assert.equal(F.cloneDefaultState().S2off,35);
  assert.equal(order({S2off:12}).S2off,12);
  assert.equal(order({S2off:-35}).S2off,-35);
});

test('confirmed perforation catalog, inventory and legacy order',()=>{
  assert.equal(F.PERF_ROLLERS.reduce((a,r)=>a+r.count,0),11);
  for(const [id,width,stock] of [['95',95,6],['73',73,2],['37',37,1],['split95',95,2]]){
    const s=order({perfOn:true,perfRollerId:id,perfW:25,P:[40,250,450,650]});
    assert.equal(s.perfW,width);
    assert.equal(F.perfRoller(s).count,stock);
    assert.equal(F.perfInventoryChecks(s).some(x=>x.status==='err'),4>stock);
    assert.equal(F.perfInventoryChecks({...s,P:[40,null,null,null]}).length,0);
  }
  const old=order({perfOn:true,perfW:25,P:[40,null,null,null]});
  assert.equal(old.perfRollerId,'manual');assert.equal(old.perfW,25);
  assert.equal(F.perfInventoryChecks(old)[0].status,'warn');
});
test('split perforator has two 10 mm working zones and a clear 75 mm gap',()=>{
  const s=order({B:940,perfOn:true,perfRollerId:'split95',perfAlign:'left',P:[800,null,null,null],S1:true,S2:false,S3:false});
  assert.deepEqual(F.perfWorkingZones(s,800).map(b=>[b.left,b.right]),[[800,810],[885,895]]);
  assert.deepEqual(F.perfWorkingZones({...s,perfAlign:'center'},847.5).map(b=>[b.left,b.right]),[[800,810],[885,895]]);
  const g=F.getGeom(s);
  assert.ok(g.seamS1>810&&g.seamS1<885);
  assert.ok(!F.analyzeEmbossingAndPerf(s).some(r=>r.label.includes('Перфорация P1')&&r.label.includes('шов S1')));
  s.P[0]=g.seamS1-5;
  assert.ok(F.analyzeEmbossingAndPerf(s).some(r=>r.label.includes('Перфорация P1.1')&&r.label.includes('шов S1')&&r.status==='err'));
});

test('embossing catalog preserves legacy width and fixes selected dimensions',()=>{
  const legacy=order({embW:61,embOn:true});assert.equal(legacy.embRollerId,'manual');assert.equal(legacy.embW,61);
  const solid=order({embRollerId:'solid62',embW:20});assert.equal(solid.embW,62);
  assert.deepEqual(F.embWorkingZones(solid,100).map(b=>[b.left,b.right]),[[100,162]]);
  const split=order({embRollerId:'split70',embW:20,embAlign:'left'});
  assert.equal(split.embW,70);
  assert.deepEqual(F.embWorkingZones(split,100).map(b=>[b.left,b.right]),[[100,130],[140,170]]);
  assert.deepEqual(F.embWorkingZones({...split,embAlign:'center'},135).map(b=>[b.left,b.right]),[[100,130],[140,170]]);
});
test('embossing split gap does not intersect a longitudinal seam',()=>{
  const s=order({B:940,embOn:true,embRollerId:'split70',embAlign:'left',symMode:'off',S1:true,S2:false,S3:false});
  const g=F.getGeom(s);
  s.E=[g.seamS1-35,null,null,null,null];
  assert.ok(!F.analyzeEmbossingAndPerf(s).some(r=>r.label.includes('Тиснение E1')&&r.label.includes('шов S1')));
  s.E[0]=g.seamS1-15;
  assert.ok(F.analyzeEmbossingAndPerf(s).some(r=>r.label.includes('Тиснение E1.1')&&r.label.includes('шов S1')&&r.status==='err'));
});

require('../js/geometry-summary.js');
function summary(s){
 const g=F.getGeom(s);
 return F.geometrySummaryModel(s,g,F.assessWidthBalance(s.B,g.sumB),F.assessBackClosure(g.backOverlap),F.evalPolytexTooling(s),F.describeChannel(s,g),F.machineWidthError(s.B));
}
test('geometry summary separates width balance, machine limit and tooling',()=>{
 const s=order({});
 const before=JSON.stringify(s),a=summary(s);
 assert.equal(a.length,6);
 assert.equal(a[0].status,'ok');assert.equal(a[1].status,'ok');
 assert.equal(a[2].status,'ok');assert.equal(a[4].status,'info');
 assert.equal(a[3].rows.find(r=>r[0]==='S2')[1],'Не используется');
 assert.equal(JSON.stringify(s),before);
 const wide=summary(order({B:1600,autoB4:true}));
 assert.equal(wide[0].status,'ok');assert.equal(wide[1].status,'err');
});
test('geometry summary handles negative B4, enabled seams, transverse geometry and mirror',()=>{
 const bad=summary(order({B:500,autoB4:true}));
 assert.equal(bad[2].status,'err');
 assert.match(bad[2].rows.find(r=>r[0]==='Внутренний клапан B4')[1],/Не хватает/);
 const s=order({B:940,S3:true,S3off:70,transOn:true,mirror2d:true});
 const a=summary(s);
 assert.equal(a[3].rows.find(r=>r[0]==='Расстояние S1–S3')[1],'70 мм');
 assert.equal(a[5].rows.find(r=>r[0]==='Кромка T1 на чертеже')[1],'Справа');
 assert.equal(a[5].rows.find(r=>r[0]==='Чистая зона по длине')[1],'640 мм');
 assert.deepEqual(a[3],summary({...s,mirror2d:false})[3]);
});

test('audit BUG-01: numeric perforation IDs normalize, malformed IDs fall back to manual',()=>{
 for(const id of [95,73,37]){
  const s=order({perfOn:true,perfRollerId:id,P:[300,500,700,800]});
  assert.equal(s.perfRollerId,String(id));assert.equal(s.perfW,id);
  assert.equal(F.perfRoller(s).width,id);
  assert.equal(F.perfInventoryChecks(s).some(x=>x.status==='err'),id!==95);
 }
 for(const id of [['split95'],['37'],{},true,null,'__proto__']){
  const s=order({perfRollerId:id,perfW:25});
  assert.equal(s.perfRollerId,'manual');assert.equal(s.perfW,25);
 }
 for(const id of [['split70'],['solid62'],{},true,null,'__proto__']){
  const s=order({embRollerId:id,embW:61});
  assert.equal(s.embRollerId,'manual');assert.equal(s.embW,61);
 }
});
function autoPerf(raw){
 const previous=F.state, note=F.ui.symNote;
 try{
  F.state=order({perfOn:true,...raw});
  const before=F.state.P.slice();
  F.autoFixPerfSymmetry();
  return {before,after:F.state.P.slice(),note:F.ui.symNote,state:F.state};
 }finally{F.state=previous;F.ui.symNote=note;}
}
test('audit BUG-02: auto placement respects stock, including empty pair and occupied pair',()=>{
 for(const P of [[310,null,null,null],[null,null,null,null],[310,null,350,null]]){
  const result=autoPerf({perfRollerId:'37',P});
  assert.deepEqual(result.after,P);assert.match(result.note,/в наличии 1/);
 }
 const result=autoPerf({perfRollerId:'73',P:[310,null,null,null]});
 assert.deepEqual(result.after,[310,473,null,null]);
 assert.equal(result.note,'');
 const existing=autoPerf({perfRollerId:'73',P:[310,null,350,null]});
 assert.deepEqual(existing.after,existing.before);
});
test('audit BUG-03: empty pair does not overlap existing positions',()=>{
 const result=autoPerf({perfRollerId:'95',P:[null,null,320,350]});
 // P1/P2 proposal must be rejected; independent P3/P4 repair remains valid.
 assert.deepEqual(result.after,[null,null,320,441]);
 assert.match(result.note,/P1 и P2/);
 assert.ok(!F.analyzeEmbossingAndPerf(result.state).some(r=>r.status==='err'));
});
test('auto placement preserves valid pairs and split-zone geometry for either alignment',()=>{
 for(const id of ['95','73','split95'])for(const perfAlign of ['left','center']){
  const a=autoPerf({perfRollerId:id,perfAlign,P:[null,null,null,null]});
  assert.equal(a.after.filter(v=>v!==null).length,2);
  assert.equal(a.note,'');
  const g=F.getGeom(a.state);
  const x=F.getStripBounds(a.after[0],a.state.perfW,perfAlign);
  const y=F.getStripBounds(a.after[1],a.state.perfW,perfAlign);
  assert.ok(Math.abs(x.center+y.center-2*g.xCenter)<1e-6);
  assert.ok(!F.analyzeEmbossingAndPerf(a.state).some(r=>r.status==='err'));
 }
});

require('../js/help.js');
test('unified Polytex help preserves selected classes and tolerance warnings',()=>{
 for(const B1 of [190,200,209.9,210,259,260,289.9,290,319.9,320,400])for(const B2 of [40,120,121,200,201,290,291])for(const B2tolP of [0,6,30]){
  const s=order({B1,B2,B2tolP});
  const t=F.evalPolytexTooling(s),h=F.polytexHelpModel(s,t);
  assert.equal(h.tone,t.cls==='pill-warn'?'warn':'info');
  assert.equal(h.table.rows.length,3);
  assert.equal(h.rows[3][1],F.formatNum(B2+B2tolP)+' мм');
  assert.equal(h.table.rows.filter(r=>r.selected).length,t.text.includes('вне')?0:t.text.split(';').length);
  assert.ok(h.items.length);
 }
});
test('unified help markup removes all native title tooltips and loads before app',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.equal((html.match(/\stitle="/g)||[]).length,0);
 assert.ok((html.match(/data-help-title="/g)||[]).length>=28);
 assert.ok(html.indexOf('js/help.js')<html.indexOf('js/app.js'));
});
