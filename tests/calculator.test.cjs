const { test } = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../js/presets.js');
require('../js/geometry.js');
require('../js/artwork.js');
const F = window.FFS;
function order(values = {}) {
  return F.sanitizeState({ ...F.cloneDefaultState(), ...values });
}

function importFixture(t) {
  const artwork = { name: 'original.png', src: 'data:image/png;base64,AAAA' };
  const original = {
    id: 'existing',
    name: 'Original',
    updatedAt: '2026-01-01T00:00:00.000Z',
    data: order({ B: 880 }),
    artwork
  };
  const replacement = {
    name: ' original ',
    data: { B: 940 },
    updatedAt: '2026-02-01T00:00:00.000Z',
    artwork: { name: 'replacement.png', src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTnsAAAAASUVORK5CYII=' }
  };
  const newOrder = { name: 'New', data: { B: 1020 } };
  const writes = [];
  const savedPresets = F.savedPresets;
  const localStorage = window.localStorage;
  F.savedPresets = [original];
  window.localStorage = {
    setItem: (key, value) => writes.push({ key, value })
  };
  t.after(() => {
    F.savedPresets = savedPresets;
    window.localStorage = localStorage;
  });
  return { original, replacement, newOrder, writes };
}

test('cancelling a conflicting import keeps the full batch and storage untouched', async t => {
  const { original, replacement, newOrder, writes } = importFixture(t);
  const before = structuredClone(original);
  const json = JSON.stringify({ presets: [newOrder, replacement] });
  const confirm = t.mock.fn(names => {
    assert.deepEqual(names, ['Original']);
    assert.deepEqual(F.savedPresets, [before]);
    assert.equal(writes.length, 0);
    return false;
  });
  assert.deepEqual(await F.importPresetsFromJSON(json, confirm), {
    added: 0, updated: 0, cancelled: true
  });
  assert.equal(confirm.mock.callCount(), 1);
  assert.deepEqual(F.savedPresets, [before]);
  assert.equal(F.savedPresets[0], original);
  assert.equal(writes.length, 0);
  assert.equal((await F.importPresetsFromJSON(json)).cancelled, true);
  assert.deepEqual(F.savedPresets, [before]);
  assert.equal(writes.length, 0);
});

test('confirming a conflicting import updates the same order ID and saves the batch', async t => {
  const { original, replacement, newOrder, writes } = importFixture(t);
  const confirm = t.mock.fn(() => true);
  const result = await F.importPresetsFromJSON(JSON.stringify([replacement, newOrder]), confirm);
  assert.deepEqual(result, { added: 1, updated: 1, stored: true });
  assert.equal(confirm.mock.callCount(), 1);
  assert.equal(F.savedPresets[0], original);
  assert.equal(original.id, 'existing');
  assert.equal(original.data.B, 940);
  assert.deepEqual(original.artwork, replacement.artwork);
  assert.equal(original.updatedAt, replacement.updatedAt);
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(writes[0].value), F.savedPresets);
});

test('importing a new order does not request overwrite confirmation', async t => {
  const { newOrder, writes } = importFixture(t);
  const confirm = t.mock.fn(() => false);
  const result = await F.importPresetsFromJSON(JSON.stringify(newOrder), confirm);
  assert.deepEqual(result, { added: 1, updated: 0, stored: true });
  assert.equal(confirm.mock.callCount(), 0);
  assert.equal(writes.length, 1);
});

test('duplicate names reject the entire batch before confirming or writing saved orders', async t => {
  const { original, replacement, newOrder, writes } = importFixture(t);
  const before = structuredClone(original);
  const confirm = t.mock.fn(() => true);
  const json = JSON.stringify({ presets: [
    newOrder, replacement, { name: 'ORIGINAL', data: { B: 950 } },
    { name: ' new ', data: { B: 1030 } }, { name: 'NEW', data: { B: 1040 } }
  ] });
  assert.deepEqual(await F.importPresetsFromJSON(json, confirm), {
    added: 0, updated: 0, cancelled: true, duplicateNames: ['original', 'New']
  });
  assert.equal(confirm.mock.callCount(), 0);
  assert.deepEqual(F.savedPresets, [before]);
  assert.equal(F.savedPresets[0], original);
  assert.equal(writes.length, 0);
});

