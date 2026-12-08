(function (root) {
  'use strict';

  const FFS = root.FFS;
  const $ = FFS.$;
  const number = FFS.formatNum;
  const dimensions = ['A', 'B', 'B1', 'B2', 'B3', 'B4', 'T1', 'T2'];
  const dimensionNames = {
    A: 'A, длина пакета',
    B: 'B, ширина полотна',
    B1: 'B1, ширина лица',
    B2: 'B2, фальц',
    B3: 'B3, внешний клапан',
    B4: 'B4, внутренний клапан',
    T1: 'T1, наружная кромка',
    T2: 'T2, внутренняя кромка'
  };
  let exampleTitle = 'Учебный пример';
  // 35 мм — текущий шаг форсунок станка. Только текст справки, не формула положения шва.
  const nozzlePitchNote = 'Номинал соседних швов 35 мм, S3 и S1 70 мм. Отклонение активных швов - предупреждение, не ошибка, координаты сами не сдвигаются. Сдвиг S3 0 мм, набранный руками, ставит шов на край внутреннего клапана B4.';
  let savedState, savedArtwork, orderExample = false, storedOnlyInSession = false;
  let currentChecks = [];

  function orderName() {
    return FFS.getPresetById(FFS.ui.activePresetId)?.name || (orderExample ? exampleTitle : 'Лист без заказа');
  }

  function describeExample(s) {
    const tr = FFS.getTransverseGeom(s);
    const title = 'Учебный пример';
    const note = `Учебный пример, не заказ из производства. Ширина полотна B ${number(s.B)} мм, длина пакета A ${number(s.A)} мм, чистая высота шага ${number(tr.effA)} мм. Лицо B1 ${number(s.B1)} мм, два фальца B2 по ${number(s.B2)} мм, внутренний клапан B4 ${s.autoB4 ? 'считается сам из остатка ширины' : number(s.B4) + ' мм'}. Фотометка шириной ${number(s.pmW)} мм и высотой ${number(s.pmH)} мм, отступ от кромки T1 ${number(s.pmX)} мм, от верхнего края ${number(s.pmY)} мм. Упражнение специально показывает ошибку: задайте ширину B 830 мм и откройте Проверка. Верните ширину B ${number(s.B)} мм, и эти строки пропадут.`;
    return { title, note };
  }

  FFS.hasOrderChanges = function () {
    return savedState !== JSON.stringify(FFS.state) || savedArtwork !== FFS.artwork.source;
  };

  FFS.rememberOrder = function ({ example = false, sessionOnly = false } = {}) {
    savedState = JSON.stringify(FFS.state);
    savedArtwork = FFS.artwork.source;
    orderExample = example;
    storedOnlyInSession = sessionOnly;
    FFS.updateOrderHeader();
  };

  FFS.updateOrderHeader = function () {
    $('order-name').textContent = orderName();
    const dirty = FFS.hasOrderChanges();
    $('order-status').textContent = dirty ? 'Изменён, не сохранён'
      : storedOnlyInSession ? 'Сохранён только в этой сессии'
      : FFS.ui.activePresetId ? 'Сохранён в этом браузере'
      : (orderExample ? 'Учебный пример, не заказ' : 'Пустой лист, не сохранён');
    $('order-status').classList.toggle('unsaved', dirty || storedOnlyInSession);
    $('example-note').hidden = !orderExample;
    $('btn-save-copy').disabled = !FFS.ui.activePresetId && !orderExample;
  };

  FFS.confirmOrderChange = function (purpose) {
    if (!FFS.hasOrderChanges()) return true;
    const text = {
      reset: 'Лист не сохранён. Новый расчёт сотрёт текущие числа и откроет пустой лист, не заказ из списка.',
      example: 'Лист не сохранён. Открыть учебный пример? Текущие числа сбросятся.',
      open: 'Лист не сохранён. Открыть выбранный заказ? Текущие числа сбросятся.'
    }[purpose] || 'Лист не сохранён. Продолжить и сбросить текущие числа?';
    return root.confirm(text);
  };

  function openExample() {
    if (!FFS.confirmOrderChange('example')) return;
    FFS.loadDefaultTemplate();
    Object.assign(FFS.state, { transOn: true, pmOn: true, pmX: 60, pmY: 70 });
    const copy = describeExample(FFS.state);
    exampleTitle = copy.title;
    $('example-note').textContent = copy.note;
    FFS.syncStateToInputs();
    FFS.rememberOrder({ example: true });
    FFS.switchTab('geo', $('tab-btn-geo'));
    FFS.updateAll(true);
  }

  function fieldFor(row) {
    if (row.field) return row.field;
    const strip = row.label.match(/[EP][1-5](?!\d)/);
    if (strip) return strip[0];
    if (row.label.includes('C1/D1')) return 'C1';
    if (row.label.includes('C2/D2')) return 'C2';
    if (row.label.includes('F/G')) return 'F';
    if (row.label.startsWith('Фотометка')) return row.label.includes('по Y') ? 'pmY' : 'pmX';
    if (row.label === 'Подбор полос' || row.label.startsWith('Лицо и тыл')) return 'symMargin';
    if (row.label.startsWith('Поперечные')) return 'topSeal';
    if (row.label.startsWith('Мёртвые')) return 'deadZone';
    if (row.label.includes('рисунка') || row.label === 'Пропорции макета') return 'om-file';
    return '';
  }

  function focusField(key) {
    let field = $('in-' + key);
    if (key === 'om-file') field = $('om-dropzone');
    if (field?.disabled && (key === 'B4' || key === 'B')) field = $('in-auto' + key);
    const tab = field?.closest('.tab-body');
    if (!tab) return;
    const name = tab.id.slice(4);
    FFS.switchTab(name, $('tab-btn-' + name));
    const disclosure = field.closest('details');
    if (disclosure) disclosure.open = true;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center', inline: 'nearest' });
    FFS.highlightDimension(dimensions.includes(key) ? key : '');
  }

  function severity(row) {
    return { err: 'Ошибка', warn: 'Предупреждение', pending: 'Не проверено', ok: 'В порядке', muted: 'Справка' }[row.status];
  }

  FFS.orderCheckStatus = function (rows) {
    const errors = rows.filter(r => r.status === 'err').length;
    const warnings = rows.filter(r => r.status === 'warn').length;
    // «Не проверено» и справка, включая шаг форсунок 35 мм, в счётчик не входят.
    if (errors) return { text: 'Есть ошибки', count: errors, tone: 'err' };
    if (warnings) return { text: 'Есть предупреждения', count: warnings, tone: 'warn' };
    return { text: 'Размеры сходятся', count: 0, tone: 'ok' };
  };

  function checkStatus(rows) {
    return FFS.orderCheckStatus(rows);
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  FFS.renderOrderChecks = function (rows) {
    const state = FFS.state;
    currentChecks = [...rows];
    if (state.S1 && !FFS.hasArtwork()) currentChecks.push({
      label: 'Стык рисунка на шве S1', status: 'pending', field: 'om-file',
      text: 'Загрузите макет. Сравнятся цвет у наружного края T1 и у линии S1. Это одна пара шва, не второй шов. В счётчик замечаний эта строка не входит.'
    });
    if (FFS.hasArtwork()) {
      const deviation = FFS.artworkProportionDeviation(state);
      if (deviation > 3.5) currentChecks.push({
        label: 'Пропорции макета', status: 'warn', text: `Макет отличается от ширины B и длины A на ${deviation.toFixed(1)}%. Проверьте рамку обрезки.`, field: 'omCropL'
      });
    }
    for (const [enabled, strips, label, field] of [
      [state.embOn, state.E, 'Тиснение E1-E5', 'E1'], [state.perfOn, state.P, 'Перфорация P1-P4', 'P1']
    ]) {
      if (enabled && strips.every(value => value === null)) {
        currentChecks.push({
          label, status: 'warn', field,
          text: label.startsWith('Тиснение')
            ? 'Тиснение включено, а координаты E1-E5 пустые. Задайте полосы.'
            : 'Перфорация включена, а координаты P1-P4 пустые. Задайте полосы.'
        });
      }
    }
    currentChecks.push({ label: 'Шаг форсунок', status: 'muted', text: nozzlePitchNote });
    const rank = { err: 0, warn: 1, pending: 2, ok: 3, muted: 4 };
    currentChecks.sort((a, b) => rank[a.status] - rank[b.status]);
    const status = checkStatus(currentChecks);
    const summary = $('order-check-summary');
    summary.className = 'pill pill-' + status.tone;
    summary.textContent = status.text;
    const shortcut = $('btn-order-check');
    shortcut.className = 'btn pill-' + status.tone;
    shortcut.textContent = status.count ? `Проверка заказа · ${status.count}` : 'Проверка заказа';

    const list = $('sym-list');
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.check : null;
    const items = currentChecks.map(row => {
      const key = fieldFor(row);
      const item = element(key ? 'button' : 'div', '', row.status === 'muted' ? 'check-ref' : 'check-item');
      if (key) {
        item.type = 'button';
        item.dataset.check = `${key}:${row.label}:${row.text}`;
        item.addEventListener('click', () => focusField(key));
      }
      const label = element('strong', row.label);
      const text = element('span', `${severity(row)} · ${row.text}`, 'sym-' + row.status);
      item.append(label, text);
      return item;
    });
    list.replaceChildren(...items);
    if (focused) items.find(item => item.dataset.check === focused)?.focus({ preventScroll: true });
  };

  function printRows(rows) {
    const table = element('table');
    const body = table.createTBody();
    for (const [label, value] of rows) {
      const row = body.insertRow();
      const header = element('th', label);
      header.scope = 'row';
      row.append(header);
      row.insertCell().textContent = value;
    }
    return table;
  }

  function mm(value) { return `${number(value)} мм`; }

  function printOperations(s, g) {
    const items = [];
    for (const key of ['S3', 'S2', 'S1']) {
      if (!s[key]) continue;
      const s3shift = FFS.formatS3Shift(s) === FFS.S3_ON_S1 ? ', шов на S1' : `, сдвиг ${mm(s.S3off)}`;
      const shift = key === 'S2' ? `, сдвиг ${mm(s.S2off)}` : key === 'S3' ? s3shift : '';
      items.push([`Продольный шов ${key}`, `от наружного края T1 ${mm(g['seam' + key])}${shift}`]);
    }
    const channelInfo = FFS.describeChannel(s, g);
    if (channelInfo) items.push(['Воздушный клапан', channelInfo.text]);
    if (s.transOn) items.push(['Поперечные швы', `Верх ${mm(s.topSeal)} · низ ${mm(s.botSeal)} · мёртвая зона ${mm(s.deadZone)}`]);
    for (const [enabled, strips, width, align, label, prefix] of [
      [s.embOn, s.E, s.embW, s.embAlign, 'Тиснение', 'E'],
      [s.perfOn, s.P, s.perfW, s.perfAlign, 'Перфорация', 'P']
    ]) {
      if (!enabled) continue;
      const coords = strips.flatMap((v, i) => v === null ? [] : [`${prefix}${i + 1} = ${mm(v)}`]);
      items.push([label, `${coords.join(' · ') || 'Координаты не заданы'}. Ширина ${mm(width)}. Привязка ${align === 'center' ? 'по центру' : 'по краю'}.`]);
    }
    if (s.embOn) {
      const roller = FFS.embRoller(s);
      items.push(['Ролики тиснения', roller ? roller.label + ' · количество в наличии не подтверждено' : 'Ручная ширина; тип оснастки не подтверждён']);
    }
    if (s.perfOn) {
      const roller = FFS.perfRoller(s);
      items.push(['Ролики перфорации', roller ? roller.label + ' · требуется ' + s.P.filter(v=>v!==null).length + ' из ' + roller.count + ' шт.' : 'Ручная ширина; наличие не проверено']);
    }
    if (s.cutExtOn) {
      const parsed = FFS.parseMatrix(s.cutExtPat);
      if (parsed.ok && !parsed.empty) items.push(['Внешние разрезы', `C1 = ${mm(s.C1)} · D1 = ${mm(s.D1)} · ${s.cutExtPat}`]);
    }
    if (s.cutIntOn) {
      const parsed = FFS.parseMatrix(s.cutIntPat);
      if (parsed.ok && !parsed.empty) items.push(['Внутренние разрезы', `C2 = ${mm(s.C2)} · D2 = ${mm(s.D2)} · ${s.cutIntPat}`]);
    }
    if (s.fgOn) items.push(['Тиснение в клапане', `F = ${mm(s.F)} · G = ${mm(s.G)}`]);
    if (s.pmOn) items.push(['Фотометка', `размер ${number(s.pmW)} × ${mm(s.pmH)}, от кромки T1 ${mm(s.pmX)}, от верхнего края ${mm(s.pmY)}`]);
    return items.length ? items : [['Обработка', 'Выключена']];
  }

  FFS.preparePrintSheet = function () {
    FFS.updateBadgesAndSummary();
    const s = FFS.state, g = FFS.getGeom(s);
    const sheet = $('print-sheet');
    const heading = element('h1', orderName());
    const sub = element('p', `Лист расчёта FFS · ${new Date().toLocaleDateString('ru-RU')}`);
    const drawing = FFS.makePrintDrawing();
    drawing.className = 'print-drawing';
    drawing.setAttribute('aria-label', '2D-развёртка полотна');
    const sizeList = element('dl', '', 'print-dimensions');
    for (const key of dimensions) {
      const pair = element('div');
      const shown = key === 'B4' && s[key] < 0
        ? `не хватает ${number(-s[key])} мм полотна`
        : mm(s[key]);
      pair.append(element('dt', dimensionNames[key]), element('dd', shown));
      sizeList.append(pair);
    }
    const schemeName = s.scheme === 'A2' ? 'A2, печать перевёрнута на 180°' : 'A1, печать прямо';
    const balance = FFS.assessWidthBalance(s.B, g.sumB).printText;
    const back = FFS.assessBackClosure(g.backOverlap).printText;
    const tooling = FFS.evalPolytexTooling(s);
    const facts = [
      ['Ширина B', balance],
      ['Предел ширины ФФМ', FFS.machineWidthError(s.B)?.text || 'Не превышает 1500 мм'],
      ['Тыл и фальцы', back],
      ['Оснастка Polytex', tooling.text]
    ];
    const channelInfo = FFS.describeChannel(s, g);
    if (channelInfo) facts.push(['Воздушный клапан', channelInfo.text]);
    const coords = element('p', `Размеры в мм. Отсчёт шва идёт от наружного края кромки T1, это не отдельная ось. По длине отсчёт от верхнего края. Ориентация печати ${schemeName}. Кромка T1 ${s.t1InB3 ? 'входит' : 'не входит'} в клапан B3. Кромка T1 на чертеже ${s.mirror2d ? 'справа' : 'слева'}.`);
    const status = checkStatus(currentChecks);
    const findings = currentChecks.filter(row => row.status !== 'muted' && row.print !== false).map(row => [severity(row), `${row.label} · ${row.text}`]);
    const notes = currentChecks.filter(row => row.status === 'muted').map(row => [severity(row), `${row.label} · ${row.text}`]);
    const children = [heading, sub, drawing, sizeList, coords,
      element('h2', 'Швы и обработка'), printRows(printOperations(s, g)),
      element('h2', 'Сводка с экрана'), printRows(facts),
      element('h2', `Проверка · ${status.text}`), printRows(findings.length ? findings : [['Размеры', 'Замечаний нет']])];
    if (notes.length) children.push(element('h2', 'Справка, не ошибка'), printRows(notes));
    sheet.replaceChildren(...children);
  };

  FFS.printOrder = function () {
    FFS.preparePrintSheet();
    root.print();
  };

  FFS.initOrders = function () {
    $('btn-new-order').addEventListener('click', () => {
      if (!FFS.confirmOrderChange('reset')) return;
      FFS.loadDefaultTemplate();
      FFS.switchTab('geo', $('tab-btn-geo'));
      $('in-A').focus();
    });
    $('btn-example').addEventListener('click', openExample);
    $('btn-order-check').addEventListener('click', () => FFS.switchTab('check', $('tab-btn-check')));
    const dropzone = $('om-dropzone');
    dropzone.tabIndex = 0;
    dropzone.setAttribute('role', 'button');
    dropzone.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      FFS.triggerUploadOM();
    });
    document.querySelector('aside').addEventListener('focusin', e => {
      const key = e.target.id.replace(/^in-(auto)?/, '');
      FFS.highlightDimension(dimensions.includes(key) ? key : '');
    });
    document.querySelector('aside').addEventListener('focusout', e => {
      if (!e.relatedTarget?.closest('aside')) FFS.highlightDimension('');
    });
    root.addEventListener('beforeprint', FFS.preparePrintSheet);
  };
})(window);
