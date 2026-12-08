(function (root) {
  'use strict';

  const FFS = root.FFS;
  const clamp = FFS.clamp;
  const smoothstep = FFS.smoothstep;

  FFS.calcAutoB4 = function (S) {
    const st = S || FFS.state;
    const s1L = st.T1;
    const b3Net = st.t1InB3 ? Math.max(0, st.B3 - st.T1) : st.B3;
    const fixed = s1L + b3Net + 2 * st.B2 + st.B1 + st.T2;
    return st.B - fixed;
  };

  FFS.recalcBalance = function (S) {
    const st = S || FFS.state;
    if (st.autoB4) {
      st.autoB = false;
      st.B4 = FFS.calcAutoB4(st);
    } else if (st.autoB) {
      st.B = FFS.getGeom(st).sumB;
    }
  };

  FFS.finalizeAutoBalance = function (st) {
    if (st) FFS.recalcBalance(st);
    return st;
  };

  FFS.getGeom = function (S) {
    const st = S || FFS.state;
    const s1L = st.T1;
    const b3Net = st.t1InB3 ? Math.max(0, st.B3 - st.T1) : st.B3;
    const s2 = s1L + b3Net;            // B3 | B2L
    const s4 = s2 + st.B2;             // B2L | B1
    const s5 = s4 + st.B1;             // B1 | B2R
    const s7 = s5 + st.B2;             // B2R | B4
    const b4Eff = Math.max(0, st.B4);
    const s8 = s7 + b4Eff;             // B4 | T2
    const sumB = s8 + st.T2;
    const xCenter = s4 + st.B1 / 2;
    const halfPerim = st.B1 + st.B2;
    const backOverlap = b3Net + st.B4 - st.B1;
    const seamS1 = s1L + 2 * st.B1 + 2 * st.B2;
    // Ноль, набранный в поле, - край B4 (s8). Перетаскивание на линию S1
    // помечается отдельно и ноль в поле не пишет: иначе тот же ноль снова читается как край клапана.
    const seamS3 = st.S3atS1 && st.S3off === 0 ? seamS1 : (st.S3off === 0 ? s8 : (seamS1 + st.S3off));
    const seamS2 = seamS1 + st.S2off;
    const seamErrors = [];
    for (const [name, x] of [['S1', seamS1], ['S2', seamS2], ['S3', seamS3]]) {
      if (st[name] && (x < 0 || x > st.B)) {
        const out = x > st.B ? x - st.B : -x;
        seamErrors.push(`${name} на ${FFS.formatNum(x)} мм, вне полотна 0-${FFS.formatNum(st.B)} мм, выход ${FFS.formatNum(out)} мм`);
      }
    }
    const channel = st.S1 && st.S3 && Math.min(seamS1, seamS3) >= 0 && Math.max(seamS1, seamS3) <= st.B
      ? { left: Math.min(seamS1, seamS3), right: Math.max(seamS1, seamS3), width: Math.abs(seamS3 - seamS1) }
      : null;
    return { channel, seamErrors, sumB, s1L, b3Net, b4Eff, s2, s4, s5, s7, s8, xCenter, halfPerim, backOverlap, seamS1, seamS2, seamS3 };
  };

  // Режим продукта выставляет швы. 70 мм пишется один раз в момент включения режима.
  // Повторный вызов на уже включённом режиме ручной сдвиг не затирает.
  // Ноль, набранный потом руками, по-прежнему край B4. Авто B и авто B4 не трогает.
  FFS.applyProductMode = function (S, mode) {
    const st = S || FFS.state;
    const next = mode === 'channel' ? 'channel' : 'one';
    const entering = next === 'channel' && st.productMode !== 'channel';
    st.productMode = next;
    st.S1 = true;
    st.S2 = false;
    st.S3 = next === 'channel';
    if (entering) {
      st.S3off = 70;
      st.S3atS1 = false;
    }
    return st;
  };

  // Галочка S3 ставит 70 только в момент включения, не при каждой правке.
  FFS.dragRightGusset = function (b2, rawDx) {
    return b2 + rawDx / 2;
  };

  FFS.armS3Shift = function (S, enabledNow, enabledBefore) {
    const st = S || FFS.state;
    if (enabledNow && !enabledBefore) {
      st.S3off = 70;
      st.S3atS1 = false;
    }
    return st;
  };

  // Воздушный клапан - незапаянная полоса между S1 и S3 внутри нахлёста клапанов.
  // Ширина 0 при двух швах - это не ошибка расчёта, воздушного зазора просто нет.
  FFS.describeChannel = function (S, g) {
    const st = S || FFS.state;
    const geom = g || FFS.getGeom(st);
    if (!(st.S1 && st.S3)) return null;
    const width = geom.channel ? geom.channel.width : Math.abs(geom.seamS3 - geom.seamS1);
    const overlap = `Нахлёст клапанов ${FFS.formatNum(geom.backOverlap)} мм`;
    const outside = [];
    if (st.S1 && (geom.seamS1 < 0 || geom.seamS1 > st.B)) outside.push('S1');
    if (st.S3 && (geom.seamS3 < 0 || geom.seamS3 > st.B)) outside.push('S3');
    const noAir = width < 0.5;
    const channel = noAir
      ? `Воздушный клапан S1-S3 ${FFS.formatNum(width)} мм, воздушного зазора нет`
      : `Воздушный клапан S1-S3 ${FFS.formatNum(width)} мм`;
    if (outside.length) {
      return {
        status: 'err',
        label: 'Воздушный клапан',
        text: `${channel}. Шов ${outside.join(' и ')} вне полотна 0-${FFS.formatNum(st.B)} мм, конфигурация недопустима. ${overlap}`,
        width
      };
    }
    return {
      status: noAir ? 'warn' : 'ok',
      label: 'Воздушный клапан',
      text: `${channel}. ${overlap}`,
      width
    };
  };

  // Погрешность float для шага и совпадения швов. Допуск 0.5 мм сюда не входит.
  FFS.FLOAT_MM = 1e-6;

  FFS.formatFoldPct = function (value) {
    const stepped = Math.round(Number(value) * 2) / 2;
    if (!Number.isFinite(stepped)) return '';
    return Number.isInteger(stepped) ? String(stepped) : stepped.toFixed(1);
  };

  FFS.seamPitchWarnings = function (S, g) {
    const st = S || FFS.state;
    const geom = g || FFS.getGeom(st);
    const pos = {};
    if (st.S1) pos.S1 = geom.seamS1;
    if (st.S2) pos.S2 = geom.seamS2;
    if (st.S3) pos.S3 = geom.seamS3;
    const pairs = [];
    if (pos.S3 != null && pos.S2 != null) pairs.push(['S3', 'S2', 35, pos.S3, pos.S2, 'S2off']);
    if (pos.S2 != null && pos.S1 != null) pairs.push(['S2', 'S1', 35, pos.S2, pos.S1, 'S2off']);
    if (pos.S3 != null && pos.S1 != null) pairs.push(['S3', 'S1', 70, pos.S3, pos.S1, 'S3off']);
    const rows = [];
    for (const [a, b, nominal, xa, xb, field] of pairs) {
      const fact = Math.abs(xa - xb);
      const delta = fact - nominal;
      if (Math.abs(delta) <= FFS.FLOAT_MM) continue;
      rows.push({
        label: `Шаг швов ${a}-${b}`,
        status: 'warn',
        field,
        text: `Номинал ${FFS.formatNum(nominal)} мм, факт ${FFS.formatNum(fact)} мм, отклонение ${FFS.formatNum(delta)} мм. Координаты не сдвигаются.`
      });
    }
    // Подтверждённое расположение форсунок от T1: S1 → S2 → S3.
    // Совпадение не называется обратным порядком: для него отдельное предупреждение.
    const expected = ['S1', 'S2', 'S3'].filter(name => pos[name] != null);
    const rank = Object.fromEntries(expected.map((name, i) => [name, i]));
    let reversed = false;
    for (let i = 0; i < expected.length; i++) {
      for (let j = i + 1; j < expected.length; j++) {
        const nearer = expected[i];
        const farther = expected[j];
        if (Math.abs(pos[nearer] - pos[farther]) <= FFS.FLOAT_MM) continue;
        if (pos[nearer] > pos[farther]) reversed = true;
      }
    }
    if (reversed) {
      const actual = expected.slice().sort((a, b) => {
        const delta = pos[a] - pos[b];
        if (Math.abs(delta) <= FFS.FLOAT_MM) return rank[a] - rank[b];
        return delta;
      });
      rows.push({
        label: 'Порядок швов',
        status: 'warn',
        field: pos.S3 != null ? 'S3off' : 'S2off',
        text: `От кромки T1 порядок ${actual.join(' → ')}. Ожидается ${expected.join(' → ')}. Это предупреждение, координаты не сдвигаются.`
      });
    }
    return rows;
  };

  FFS.seamCoincidenceWarnings = function (S, g) {
    const st = S || FFS.state;
    const geom = g || FFS.getGeom(st);
    const names = ['S1', 'S2', 'S3'].filter(name => st[name]);
    const same = (a, b) => Math.abs(geom['seam' + a] - geom['seam' + b]) <= FFS.FLOAT_MM;
    if (names.length === 3 && same('S1', 'S2') && same('S2', 'S3')) {
      return [{
        label: 'Совпадение швов S1, S2 и S3',
        status: 'warn',
        field: 'S2off',
        text: `Все три активных шва в одной точке, ${FFS.formatNum(geom.seamS1)} мм от края T1. Это предупреждение, координаты не сдвигаются.`
      }];
    }
    const rows = [];
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const a = names[i], b = names[j];
        if (!same(a, b)) continue;
        rows.push({
          label: `Совпадение швов ${a} и ${b}`,
          status: 'warn',
          field: b === 'S1' ? 'S3off' : b + 'off',
          text: `Швы ${a} и ${b} в одной точке, ${FFS.formatNum(geom['seam' + a])} мм от края T1. Это предупреждение, координаты не сдвигаются.`
        });
      }
    }
    return rows;
  };

  FFS.MAX_MACHINE_WEB_WIDTH = 1500;
  FFS.machineWidthError = function (B) {
    return B > FFS.MAX_MACHINE_WEB_WIDTH ? { label: 'Максимальная ширина полотна ФФМ', status: 'err', field: 'B', text: `Ширина ${FFS.formatNum(B)} мм превышает предел 1500 мм на ${FFS.formatNum(B - 1500)} мм.` } : null;
  };

  FFS.assessWidthBalance = function (B, sumB) {
    const raw = B - sumB;
    const ok = Math.abs(raw) < 0.5;
    if (ok) {
      return {
        status: 'ok',
        raw,
        badge: `B сходится с суммой участков: ${FFS.formatNum(B)} мм`,
        listText: '',
        printText: `Ширина B сходится с суммой участков, ${FFS.formatNum(B)} мм`
      };
    }
    const side = raw < 0 ? 'полотно короче суммы' : 'полотно длиннее суммы';
    const signed = `${raw > 0 ? '+' : ''}${FFS.formatNum(raw)}`;
    return {
      status: 'err',
      raw,
      badge: `B не сходится: ${signed} мм, ${side}`,
      listText: `${side}: сумма участков ${FFS.formatNum(sumB)} мм, ширина B ${FFS.formatNum(B)} мм`,
      printText: raw < 0
        ? `Полотно короче суммы участков на ${FFS.formatNum(-raw)} мм`
        : `Полотно длиннее суммы участков на ${FFS.formatNum(raw)} мм`
    };
  };

  FFS.assessBackClosure = function (overlap) {
    if (overlap < -0.5) {
      const gap = -overlap;
      const text = `Между клапанами зазор ${FFS.formatNum(gap)} мм`;
      return { status: 'err', kind: 'gap', overlap, badge: text, listText: text, printText: text };
    }
    if (overlap > 0.5) {
      const text = `Нахлёст клапанов B3 и B4 ${FFS.formatNum(overlap)} мм, это не ошибка`;
      return { status: 'ok', kind: 'overlap', overlap, badge: text, listText: text, printText: text };
    }
    const text = 'Тыл сходится с клапанами, фальцы сходятся с лицом';
    return { status: 'ok', kind: 'closed', overlap, badge: text, listText: text, printText: text };
  };

  // Подпись поля, когда шов стоит на S1. Цифра 0 в этом поле занята краем B4.
  FFS.S3_ON_S1 = 'на S1';

  FFS.formatS3Shift = function (st) {
    return st && st.S3atS1 && st.S3off === 0 ? FFS.S3_ON_S1 : FFS.formatNum(st ? st.S3off : 0);
  };

  FFS.readS3Shift = function (raw, previous) {
    const text = String(raw ?? '').trim();
    const prev = previous || { S3off: 0, S3atS1: false };
    if (text === FFS.S3_ON_S1) return { S3off: 0, S3atS1: true };
    if (text === '' || !Number.isFinite(FFS.parseLocaleNumber(text))) {
      return { S3off: prev.S3off, S3atS1: !!(prev.S3atS1 && prev.S3off === 0) };
    }
    return { S3off: FFS.parseLocaleNumber(text), S3atS1: false };
  };

  // dxMm считается от исходного положения, не от уже сдвинутого. Ноль означает край B4
  // только если шов там стоял до перетаскивания. Попадание ровно на S1 ноль не записывает.
  FFS.seamDragOffset = function (orig, key, dxMm) {
    const offKey = key + 'off';
    const atS1 = key === 'S3' && !!orig.S3atS1 && orig.S3off === 0;
    const geom = FFS.getGeom(orig);
    const base = key === 'S3' && orig.S3off === 0 && !atS1
      ? geom.seamS3 - geom.seamS1
      : (atS1 ? 0 : orig[offKey]);
    if (!dxMm) return { off: orig[offKey], atS1: !!atS1 };
    const next = base + dxMm;
    if (key === 'S3' && next === 0) return { off: 0, atS1: true };
    return { off: next, atS1: false };
  };

  // Чертёж и 3D показывают всё полотно. Масштаб ОМ остаётся по заказанной ширине B.
  FFS.filmSpan = function (st, g) {
    const web = st || FFS.state;
    const geom = g || FFS.getGeom(web);
    return Math.max(web.B, geom.sumB, 1);
  };

  FFS.getStripBounds = function (val, w, align) {
    const left = align === 'center' ? val - w / 2 : val;
    return { left, right: left + w, center: left + w / 2 };
  };


  FFS.getTransverseGeom = function (S) {
    const st = S || FFS.state;
    const topEnd = st.transOn ? Math.max(0, st.topSeal) : 0;
    const botStart = st.transOn ? Math.max(0, st.A - Math.max(0, st.botSeal)) : st.A;
    const dz = st.transOn ? Math.max(0, st.deadZone) : 0;
    const safeTop = topEnd + dz;
    const safeBot = botStart - dz;
    const effA = Math.max(0, safeBot - safeTop);
    return { on: !!st.transOn, topEnd, botStart, dz, safeTop, safeBot, effA };
  };

  // Предел отрисовки уже был в старом clamp: 10 столбцов и 20 рядов. Это не предел станка.
  FFS.MATRIX_DRAW_LIMIT = { cols: 10, rows: 20 };

  FFS.parseMatrix = function (str) {
    const text = String(str ?? '').trim();
    if (!text) return { ok: true, empty: true, cols: 0, rows: 0 };
    const m = text.match(/^(\d+)\s*[xXхХ×*]\s*(\d+)$/);
    if (!m) return { ok: false, empty: false, cols: 0, rows: 0, reason: 'format' };
    const cols = Number(m[1]);
    const rows = Number(m[2]);
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1) {
      return { ok: false, empty: false, cols: 0, rows: 0, reason: 'format' };
    }
    const limit = FFS.MATRIX_DRAW_LIMIT;
    if (cols > limit.cols || rows > limit.rows) {
      return { ok: false, empty: false, cols, rows, reason: 'draw-limit' };
    }
    return { ok: true, empty: false, cols, rows };
  };

  FFS.matrixErrorText = function (parsed) {
    if (parsed && parsed.reason === 'draw-limit') {
      const limit = FFS.MATRIX_DRAW_LIMIT;
      return `Сетка ${parsed.cols}x${parsed.rows} не рисуется. В программе уже стоял предел отрисовки ${limit.cols} столбцов и ${limit.rows} рядов, чтобы лист не завис. Это не предел станка. Строка остаётся в поле.`;
    }
    return 'Сетка не разобрана. Нужна запись вроде 3x6, 3х6, 3×6 или 3*6. Сетка не рисуется и не подставляется. Строка остаётся в поле.';
  };

  FFS.evalPolytexTooling = function (S) {
    const st = S || FFS.state;
    const b2Max = st.B2 + Math.max(0, st.B2tolP);
    const plusTol = Math.max(0, st.B2tolP);
    const minusTol = Math.abs(st.B2tolM);
    const gusset = `фальц с допуском ${FFS.formatNum(b2Max)} мм - это B2 ${FFS.formatNum(st.B2)} мм плюс допуск ${FFS.formatNum(plusTol)} мм, минус допуска ${FFS.formatNum(minusTol)} мм`;
    const limits = 'Маленькие: тело пакета минимум 210 мм, глубина одного фальца B2 максимум 120 мм, не ширина в развороте. Средние: тело пакета минимум 290 мм, глубина одного фальца B2 максимум 200 мм, не ширина в развороте. Большие: тело пакета минимум 320 мм, глубина одного фальца B2 максимум 290 мм, не ширина в развороте.';
    const pack = (cls, text, detail, meaning) => ({
      cls, text, detail,
      hint: `Оснастка станка Polytex по ширине лица B1 и глубине одного фальца B2, не по 2·B2, с плюсовым допуском. ${limits} ${meaning}`
    });
    // Одинаково для трёх классов: лицо B1 не ниже минимума, номинальный фальц B2 не выше максимума.
    // Плюсовой допуск сверх максимума класс не снимает, только предупреждает. Так уже было у средних.
    // Граница маленьких и средних стыкуется на 290: дробь 289.4 не выпадает из классов.
    // Если пакет проходит и в средние, и в большие, показываем оба класса.
    const overGusset = (name, maxB2, plain, overMeaning) => {
      if (b2Max > maxB2) {
        return pack('pill-warn', `Polytex оснастка ${name}, фальц ${FFS.formatNum(b2Max)}`,
          `${plain}, номинальный фальц B2 до ${maxB2} мм, ${gusset}, это больше ${maxB2} мм`,
          overMeaning);
      }
      return null;
    };
    if (st.B1 >= 210 && st.B1 < 290 && st.B2 <= 120) {
      return overGusset('маленькие', 120, 'Маленькие',
        'Маленькие - пакет садится на малую оснастку, но фальц с допуском шире предела.')
        || pack('pill-info', 'Polytex оснастка маленькие',
          `Маленькие, лицо B1 от 210 мм, фальц B2 до 120 мм, ${gusset}`,
          'Маленькие - пакет садится на малую оснастку.');
    }
    if (st.B1 >= 260 && st.B1 < 290 && st.B2 <= 200) {
      const extra = b2Max > 200 ? `, фальц ${FFS.formatNum(b2Max)}` : '';
      return pack('pill-warn', `Polytex оснастка средние, предел${extra}`,
        `Предел средних, лицо B1 от 260 до 289 мм, ${gusset}`,
        'Пакет на пределе средней оснастки.');
    }
    const suitable = [];
    if (st.B1 >= 320 && st.B2 <= 290) {
      suitable.push(overGusset('большие', 290, 'Большие',
        'Большие - пакет садится на большую оснастку, но фальц с допуском шире предела.')
        || pack('pill-info', 'Polytex оснастка большие',
          `Большие, лицо B1 от 320 мм, верхнего предела лица в этом классе нет, фальц B2 до 290 мм, ${gusset}`,
          'Большие - пакет садится на большую оснастку.'));
    }
    if (st.B1 >= 290 && st.B2 <= 200) {
      suitable.unshift(overGusset('средние', 200, 'Средние',
        'Средние - пакет садится на среднюю оснастку, но фальц с допуском шире предела.')
        || pack('pill-info', 'Polytex оснастка средние',
          `Средние, лицо B1 от 290 мм, фальц B2 до 200 мм, ${gusset}`,
          'Средние - пакет садится на среднюю оснастку.'));
    }
    if (suitable.length === 1) return suitable[0];
    if (suitable.length > 1) {
      // Не скрываем подходящий класс и его собственный допуск за другим классом.
      const options = suitable.map(row => row.text.replace('Polytex оснастка ', ''));
      return pack(
        suitable.some(row => row.cls === 'pill-warn') ? 'pill-warn' : 'pill-info',
        'Polytex оснастка ' + options.join('; '),
        suitable.map(row => row.detail).join('; '),
        'Подходят несколько классов оснастки. ' + suitable.map(row => row.detail).join('; ') + '.'
      );
    }
    if (st.B1 >= 190 && st.B1 < 210 && st.B2 <= 120) {
      const extra = b2Max > 120 ? `, фальц ${FFS.formatNum(b2Max)}` : '';
      return pack('pill-warn', `Polytex оснастка маленькие, предел${extra}`,
        `Предел маленьких, лицо B1 от 190 до 210 мм, ${gusset}`,
        'Пакет на пределе малой оснастки.');
    }
    return pack('pill-warn', 'Polytex оснастка вне маленьких, средних и больших',
      `Не входит в маленькие, средние и большие. ${gusset}. В калькуляторе четвёртого класса нет, оснастку нужно спросить в цехе.`,
      'Пакет не садится на маленькие, средние и большие.');
  };

  FFS.EMBOSS_ERROR_INK = {
    fill: 'rgba(220,38,38,0.18)',
    hatch: 'rgba(220,38,38,0.65)',
    line: '#dc2626'
  };
  FFS.PERF_OK_INK = { fill: 'rgba(37,99,235,0.11)', dot: '#1d4ed8' };

  FFS.stripHitsGusset = function (b, g) {
    return (b.right > g.s2 && b.left < g.s4) || (b.right > g.s5 && b.left < g.s7);
  };

  // Widths across the web; stock confirmed by owner 2026-12-08.
  FFS.PERF_ROLLERS = Object.freeze([
    Object.freeze({id:'95', width:95, count:6, label:'95 мм'}),
    Object.freeze({id:'73', width:73, count:2, label:'73 мм'}),
    Object.freeze({id:'37', width:37, count:1, label:'37 мм'}),
    Object.freeze({id:'split95', width:95, count:2, label:'10 / 75 / 10 мм'})
  ]);
  FFS.perfRoller = st => FFS.PERF_ROLLERS.find(r => r.id === st.perfRollerId) || null;
  FFS.perfWorkingZones = function(st, v) {
    const b = FFS.getStripBounds(v, st.perfW, st.perfAlign || 'left');
    return st.perfRollerId === 'split95'
      ? [{left:b.left,right:b.left+10,center:b.left+5},{left:b.right-10,right:b.right,center:b.right-5}]
      : [b];
  };
  FFS.perfInventoryChecks = function(st) {
    if (!st.perfOn) return [];
    const count = st.P.filter(v => v !== null).length;
    if (!count) return [];
    const r = FFS.perfRoller(st);
    if (!r) return [{label:'Оснастка перфорации',status:'warn',text:'Ручная ширина: выберите тип ролика из подтверждённого каталога. Наличие не проверено.'}];
    const rows = [];
    if (count > r.count) rows.push({label:'Оснастка перфорации',status:'err',text:'Нужно '+count+' роликов '+r.label+', в наличии '+r.count+'.'});
    return rows;
  };

  FFS.perfStripIsError = function (st, b, g) {
    const web = st || FFS.state;
    const outside = b.left < 0 || b.right > web.B;
    return outside || (!web.perfAllowGusset && FFS.stripHitsGusset(b, g));
  };

  FFS.perfDrawInk = function (st, b, g) {
    return FFS.perfStripIsError(st, b, g) ? FFS.EMBOSS_ERROR_INK : FFS.PERF_OK_INK;
  };

  FFS.EMB_ROLLERS = Object.freeze([Object.freeze({id:'solid62',width:62,label:'62 мм (номинал, 60–63 мм)'}),Object.freeze({id:'split70',width:70,label:'30 / 10 / 30 мм'})]);
  FFS.embRoller = st => FFS.EMB_ROLLERS.find(r => r.id === st.embRollerId) || null;
  FFS.embWorkingZones = function(st,v) {
    const b = FFS.getStripBounds(v,st.embW,st.embAlign);
    return st.embRollerId === 'split70' ? [{left:b.left,right:b.left+30,center:b.left+15},{left:b.right-30,right:b.right,center:b.right-15}] : [b];
  };

  FFS.embossStripIsError = function (st, b, g) {
    const web = st || FFS.state;
    return b.left < 0 || b.right > web.B || FFS.stripHitsGusset(b, g);
  };

  FFS.embossDrawInk = function (st, b, g) {
    return FFS.embossStripIsError(st, b, g) ? FFS.EMBOSS_ERROR_INK : null;
  };

  FFS.pushStripHits = function (rows, name, b, st, g, allowGusset = false) {
    const tol = Math.max(Math.abs(st.B2tolM), Math.abs(st.B2tolP));
    if (b.left < 0 || b.right > st.B) {
      rows.push({ label: `${name}, край полотна`, status: 'err', text: 'Выходит за ширину полотна B' });
      return;
    }
    const hitL = b.right > g.s2 && b.left < g.s4;
    const hitR = b.right > g.s5 && b.left < g.s7;
    if (!allowGusset && (hitL || hitR)) {
      rows.push({ label: `${name} и фальц B2`, status: 'err', text: 'Заходит на фальц B2' });
    } else if (!allowGusset) {
      const gaps = [
        Math.abs(b.right - g.s2), Math.abs(b.left - g.s4),
        Math.abs(b.right - g.s5), Math.abs(b.left - g.s7)
      ];
      const minGap = Math.round(Math.min(...gaps) * 10) / 10;
      if (minGap < tol) {
        rows.push({ label: `${name}, отступ до фальца`, status: 'warn', text: `До фальца ${minGap} мм при допуске ±${tol} мм` });
      }
    }
    if (b.left < g.s1L || b.right > g.s8) {
      const hitT1 = b.left < g.s1L;
      const hitT2 = b.right > g.s8;
      const which = hitT1 && hitT2 ? 'кромки T1 и T2' : hitT1 ? 'кромку T1' : 'кромку T2';
      rows.push({ label: `${name} и кромка`, status: 'err', text: `Заходит на ${which}` });
    } else if (b.left < g.s1L + st.T2) {
      const ov = Math.round((g.s1L + st.T2 - b.left) * 10) / 10;
      rows.push({ label: `${name} и подгиб T2`, status: 'warn', text: `Заходит под подгиб кромки T2 (это поле T2) на ${ov} мм` });
    }
    for (const [nameOfSeam, x] of [['S1', g.seamS1], ['S2', g.seamS2], ['S3', g.seamS3]]) {
      if (st[nameOfSeam] && b.left < x && b.right > x) {
        rows.push({ label: `${name} и шов ${nameOfSeam}`, status: 'err', text: 'Пересекает продольный шов' });
      }
    }
    if (g.channel && b.left < g.channel.right && b.right > g.channel.left && g.channel.width > 0) {
      rows.push({ label: `${name} и воздушный клапан`, status: 'warn', text: 'Заходит в воздушный клапан S1-S3' });
    }
  };

  FFS.markExtent = function (rows, label, x0, x1, y0, y1, st) {
    const web = st || FFS.state;
    const overX = x0 < -0.1 || x1 > web.B + 0.1;
    const overY = y0 < -0.1 || y1 > web.A + 0.1;
    if (overX || overY) {
      rows.push({ label, status: 'err', text: 'Выходит за край полотна' });
    }
  };

  FFS.analyzeEmbossingAndPerf = function (S) {
    const st = S || FFS.state;
    const g = FFS.getGeom(st);
    const rows = g.seamErrors.map(text => ({ label: 'Продольный шов', status: 'err', text }));

    if (FFS.ui.symNote) {
      rows.push({ label: 'Подбор полос', status: 'warn', text: FFS.ui.symNote });
    }

    if (st.embOn) {
      const active = st.E
        .map((v, i) => ({ v, i, b: v !== null ? FFS.getStripBounds(v, st.embW, st.embAlign) : null }))
        .filter(o => o.v !== null)
        .sort((a, b) => a.b.left - b.b.left);

      // Pairwise overlap check between embossing bands
      for (let k = 0; k < active.length - 1; k++) {
        if (active[k].b.right > active[k + 1].b.left + 0.1) {
          rows.push({
            label: `Тиснение E${active[k].i + 1} и E${active[k + 1].i + 1}`,
            status: 'err',
            text: `Перекрытие ${FFS.formatNum(active[k].b.right - active[k + 1].b.left)} мм, полосы заехали друг на друга и стоят рядом на полотне, не по номеру`
          });
        }
      }

      if (st.symMode === 'face_back') {
        const n = active.length;
        for (let k = 0; k < Math.floor(n / 2); k++) {
          const a = active[k], b = active[n - 1 - k];
          const delta = Math.round(((b.b.center - g.xCenter) - (g.xCenter - a.b.center)) * 10) / 10;
          rows.push({
            label: `Тиснение E${a.i + 1} и E${b.i + 1} от оси лица`,
            status: Math.abs(delta) <= 2 ? 'ok' : 'err',
            text: Math.abs(delta) <= 2 ? 'Полосы лица и тыла совпадают' : `Сдвиг ${delta > 0 ? '+' : ''}${delta} мм от оси лица, середины B1. Минус - к кромке T1`
          });
        }
        if (n === 4) {
          const d13 = Math.round(((active[2].b.left - active[0].b.left) - g.halfPerim) * 10) / 10;
          const d24 = Math.round(((active[3].b.left - active[1].b.left) - g.halfPerim) * 10) / 10;
          const ok = Math.abs(d13) <= 2 && Math.abs(d24) <= 2;
          rows.push({
            label: `Лицо и тыл, шаг B1+B2 ${g.halfPerim} мм`,
            status: ok ? 'ok' : 'err',
            text: ok ? 'Совпадают' : `Расхождение ${d13} и ${d24} мм`
          });
        }
      } else if (active.length) {
        rows.push({ label: 'Симметрия тиснения', status: 'muted', text: 'Не требуется' });
      }

      active.forEach(item => {
        FFS.embWorkingZones(st,item.v).forEach((zone,k)=>FFS.pushStripHits(rows, `Тиснение E${item.i + 1}${st.embRollerId === 'split70' ? '.'+(k+1) : ''}`, zone, st, g));
      });
    }

    if (st.perfOn) {
      rows.push(...FFS.perfInventoryChecks(st));
      const pAlign = st.perfAlign || 'left';
      st.P.forEach((v, i) => {
        if (v === null) return;
        const b = FFS.getStripBounds(v, st.perfW, pAlign);
        FFS.perfWorkingZones(st, v).forEach((zone, k) => FFS.pushStripHits(rows, `Перфорация P${i + 1}${st.perfRollerId === 'split95' ? '.'+(k+1) : ''}`, zone, st, g, st.perfAllowGusset));
        for (let j = i + 1; j < st.P.length; j++) {
          if (st.P[j] === null) continue;
          const other = FFS.getStripBounds(st.P[j], st.perfW, pAlign);
          const overlap = Math.min(b.right, other.right) - Math.max(b.left, other.left);
          if (overlap > 0.000001) rows.push({ label: `Перфорация P${i + 1} и P${j + 1}`, status: 'err', text: `Перекрытие ${FFS.formatNum(overlap)} мм, полосы заехали друг на друга` });
        }
      });

      [[0, 1], [2, 3]].forEach(([i, j]) => {
        if (st.P[i] !== null && st.P[j] !== null) {
          const bi = FFS.getStripBounds(st.P[i], st.perfW, pAlign);
          const bj = FFS.getStripBounds(st.P[j], st.perfW, pAlign);
          const delta = Math.round(((bj.center - g.xCenter) - (g.xCenter - bi.center)) * 10) / 10;
          rows.push({
            label: `Перфорация P${i + 1} и P${j + 1} от оси лица`,
            status: Math.abs(delta) <= 2 ? 'ok' : (st.symMode !== 'off' ? 'err' : 'muted'),
            text: Math.abs(delta) <= 2 ? 'Полосы лица и тыла совпадают' : `Сдвиг ${delta > 0 ? '+' : ''}${delta} мм от оси лица, середины B1. Минус - к кромке T1`
          });
        }
      });
    }

    const cutBox = (pat, cx, cy) => {
      const parsed = FFS.parseMatrix(pat);
      if (!parsed.ok || parsed.empty) return null;
      const halfW = ((parsed.cols - 1) * 7) / 2;
      const h = (parsed.rows - 1) * 14 + 9;
      return { x0: cx - halfW, x1: cx + halfW, y0: cy, y1: cy + h };
    };
    const noteMatrix = (label, pat) => {
      const parsed = FFS.parseMatrix(pat);
      if (parsed.ok) return parsed;
      rows.push({ label, status: 'err', print: false, field: label.includes('C2') ? 'cutIntPat' : 'cutExtPat', text: FFS.matrixErrorText(parsed) });
      return null;
    };
    if (st.pmOn) {
      FFS.markExtent(rows, 'Фотометка', st.pmX, st.pmX + st.pmW, st.pmY, st.pmY + st.pmH, st);
    }
    const checkFlap = (label, left, right, permitted) => {
      if (!permitted.some(([a, b]) => left >= a && right <= b)) {
        rows.push({ label, status: 'err', text: 'Обработка выходит за границу клапана' });
      }
    };
    const outer = [g.s1L, g.s2], inner = [g.s7, g.s8];
    if (st.cutExtOn) {
      const parsed = noteMatrix('Внешние разрезы C1/D1', st.cutExtPat);
      const box = parsed && !parsed.empty ? cutBox(st.cutExtPat, st.C1, st.D1) : null;
      if (box) {
        FFS.markExtent(rows, 'Внешние разрезы C1/D1', box.x0, box.x1, box.y0, box.y1, st);
        checkFlap('Внешние разрезы C1/D1', box.x0, box.x1, [outer]);
      }
    }
    if (st.cutIntOn) {
      const parsed = noteMatrix('Внутренние разрезы C2/D2', st.cutIntPat);
      const box = parsed && !parsed.empty ? cutBox(st.cutIntPat, st.C2, st.D2) : null;
      if (box) {
        FFS.markExtent(rows, 'Внутренние разрезы C2/D2', box.x0, box.x1, box.y0, box.y1, st);
        checkFlap('Внутренние разрезы C2/D2', box.x0, box.x1, [inner]);
      }
    }
    if (st.fgOn) {
      checkFlap('Тиснение в клапане F/G', st.F - 14, st.F + 14, [outer, inner]);
      FFS.markExtent(rows, 'Тиснение в клапане F/G', st.F - 14, st.F + 14, st.G, st.G + 95, st);
    }

    if (st.transOn) {
      const tr = FFS.getTransverseGeom(st);
      if (tr.topEnd >= tr.botStart) {
        rows.push({ label: 'Поперечные швы', status: 'err', text: 'Поперечные швы наезжают друг на друга' });
      } else if (tr.safeTop >= tr.safeBot) {
        rows.push({ label: 'Мёртвые зоны по длине', status: 'warn', text: 'Нет чистой зоны для печати' });
      }

      const checkY = (label, y0, y1) => {
        if (y0 < tr.topEnd - 0.1 || y1 > tr.botStart + 0.1) {
          rows.push({ label, status: 'err', text: 'Попадает на поперечный шов' });
        } else if (tr.dz > 0 && (y0 < tr.safeTop - 0.1 || y1 > tr.safeBot + 0.1)) {
          rows.push({ label, status: 'warn', text: 'В мёртвой зоне шва' });
        }
      };

      if (st.pmOn) {
        checkY('Фотометка (по Y)', st.pmY, st.pmY + st.pmH);
      }
      if (st.cutExtOn) {
        const ext = FFS.parseMatrix(st.cutExtPat);
        if (ext.ok && !ext.empty) {
          const hExt = (ext.rows - 1) * 14 + 9;
          checkY('Внешние разрезы C1/D1', st.D1, st.D1 + hExt);
        }
      }
      if (st.cutIntOn) {
        const inn = FFS.parseMatrix(st.cutIntPat);
        if (inn.ok && !inn.empty) {
          const hInt = (inn.rows - 1) * 14 + 9;
          checkY('Внутренние разрезы C2/D2', st.D2, st.D2 + hInt);
        }
      }
      if (st.fgOn) {
        checkY('Тиснение в клапане F/G', st.G, st.G + 95);
      }
    }

    return rows;
  };

  FFS.autoFixSymmetry = function (mode) {
    const st = FFS.state;
    const g = FFS.getGeom(st);
    const W = st.embW;
    const shift = st.embAlign === 'center' ? W / 2 : 0;
    const maxFaceMargin = Math.max(0, Math.floor((st.B1 - 2 * W) / 2) - 2);
    FFS.ui.symNote = '';

    if (!st.embOn) st.embOn = true;

    let e1L, e2L, e3L, e4L;
    if (mode === 'gusset') {
      const m = Math.min(st.symMargin, maxFaceMargin);
      if (st.symMargin > maxFaceMargin) FFS.ui.symNote = `Отступ уменьшен до ${m} мм, иначе тиснение не входит в лицо B1`;
      e1L = g.s2 - m - W;
      e2L = g.s4 + m;
      e3L = g.s5 - m - W;
      e4L = g.s7 + m;
    } else {
      const curE1 = st.E[0] !== null ? st.E[0] : 30;
      const rawE1L = FFS.getStripBounds(curE1, W, st.embAlign).left;
      let dGusset = g.s2 - (rawE1L + W);
      if (dGusset > maxFaceMargin) {
        dGusset = maxFaceMargin;
        FFS.ui.symNote = `Тиснение E1 сдвинуто, отступ не больше ${maxFaceMargin} мм, чтобы полосы не наезжали`;
      } else if (dGusset < 0) {
        dGusset = 0;
        FFS.ui.symNote = 'Тиснение E1 сдвинуто к границе фальца';
      }
      e1L = g.s2 - dGusset - W;
      e2L = g.s4 + dGusset;
      e3L = g.s5 - dGusset - W;
      e4L = g.s7 + dGusset;
    }

    const lim = v => Math.round(clamp(v, 0, Math.max(0, st.B - W)) + shift);
    st.E[0] = lim(e1L);
    st.E[1] = lim(e2L);
    st.E[2] = lim(e3L);
    st.E[3] = lim(e4L);


    if (typeof FFS.syncStateToInputs === 'function') FFS.syncStateToInputs();
    if (typeof FFS.updateAll === 'function') FFS.updateAll(false);
  };

  FFS.autoFixPerfSymmetry = function () {
    const st = FFS.state;
    const g = FFS.getGeom(st);
    const W = st.perfW;
    const pAlign = st.perfAlign || 'left';
    const shift = pAlign === 'center' ? W / 2 : 0;
    const roller = FFS.perfRoller(st);
    const notes = [];
    // Validate each proposed change atomically, retaining manually entered positions on failure.
    const propose = (changes, description) => {
      const next = st.P.slice();
      for (const [index, value] of changes) next[index] = value;
      const count = next.filter(v => v !== null).length;
      if (roller && count > roller.count) {
        notes.push(`${description}: нужно ${count} роликов ${roller.label}, в наличии ${roller.count}. Координаты не изменены.`);
        return false;
      }
      for (const [index, value] of changes) {
        const bounds = FFS.getStripBounds(value, W, pAlign);
        const checks = [];
        FFS.perfWorkingZones(st, value).forEach(b => FFS.pushStripHits(checks, '', b, st, g, st.perfAllowGusset));
        const overlaps = next.some((v, j) => {
          if (v === null || j === index) return false;
          const other = FFS.getStripBounds(v, W, pAlign);
          return Math.min(bounds.right, other.right) - Math.max(bounds.left, other.left) > 0.000001;
        });
        if (overlaps || checks.some(row => row.status === 'err')) {
          notes.push(`${description}: нет свободного места без пересечений. Координаты не изменены.`);
          return false;
        }
      }
      for (const [index, value] of changes) st.P[index] = value;
      return true;
    };
    const mirrorTo = (src, dst) => {
      const original = FFS.getStripBounds(st.P[src], W, pAlign);
      const left = 2 * g.xCenter - original.right;
      propose([[dst, left + shift]], `Для перфорации P${src + 1} → P${dst + 1}`);
    };

    FFS.ui.symNote = '';
    st.perfOn = true;
    [[0, 1], [2, 3]].forEach(([i, j]) => {
      if (st.P[i] !== null) mirrorTo(i, j);
      else if (st.P[j] !== null) mirrorTo(j, i);
      else if (i === 0) {
        const margin = Math.max(st.symMargin, Math.abs(st.B2tolM), st.B2tolP);
        const left = st.perfAllowGusset && W <= st.B2 ? g.s2 + (st.B2 - W) / 2 : g.s4 + margin;
        const right = 2 * g.xCenter - left - W;
        if (right < left + W) {
          notes.push('Для двух отдельных полос недостаточно места. Укажите координаты вручную.');
        } else {
          propose([[0, left + shift], [1, right + shift]], 'Для перфорации P1 и P2');
        }
      }
    });
    FFS.ui.symNote = notes.join(' ');

    if (typeof FFS.syncStateToInputs === 'function') FFS.syncStateToInputs();
    if (typeof FFS.updateAll === 'function') FFS.updateAll(false);
  };

  // Sequential folding of the side walls, lips and gussets.
  // Stage 1 (0..50%): side walls lift. Inner lip T2 (32 mm, right edge, B4) closes first.
  // Outer lip T1 (8 mm, left edge, B3) closes second and sits outside it (-gap), so the
  // 8 mm edge covers the 32 mm edge.
  // Stage 2 (50..100%): tuck the M-gussets inward.
  // Зеркало отражает профиль по X после формулы. Выключено - кромка T1 слева.
  // Включено - T1 справа, свободный край внешнего клапана смотрит влево, как на чертеже.
  FFS.evalProfile = function (s, fold01, S, geometry) {
    const st = S || FFS.state;
    const g = geometry || FFS.getGeom(st);
    const point = unfoldProfile(s, fold01, st, g);
    if (point.pictureZ == null) point.pictureZ = 0;
    if (st.mirror2d) point.x = -point.x;
    return point;
  };

  // Display only: never used by order validation or the calculation profile.
  // Nominal spacing is illustrative, not measured film thickness.
  FFS.evalDisplayProfile = function (s, fold01, S, geometry, mode) {
    if (mode !== 'compact') return FFS.evalProfile(s, fold01, S, geometry);
    const st = S || FFS.state;
    const g = geometry || FFS.getGeom(st);
    const point = unfoldProfile(s, fold01, st, g, true);
    if (point.pictureZ == null) point.pictureZ = 0;
    if (st.mirror2d) point.x = -point.x;
    return point;
  };

  function unfoldProfile(s, fold01, st, g, compact = false) {
    const p1Side = smoothstep(0.00, 0.24, fold01);
    const p1In   = smoothstep(0.16, 0.36, fold01);
    const p1Out  = smoothstep(0.36, 0.50, fold01);
    const p2     = smoothstep(0.50, 1.00, fold01);

    const halfB1 = st.B1 / 2;
    const halfB2 = st.B2 / 2;
    const s4 = g.s4;
    const s5 = g.s5;

    const gap = compact ? 0.2 : Math.min(2.4, Math.max(0.8, st.B2 * 0.08));
    const minDepth = compact ? 0.6 : Math.max(gap * 3.0, Math.min(14.0, st.B2 * 0.25));
    const sinMin = clamp(minDepth / Math.max(st.B2, 10.0), compact ? 0 : 0.04, 0.45);
    const alphaMax = Math.PI - Math.asin(sinMin);
    const alpha = (Math.PI / 2) + p2 * (alphaMax - Math.PI / 2);

    const theta1 = p1Side * alpha;
    const theta2 = p1Side * (Math.PI - alpha);
    const theta3In  = theta2 + p1In  * (Math.PI - theta2);
    const theta3Out = theta2 + p1Out * (Math.PI - theta2);

    if (s >= s4 && s <= s5) {
      return { x: -halfB1 + (s - s4), z: 0 };
    }
    if (s > s5) {
      const u = s - s5;
      if (u <= halfB2) {
        return { x: halfB1 + u * Math.cos(theta1), z: -u * Math.sin(theta1) };
      }
      if (u <= st.B2) {
        const d = u - halfB2;
        return {
          x: halfB1 + halfB2 * Math.cos(theta1) + d * Math.cos(theta2),
          z: -halfB2 * Math.sin(theta1) - d * Math.sin(theta2)
        };
      }
      const d = u - st.B2;
      const x0 = halfB1 + halfB2 * (Math.cos(theta1) + Math.cos(theta2));
      const z0 = -halfB2 * (Math.sin(theta1) + Math.sin(theta2));
      const edge = Math.max(0, d - g.b4Eff);
      // If the straight inner edge would reach the opposite wall, tuck T2
      // at its existing crease before the inner flap starts to close.
      const tuck = g.b4Eff + st.T2 > st.B1 ? smoothstep(0, 0.16, fold01) * (Math.PI - 0.08) : 0;
      // Клапан шире лица. Лишняя длина складывается обратно кусками по B1,
      // пока внутренний клапан закрывается. Порядок тот же: сначала этот клапан, потом внешний.
      if (g.b4Eff > st.B1) {
        const seg = Math.max(st.B1, 1);
        // Ровно 180°, чтобы обратный ход шёл по тому же клапану и не задевал фальц.
        const foldBack = smoothstep(0, 0.16, fold01) * Math.PI;
        let remaining = d;
        let x = x0;
        let z = z0;
        let i = 0;
        while (remaining > 1e-6 && i < 40) {
          const step = Math.min(seg, remaining);
          const ang = theta3In + (i % 2 ? foldBack : 0);
          x += step * Math.cos(ang);
          z -= step * Math.sin(ang);
          remaining -= step;
          i++;
        }
        return { x, z };
      }
      return {
        x: x0 + (d - edge) * Math.cos(theta3In) + edge * Math.cos(theta3In + tuck),
        z: z0 - (d - edge) * Math.sin(theta3In) - edge * Math.sin(theta3In + tuck)
      };
    }
    const u = s4 - s;
    if (u <= halfB2) {
      return { x: -halfB1 - u * Math.cos(theta1), z: -u * Math.sin(theta1) };
    }
    if (u <= st.B2) {
      const d = u - halfB2;
      return {
        x: -halfB1 - halfB2 * Math.cos(theta1) - d * Math.cos(theta2),
        z: -halfB2 * Math.sin(theta1) - d * Math.sin(theta2)
      };
    }
    const d = u - st.B2;
    const x0 = -halfB1 - halfB2 * (Math.cos(theta1) + Math.cos(theta2));
    const z0 = -halfB2 * (Math.sin(theta1) + Math.sin(theta2));
    const outZ = -gap * p1Out * Math.min(1.0, d / 10.0);
    return {
      x: x0 - d * Math.cos(theta3Out),
      z: z0 - d * Math.sin(theta3Out) + outZ,
      pictureZ: outZ
    };
  }

  // Самопересечение расчётного профиля. Текст предупреждения фиксирован.
  // pictureZ - только зазор рисунка внешнего клапана, формулу хода не меняет.
  FFS.PROFILE_CROSSING_TEXT = 'Обнаружено самопересечение расчётного профиля упаковки. Проверьте геометрические параметры';

  // cross - отрезки пересекаются внутри. touch - касание в вершине или на краю.
  // null - параллель, совмещение кромок или мимо. Соседние отрезки сюда не передаются.
  FFS.classifySegmentPair = function (a, b, c, d) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const ex = d.x - c.x, ez = d.z - c.z;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-8) return null;
    const t = ((c.x - a.x) * ez - (c.z - a.z) * ex) / det;
    const u = ((c.x - a.x) * dz - (c.z - a.z) * dx) / det;
    const touch = 1e-6;
    const on = v => v >= -touch && v <= 1 + touch;
    if (!on(t) || !on(u)) return null;
    const inside = v => v > touch && v < 1 - touch;
    const point = { x: a.x + t * dx, z: a.z + t * dz, t, u };
    point.kind = inside(t) && inside(u) ? 'cross' : 'touch';
    return point;
  };

  function profileCuts(st, g, end) {
    const cuts = [0, Math.max(0, g.s2 - 10), g.s2, g.s2 + st.B2 / 2, g.s4, g.s5,
      g.s5 + st.B2 / 2, g.s7, g.s8, end];
    if (g.b4Eff > st.B1) {
      for (let s = g.s7 + st.B1; s < g.s8 - 0.05 && s < end; s += st.B1) cuts.push(s);
    }
    return [...new Set(cuts.filter(x => x >= 0 && x <= end + 1e-9))].sort((a, b) => a - b);
  }

  function firstCrossing(points) {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1];
      if ((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z) < 1e-12) continue;
      for (let j = i + 2; j + 1 < points.length; j++) {
        const hit = FFS.classifySegmentPair(a, b, points[j], points[j + 1]);
        if (!hit || hit.kind !== 'cross') continue;
        return {
          x: hit.x,
          z: hit.z,
          segments: [[a.s, b.s], [points[j].s, points[j + 1].s]]
        };
      }
    }
    return null;
  }

  function profilePoints(st, g, fold, end, geometric) {
    return profileCuts(st, g, end).map(s => {
      const p = FFS.evalProfile(s, fold, st, g);
      return { s, x: p.x, z: geometric ? p.z - (p.pictureZ || 0) : p.z };
    });
  }

  // kind geometry - профиль пакета длиной sumB без зазора рисунка сам себя пересёк.
  // kind picture - пересечение есть только у рисунка: зазор слоёв или хвост полотна шире суммы.
  // Касание, совмещение кромок и штатный нахлёст без пересечения отрезков сюда не попадают.
  FFS.profileSelfCrossing = function (st, g, fold) {
    const geom = g || FFS.getGeom(st);
    const end = geom.sumB;
    const geometric = firstCrossing(profilePoints(st, geom, fold, end, true));
    if (geometric) return { kind: 'geometry', ...geometric };
    const drawn = firstCrossing(profilePoints(st, geom, fold, end, false));
    if (drawn) return { kind: 'picture', ...drawn };
    const span = FFS.filmSpan(st, geom);
    if (span > end + 1e-6) {
      const extra = firstCrossing(profilePoints(st, geom, fold, span, false));
      if (extra) return { kind: 'picture', ...extra };
    }
    return null;
  };

  FFS.profileCrossingWarning = function (st, g) {
    const geom = g || FFS.getGeom(st);
    for (let i = 0; i <= 200; i++) {
      const hit = FFS.profileSelfCrossing(st, geom, i / 200);
      if (hit && hit.kind === 'geometry') {
        return { label: 'Профиль сечения', status: 'warn', text: FFS.PROFILE_CROSSING_TEXT };
      }
    }
    return null;
  };

  // The profile is piecewise linear between these creases and the outer layer ramp.
  FFS.profileIntersection = function (st, g, fold) {
    const end = FFS.filmSpan(st, g);
    const cuts = [0, Math.max(0, g.s2 - 10), g.s2, g.s2 + st.B2 / 2, g.s4, g.s5,
      g.s5 + st.B2 / 2, g.s7, g.s8, end];
    if (g.b4Eff > st.B1) {
      for (let s = g.s7 + st.B1; s < g.s8 - 0.05; s += st.B1) cuts.push(s);
    }
    const ends = [...new Set(cuts.filter(x => x >= 0 && x <= end))].sort((a, b) => a - b);
    const points = ends.map(x => FFS.evalProfile(x, fold, st, g));
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      for (let j = i + 2; j + 1 < points.length; j++) {
        const c = points[j], d = points[j + 1];
        const ex = d.x - c.x, ez = d.z - c.z;
        const det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-8) continue;
        const t = ((c.x - a.x) * ez - (c.z - a.z) * ex) / det;
        const u = ((c.x - a.x) * dz - (c.z - a.z) * dx) / det;
        if (t > 1e-7 && t < 1 - 1e-7 && u > 1e-7 && u < 1 - 1e-7) {
          return { x: a.x + t * dx, z: a.z + t * dz };
        }
      }
    }
    return null;
  };

  // Split 7 rigid panels at the 6 sharp creases so every face has crisp un-averaged 3D normals
  FFS.getProfilePanels = function (S) {
    const st = S || FFS.state;
    const g = FFS.getGeom(st);
    const maxS = FFS.filmSpan(st, g);
    const cuts = [0, g.s2, g.s2 + st.B2 / 2, g.s4, g.s5, g.s5 + st.B2 / 2, g.s7, maxS];
    if (g.b4Eff + st.T2 > st.B1 && g.s8 > g.s7 && g.s8 < maxS) cuts.splice(-1, 0, g.s8);
    const panels = [];

    for (let i = 0; i < cuts.length - 1; i++) {
      const a = clamp(cuts[i], 0, maxS);
      const b = clamp(cuts[i + 1], 0, maxS);
      if (b - a < 0.05) continue;

      const set = new Set([a, b]);
      // Kink where the outer 8 mm lip T1 finishes stepping outside the inner one.
      if (i === 0 && g.s2 - 10 > a && g.s2 - 10 < b) {
        set.add(g.s2 - 10);
        if (g.s1L > a && g.s1L < b) set.add(g.s1L);
      }
      if (i >= 6) {
        if (g.seamS1 > a && g.seamS1 < b) set.add(g.seamS1);
        if (g.s8 > a && g.s8 < b) set.add(g.s8);
        if (g.b4Eff > st.B1) {
          // unfoldProfile continues the alternating folds through the full drawn
          // span, including the excess web after B4/T2 on unbalanced orders.
          for (let k = 1; k < 40; k++) {
            const s = g.s7 + k * st.B1;
            if (s >= b) break;
            if (s > a) set.add(s);
          }
        }
      }
      const nSub = (i === 0 || i === 3 || i === 6) ? 10 : 3;
      for (let k = 1; k < nSub; k++) {
        set.add(a + (b - a) * (k / nSub));
      }
      panels.push(Array.from(set).sort((u, v) => u - v));
    }
    return panels;
  };
})(window);