test('names that collide after truncation or trimming the truncation boundary are rejected', async t => {
  const { writes } = importFixture(t);
  const full = 'X'.repeat(80);
  const shorter = 'Y'.repeat(79);
  const json = JSON.stringify([
    { name: full + '1' }, { name: ' ' + full.toLowerCase() + '2 ' },
    { name: shorter + ' suffix' }, { name: shorter.toLowerCase() }
  ]);
  const result = await F.importPresetsFromJSON(json);
  assert.deepEqual(result.duplicateNames, [full, shorter]);
  assert.equal(result.cancelled, true);
  assert.equal(F.savedPresets.length, 1);
  assert.equal(writes.length, 0);
});

test('distinct names near the 80-character limit import as separate orders', async t => {
  const { writes } = importFixture(t);
  const prefix = 'X'.repeat(79);
  const result = await F.importPresetsFromJSON(JSON.stringify([
    { name: prefix + '1 extra', data: { B: 940 } },
    { name: prefix + '2 extra', data: { B: 950 } }
  ]));
  assert.deepEqual(result, { added: 2, updated: 0, stored: true });
  assert.equal(F.findPresetByName(prefix + '1').data.B, 940);
  assert.equal(F.findPresetByName(prefix + '2').data.B, 950);
  assert.equal(writes.length, 1);
});

test('validate complete locale numbers', () => {
  for (const raw of ['1 234,5', '1,234.5', '1.234,5']) assert.equal(F.parseLocaleNumber(raw), 1234.5);
  for (const raw of ['850/900', '750,5,9', '45x', '1 2']) assert.ok(Number.isNaN(F.parseLocaleNumber(raw)));
});

test('shifts place the seams and 35 mm is not a placement constant', () => {
  assert.equal(F.LONGITUDINAL_SEAM_PITCH, undefined);
  const s = order({ S2: true, S2off: 0, S3: true, S3off: 0 });
  const g = F.getGeom(s);
  assert.equal(g.seamS3, g.s8);
  assert.equal(g.seamS2, g.seamS1 + s.S2off);
  assert.notEqual(g.channel.width, 70);
});

test('two-seam mode sets the 70 mm air valve and one seam clears S2 and S3', () => {
  const start = order({ B: 940, S3off: 10, S2: true, S2off: 18, mirror2d: true, autoB: false, autoB4: true });
  const channel = F.applyProductMode(start, 'channel');
  assert.equal(channel.productMode, 'channel');
  assert.equal(channel.S1, true);
  assert.equal(channel.S2, false);
  assert.equal(channel.S3, true);
  assert.equal(channel.S3off, 70);
  assert.equal(channel.B, 940);
  assert.equal(channel.autoB, false);
  assert.equal(channel.autoB4, true);
  assert.equal(channel.mirror2d, true);
  assert.equal(F.LONGITUDINAL_SEAM_PITCH, undefined);
  const g = F.getGeom(channel);
  assert.equal(g.backOverlap, 60);
  assert.equal(g.channel.width, 70);
  assert.equal(g.seamS3, g.seamS1 + 70);
  const described = F.describeChannel(channel, g);
  assert.equal(described.status, 'ok');
  assert.equal(described.label, 'Воздушный клапан');
  assert.equal(described.text, 'Воздушный клапан S1-S3 70 мм. Нахлёст клапанов 60 мм');

  channel.S3off = 25;
  const moved = F.describeChannel(channel);
  assert.equal(moved.width, 25);
  assert.match(moved.text, /Воздушный клапан S1-S3 25 мм/);
  assert.match(moved.text, /Нахлёст клапанов 60 мм/);
  assert.notEqual(moved.status, 'err');

  channel.S3off = 0;
  const edge = F.getGeom(channel);
  assert.equal(edge.seamS3, edge.s8);
  assert.notEqual(edge.channel.width, 70);

  const one = F.applyProductMode(channel, 'one');
  assert.equal(one.productMode, 'one');
  assert.equal(one.S1, true);
  assert.equal(one.S2, false);
  assert.equal(one.S3, false);
  assert.equal(one.S3off, 0);
  assert.equal(one.autoB4, true);
  assert.equal(F.getGeom(one).channel, null);
  assert.equal(F.describeChannel(one), null);

  const again = F.applyProductMode(one, 'channel');
  assert.equal(again.S3off, 70);
  assert.equal(F.describeChannel(again).text, 'Воздушный клапан S1-S3 70 мм. Нахлёст клапанов 60 мм');

  const fresh = F.applyProductMode(order(), 'channel');
  assert.equal(fresh.S3off, 70);
  assert.match(F.describeChannel(fresh).text, /Воздушный клапан S1-S3 70 мм/);
  assert.match(F.describeChannel(fresh).text, /Нахлёст клапанов/);
  fresh.S3off = 0;
  assert.equal(F.getGeom(fresh).seamS3, F.getGeom(fresh).s8);
  assert.match(F.describeChannel(fresh).text, /воздушного зазора нет/);

  const legacy = F.sanitizeState({ B: 940, S1: true, S3: true, S3off: 10, autoB4: true });
  assert.equal(legacy.productMode, 'channel');
  assert.equal(legacy.S3off, 10);
  assert.equal(F.getGeom(legacy).channel.width, 10);
  assert.equal(F.getGeom(legacy).backOverlap, 60);
  const legacyOne = F.sanitizeState({ S1: true, S2: false, S3: false });
  assert.equal(legacyOne.productMode, 'one');
  assert.equal(legacyOne.S3, false);
  const round = F.sanitizeState(JSON.parse(JSON.stringify(legacy)));
  assert.equal(round.productMode, 'channel');
  assert.equal(round.S3off, 10);
  assert.equal(F.getGeom(round).channel.width, 10);
});

test('the active seams define the channel independently of the flap overlap', () => {
  const s = order({ B: 940, S3: true, S3off: 10, embOn: true, E: [875], embW: 15 });
  const g = F.getGeom(s);
  assert.equal(g.backOverlap, 60);
  assert.deepEqual(g.channel, { left: 848, right: 858, width: 10 });
  assert.ok(!F.analyzeEmbossingAndPerf(s).some(r => r.label.includes('Канал')));
  assert.equal(F.getGeom({ ...s, S3off: -10 }).channel.left, 838);
  assert.equal(F.getGeom({ ...s, S3: false }).channel, null);
  const invalid = F.getGeom({ ...s, S3off: 120, S2: true, S2off: 150 });
  assert.equal(invalid.seamErrors.length, 2);
  assert.equal(invalid.channel, null);
});

test('check the whole tool width against the appropriate flap', () => {
  const s = order({ cutExtOn: true, cutIntOn: true, fgOn: true, C1: 428, C2: 428, F: 428 });
  const flapErrors = v => F.analyzeEmbossingAndPerf(v).filter(r => r.text.includes('границу клапана'));
  assert.equal(flapErrors(s).length, 3);
  assert.equal(flapErrors({ ...s, C1: 100, C2: 780, F: 740 }).length, 0);
  assert.equal(flapErrors({ ...s, C1: 157, C2: 780, F: 740 }).length, 1);
});

test('perforation overlaps, optional gusset permission, E5 and out-of-range coordinates', () => {
  F.state = order({ perfOn: true, P: [415.5, 415.5], E: [950, null, null, null, 450] });
  assert.equal(F.state.E[0], 950);
  assert.ok(F.analyzeEmbossingAndPerf(F.state).some(r => r.text.includes('Перекрытие 25')));
  F.autoFixSymmetry('gusset');
  assert.equal(F.state.E[4], 450);
  for (const allow of [false, true]) {
    F.state = order({ perfAllowGusset: allow });
    F.autoFixPerfSymmetry();
    assert.ok(!F.analyzeEmbossingAndPerf(F.state).some(r => r.status === 'err'));
    assert.equal(F.state.P[0] < F.getGeom(F.state).s4, allow);
  }
  F.state = order({ perfOn: true, P: [415.5], perfW: 25 });
  F.autoFixPerfSymmetry();
  assert.equal(F.state.P[1], null);
  assert.match(F.ui.symNote, /нет свободного/);
});

test('60,000 reproducible orders retain balance, effective height and finite profiles', () => {
  let seed = 20261126;
  function size(min, max) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.round((min + (max - min) * seed / 2 ** 32) * 10) / 10;
  }
  for (let i = 0; i < 60000; i++) {
    const t1InB3 = i % 2 === 0;
    const T1 = size(0, 150);
    const s = order({ A: size(150, 2500), B: size(200, 3000), B1: size(80, 1500), B2: size(10, 600),
      T1, T2: size(0, 150), t1InB3, B3: size(t1InB3 ? T1 + 10 : 10, 1200), B4: size(0, 1200),
      autoB: i % 3 === 0, autoB4: i % 3 === 1, transOn: true,
      topSeal: size(0, 150), botSeal: size(0, 150), deadZone: size(0, 100) });
    const fixed = s.B3 + (t1InB3 ? 0 : T1) + 2 * s.B2 + s.B1 + s.T2;
    const g = F.getGeom(s);
    if (s.autoB || s.autoB4) assert.ok(Math.abs(s.B - fixed - s.B4) < 1e-7);
    assert.ok(Math.abs(F.getTransverseGeom(s).effA - Math.max(0, s.A - s.topSeal - s.botSeal - 2 * s.deadZone)) < 1e-7);
    for (const fold of [0, 0.24, 0.34, 0.5, 0.75, 1]) {
      for (const x of [0, g.s2, g.s4 - s.B2 / 2, g.s4, g.s5, g.s7, g.s8, s.B]) {
        const point = F.evalProfile(x, fold, s, g);
        assert.ok(Number.isFinite(point.x) && Number.isFinite(point.z));
        if (!fold) assert.ok(Math.abs(point.x - x + g.xCenter) < 1e-7 && point.z === 0);
      }
    }
  }
});

test('the outer 8 mm lip covers the 32 mm lip throughout the final folding stage', () => {
  const s = order(), g = F.getGeom(s);
  for (const f of [0.50, 0.65, 0.75, 1]) {
    for (const left of [0, 4, 8]) {
      const outer = F.evalProfile(left, f, s, g);
      const inner = F.evalProfile(g.seamS1 - s.T1 + left, f, s, g);
      assert.ok(Math.abs(outer.x - inner.x) < 1e-7);
      assert.ok(outer.z < inner.z);
    }
  }
});

test('the drawn web is the larger of ordered B and the segment sum', () => {
  const fit = order();
  assert.equal(F.filmSpan(fit), 880);
  assert.equal(F.getProfilePanels(fit).at(-1).at(-1), 880);

  const over = order({ B: 400, B1: 80, B2: 400, B3: 150, B4: 150, autoB: false, autoB4: false });
  const g = F.getGeom(over);
  assert.equal(g.sumB, 1220);
  assert.equal(F.filmSpan(over, g), 1220);
  assert.equal(F.getProfilePanels(over).at(-1).at(-1), 1220);

  const wide = order({ B: 1200, autoB: false, autoB4: false });
  assert.equal(F.getGeom(wide).sumB, 880);
  assert.equal(F.filmSpan(wide), 1200);
  assert.equal(F.getProfilePanels(wide).at(-1).at(-1), 1200);
});

test('a seam-artwork shift within 3 mm still counts as a continuation', () => {
  const row = (colors, shift, uniform) => F.describeSeamArtwork(colors, shift, uniform)[0];
  assert.equal(row(true, 0, false).status, 'ok');
  assert.match(row(true, 2, false).text, /Рисунок на шве S1 продолжается/);
  assert.match(row(true, -3, true).text, /Однотонные края у шва S1 совпадают/);
  assert.match(row(true, 0, true).text, /одна пара шва/);
  assert.equal(row(true, 4, false).status, 'warn');
  assert.match(row(true, 4, false).text, /смещён на 4 мм/);
  assert.match(row(false, 2, false).text, /не совпадает/);
  assert.notEqual(row(false, 0, true).status, 'ok');

  F.artwork = { img: null, fileName: '', naturalW: 0, naturalH: 0 };
  assert.deepEqual(F.analyzeSeamArtwork(order({ S1: true })), []);
  F.artwork = { img: {}, fileName: 'x', naturalW: 8, naturalH: 8 };
  const past = order({ B: 400, B1: 80, B2: 400, autoB: false, autoB4: false, S1: true });
  const unavailable = F.analyzeSeamArtwork(past);
  assert.equal(unavailable[0].status, 'warn');
  assert.match(unavailable[0].text, /Недостаточно/);
  assert.equal(F.getGeom(past).seamS1, 968);
  F.artwork = { img: null, fileName: '', naturalW: 0, naturalH: 0 };
});

test('mirror puts T1 on the right and the closed 3D seam opens to the left', () => {
  const off = order({ mirror2d: false });
  const on = order({ mirror2d: true });
  const gOff = F.getGeom(off);
  const gOn = F.getGeom(on);
  for (const sMm of [0, gOff.s2, gOff.s4, gOff.xCenter, gOff.s8, off.B]) {
    for (const fold of [0, 0.5, 1]) {
      const plain = F.evalProfile(sMm, fold, off, gOff);
      const flipped = F.evalProfile(sMm, fold, on, gOn);
      assert.ok(Math.abs(plain.x + flipped.x) < 1e-7 && Math.abs(plain.z - flipped.z) < 1e-7);
    }
  }

  const t1 = F.evalProfile(0, 0, on, gOn);
  const t2 = F.evalProfile(on.B, 0, on, gOn);
  const t1Off = F.evalProfile(0, 0, off, gOff);
  assert.ok(t1.x > 0 && t1.x > t2.x);
  assert.ok(t1Off.x < 0);

  const free = F.evalProfile(0, 1, on, gOn);
  const root = F.evalProfile(gOn.s2, 1, on, gOn);
  const freeOff = F.evalProfile(0, 1, off, gOff);
  const rootOff = F.evalProfile(gOff.s2, 1, off, gOff);
  assert.ok(free.x < root.x);
  assert.ok(freeOff.x > rootOff.x);

  for (const left of [0, 4, 8]) {
    const outer = F.evalProfile(left, 1, on, gOn);
    const inner = F.evalProfile(gOn.seamS1 - on.T1 + left, 1, on, gOn);
    assert.ok(Math.abs(outer.x - inner.x) < 1e-7);
    assert.ok(outer.z < inner.z);
  }
});

test('Polytex ski class follows the Small, Medium and Large table', () => {
  const ski = values => F.evalPolytexTooling(order({ B2tolM: 0, B2tolP: 0, ...values }));
  const mentionsTable = row => {
    assert.match(row.hint, /Маленькие: тело пакета минимум 210 мм, глубина одного фальца B2 максимум 120 мм, не ширина в развороте/);
    assert.match(row.hint, /Средние: тело пакета минимум 290 мм, глубина одного фальца B2 максимум 200 мм, не ширина в развороте/);
    assert.match(row.hint, /Большие: тело пакета минимум 320 мм, глубина одного фальца B2 максимум 290 мм, не ширина в развороте/);
    assert.doesNotMatch(`${row.text} ${row.detail} ${row.hint}`, /больше Medium/);
  };

  const gusset = (b2, plus, minus) => `фальц с допуском ${b2 + plus} мм - это B2 ${b2} мм плюс допуск ${plus} мм, минус допуска ${minus} мм`;

  const large = ski({ B1: 320, B2: 250 });
  assert.equal(large.cls, 'pill-info');
  assert.equal(large.text, 'Polytex оснастка большие');
  assert.equal(large.detail, `Большие, лицо B1 от 320 мм, верхнего предела лица в этом классе нет, фальц B2 до 290 мм, ${gusset(250, 0, 0)}`);
  mentionsTable(large);

  const medium = ski({ B1: 300, B2: 126 });
  assert.equal(medium.cls, 'pill-info');
  assert.equal(medium.text, 'Polytex оснастка средние');
  assert.equal(medium.detail, `Средние, лицо B1 от 290 мм, фальц B2 до 200 мм, ${gusset(126, 0, 0)}`);
  mentionsTable(medium);

  const small = ski({ B1: 250, B2: 100 });
  assert.equal(small.cls, 'pill-info');
  assert.equal(small.text, 'Polytex оснастка маленькие');
  assert.match(small.detail, new RegExp(gusset(100, 0, 0)));
  mentionsTable(small);

  const outside = ski({ B1: 320, B2: 300 });
  assert.equal(outside.cls, 'pill-warn');
  assert.equal(outside.text, 'Polytex оснастка вне маленьких, средних и больших');
  assert.match(outside.detail, /четвёртого класса нет/);
  assert.match(outside.detail, new RegExp(gusset(300, 0, 0)));
  mentionsTable(outside);

  assert.equal(ski({ B1: 320, B2: 150 }).text, 'Polytex оснастка средние; большие');
  assert.equal(ski({ B1: 320, B2: 280, B2tolP: 10 }).text, 'Polytex оснастка большие');
  assert.equal(ski({ B1: 320, B2: 280, B2tolP: 11 }).cls, 'pill-warn');
  assert.equal(ski({ B1: 289.4, B2: 100 }).text, 'Polytex оснастка маленькие');
  assert.equal(ski({ B1: 290, B2: 126 }).text, 'Polytex оснастка средние');
  assert.equal(ski({ B1: 270, B2: 150 }).text, 'Polytex оснастка средние, предел');
  assert.equal(ski({ B1: 200, B2: 100 }).text, 'Polytex оснастка маленькие, предел');
});

test('nozzle reference and unchecked rows stay out of the issue count', () => {
  require('../js/orders.js');
  const quiet = [
    { status: 'muted', label: 'Шаг форсунок' },
    { status: 'pending', label: 'Стык рисунка на шве S1' },
    { status: 'ok', label: 'Зазор швов S1-S3' }
  ];
  assert.equal(F.orderCheckStatus(quiet).count, 0);
  assert.equal(F.orderCheckStatus(quiet).text, 'Размеры сходятся');
  assert.equal(F.orderCheckStatus([...quiet, { status: 'warn' }]).count, 1);
  assert.equal(F.orderCheckStatus([...quiet, { status: 'err' }, { status: 'err' }, { status: 'warn' }, { status: 'muted' }]).count, 2);
});

test('1020 and 1030 mm webs fold without crossing at every quarter percent', () => {
  for (const B of [880, 1020, 1030]) {
    const s = order({ B }), g = F.getGeom(s);
    for (let i = 0; i <= 400; i++) assert.equal(F.profileIntersection(s, g, i / 400), null);
  }
  const s = order({ autoB4: false, autoB: true, B1: 373, B2: 269, B3: 41, B4: 368, T1: 124, T2: 11 });
  assert.ok(F.profileIntersection(s, F.getGeom(s), 1));
});

test('dragging S3 onto S1 does not write 0 or jump to the B4 edge', () => {
  const s = order({ B: 940, S3: true, S3off: 10 });
  const g = F.getGeom(s);
  assert.equal(g.channel.width, 10);
  assert.equal(g.backOverlap, 60);
  const drag = F.seamDragOffset(s, 'S3', -10);
  assert.equal(drag.atS1, true);
  assert.equal(F.formatS3Shift({ S3off: drag.off, S3atS1: true }), 'на S1');
  assert.notEqual(F.formatS3Shift({ S3off: drag.off, S3atS1: true }), '0');
  const moved = order({ ...s, S3off: drag.off, S3atS1: true });
  const gm = F.getGeom(moved);
  assert.equal(gm.seamS3, gm.seamS1);
  assert.notEqual(gm.seamS3, gm.s8);

  const typed = F.readS3Shift('0', { S3off: 10, S3atS1: false });
  assert.equal(typed.S3atS1, false);
  assert.equal(typed.S3off, 0);
  const edge = F.getGeom(order({ B: 940, S3: true, S3off: 0 }));
  assert.equal(edge.seamS3, edge.s8);
  assert.equal(edge.channel.width, 60);

  const fromEdge = order({ B: 940, S3: true, S3off: 0 });
  const ge = F.getGeom(fromEdge);
  const back = F.seamDragOffset(fromEdge, 'S3', ge.seamS1 - ge.seamS3);
  const parked = order({ ...fromEdge, S3off: back.off, S3atS1: back.atS1 });
  assert.equal(F.getGeom(parked).seamS3, F.getGeom(parked).seamS1);
});

test('plus tolerance keeps Small, Medium and Large on the same gusset rule', () => {
  const ski = values => F.evalPolytexTooling(order({ B2tolM: -6, B2tolP: 6, ...values }));
  const small = ski({ B1: 210, B2: 120 });
  const medium = ski({ B1: 290, B2: 200 });
  const large = ski({ B1: 320, B2: 290 });
  for (const row of [small, medium, large]) {
    assert.equal(row.cls, 'pill-warn');
    assert.doesNotMatch(row.text, /вне/);
  }
  assert.match(small.text, /маленькие/);
  assert.match(medium.text, /средние/);
  assert.match(large.text, /большие/);
  assert.match(ski({ B1: 250, B2: 115 }).text, /маленькие/);
  assert.match(ski({ B1: 300, B2: 195 }).text, /средние/);
  assert.match(ski({ B1: 320, B2: 285 }).text, /большие/);
  assert.match(ski({ B1: 210, B2: 121 }).text, /вне/);
});

test('perforation on a gusset uses the emboss error ink', () => {
  const s = order({ perfOn: true, P: [200], perfW: 25 });
  const g = F.getGeom(s);
  const onGusset = F.getStripBounds(200, 25, 'left');
  assert.equal(F.perfStripIsError(s, onGusset, g), true);
  assert.equal(F.perfDrawInk(s, onGusset, g), F.EMBOSS_ERROR_INK);
  assert.equal(F.EMBOSS_ERROR_INK.line, '#dc2626');
  assert.equal(F.perfDrawInk({ ...s, perfAllowGusset: true }, onGusset, g), F.PERF_OK_INK);
  const onFace = F.getStripBounds(400, 25, 'left');
  assert.equal(F.perfDrawInk(s, onFace, g), F.PERF_OK_INK);
});

test('a 20 mm artwork shift is a shift, and the search covers it', () => {
  const shifted = (bins) => {
    const left = [];
    const right = [];
    for (let i = 0; i < 40; i++) {
      left.push([i * 4, 30, 80]);
      right.push(i >= bins ? [(i - bins) * 4, 30, 80] : [250, 250, 250]);
    }
    return F.measureSeamShift(left, right);
  };
  assert.equal(shifted(2).shiftMm, 4);
  assert.equal(shifted(2).colorsMatch, true);
  assert.equal(shifted(10).shiftMm, 20);
  assert.equal(shifted(10).colorsMatch, true);
  const row = F.describeSeamArtwork(true, 20, false)[0];
  assert.equal(row.status, 'warn');
  assert.match(row.text, /смещён на 20 мм/);
  assert.doesNotMatch(row.text, /не совпадает/);
  const four = F.describeSeamArtwork(true, 4, false)[0];
  assert.equal(four.status, 'warn');
  assert.match(four.text, /смещён на 4 мм/);
  const left = [];
  const right = [];
  for (let i = 0; i < 40; i++) {
    left.push([i * 4, 0, 0]);
    right.push([0, 0, 220]);
  }
  assert.equal(F.measureSeamShift(left, right).colorsMatch, false);
  assert.match(F.describeSeamArtwork(false, 0, false)[0].text, /не совпадает/);
});

test('a value outside the field limit is reported as replaced by that limit', () => {
  assert.equal(F.replacedByLimit(0, 150, 2500), 150);
  assert.equal(F.replacedByLimit(-20, 150, 2500), 150);
  assert.equal(F.replacedByLimit(99999, 150, 2500), 2500);
  assert.equal(F.replacedByLimit(40, 0, 30), 30);
  assert.equal(F.replacedByLimit(700, 150, 2500), null);
  assert.equal(F.replacedByLimit(150, 150, 2500), null);
  assert.equal(F.limitReplacementNote('A · Длина пакета, шаг отреза', '0', 150),
    'Поле A · Длина пакета, шаг отреза. 0 заменено на предел 150.');
  assert.match(F.limitReplacementNote('Допуск B2, плюс, мм', '40', 30), /40 заменено на предел 30/);
});

test('an old preset without auto B4 keeps the written valve', () => {
  const raw = F.cloneDefaultState();
  raw.B = 900;
  raw.B4 = 180;
  delete raw.autoB4;
  const kept = F.sanitizeState(raw);
  assert.equal(kept.autoB4, false);
  assert.equal(kept.B4, 180);
  assert.notEqual(kept.B4, 170);

  const modern = F.sanitizeState({ ...F.cloneDefaultState(), B: 900, B4: 180, autoB4: true });
  assert.equal(modern.autoB4, true);
  assert.equal(modern.B4, 170);

  const blank = F.cloneDefaultState();
  delete blank.autoB4;
  delete blank.B4;
  assert.equal(F.sanitizeState(blank).autoB4, true);
});

test('a 1500 mm web with auto B4 stays uncrossed through the fold', () => {
  const s = order({ B: 1500 });
  assert.ok(s.B4 > s.B1);
  const g = F.getGeom(s);
  for (let i = 0; i <= 400; i++) {
    assert.equal(F.profileIntersection(s, g, i / 400), null);
  }
  for (const x of [0, g.s7, g.s7 + s.B1, g.s8, s.B]) {
    const flat = F.evalProfile(x, 0, s, g);
    assert.ok(Math.abs(flat.x - x + g.xCenter) < 1e-6 && flat.z === 0);
  }
});

test('Polytex lists both eligible classes without changing thresholds or tolerance', () => {
  const ski = values => F.evalPolytexTooling(order({ B2tolM: 0, B2tolP: 0, ...values }));
  for (const B1 of [320, 350, 600]) {
    for (const B2 of [10, 120, 150, 200]) {
      const row = ski({ B1, B2 });
      assert.equal(row.cls, 'pill-info');
      assert.equal(row.text, 'Polytex оснастка средние; большие');
      assert.match(row.detail, /Средние.*Большие/);
    }
  }
  assert.equal(ski({ B1: 319.9, B2: 150 }).text, 'Polytex оснастка средние');
  assert.equal(ski({ B1: 320, B2: 200.1 }).text, 'Polytex оснастка большие');
  assert.equal(ski({ B1: 320, B2: 290 }).text, 'Polytex оснастка большие');
  assert.match(ski({ B1: 320, B2: 290.1 }).text, /вне/);
  const mixed = ski({ B1: 350, B2: 195, B2tolP: 10 });
  assert.equal(mixed.cls, 'pill-warn');
  assert.match(mixed.text, /средние, фальц 205; большие/);
  assert.match(mixed.detail, /это больше 200 мм/);
  assert.match(mixed.detail, /Большие/);
  assert.equal(ski({ B1: 350, B2: 195, B2tolP: 5 }).cls, 'pill-info');
  assert.equal(ski({ B1: 270, B2: 120 }).text, 'Polytex оснастка маленькие');
  assert.equal(ski({ B1: 270, B2: 120.1 }).text, 'Polytex оснастка средние, предел');
  assert.equal(ski({ B1: 200, B2: 120 }).text, 'Polytex оснастка маленькие, предел');
});
