(function (root) {
  'use strict';

  const FFS = root.FFS;
  const $ = FFS.$;
  const clamp = FFS.clamp;

  FFS.switchTab = function (name, btn) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-body').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    if (typeof FFS.highlightDimension === 'function') FFS.highlightDimension('');
    $('tab-' + name).classList.add('active');
  };

  FFS.setViewMode = function (mode) {
    const ws = $('workspace');
    ws.classList.remove('mode-2d', 'mode-3d');
    if (mode === '2d') ws.classList.add('mode-2d');
    if (mode === '3d') ws.classList.add('mode-3d');
    ['split', '2d', '3d'].forEach(m => $('vm-' + m).classList.toggle('active', m === mode));
    setTimeout(() => { FFS.resize2D(); FFS.resize3D(); }, 20);
  };

  let toastTimer = null;
  FFS.showToast = function (msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  };

  FFS.renderPresetSelect = function () {
    const sel = $('preset-select');
    const delBtn = $('btn-del-preset');
    if (!sel) return;

    sel.innerHTML = '';
    const baseOpt = document.createElement('option');
    baseOpt.value = '';
    baseOpt.textContent = FFS.savedPresets.length ? 'Выбрать заказ…' : 'Нет сохранённых заказов';
    baseOpt.disabled = true;
    sel.appendChild(baseOpt);

    FFS.savedPresets.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.name} (${p.data.B}×${p.data.A})`;
      sel.appendChild(opt);
    });

    sel.value = FFS.ui.activePresetId || '';
    if (delBtn) delBtn.disabled = !FFS.ui.activePresetId;
  };

  FFS.loadDefaultTemplate = function () {
    FFS.restoreArtwork(null);
    FFS.state = FFS.cloneDefaultState();
    FFS.ui.activePresetId = '';
    FFS.ui.symNote = '';
    FFS.renderPresetSelect();
    FFS.syncStateToInputs();
    FFS.rememberOrder();
    FFS.reset2DView();
    FFS.updateAll(true);
  };

  FFS.applySavedPreset = function (id) {
    if (!id) {
      FFS.loadDefaultTemplate();
      return;
    }
    const preset = FFS.getPresetById(id);
    if (!preset) {
      FFS.loadDefaultTemplate();
      return;
    }
    FFS.restoreArtwork(preset.artwork || null);
    FFS.state = FFS.sanitizeState(preset.data);
    FFS.ui.activePresetId = preset.id;
    FFS.ui.symNote = '';
    FFS.renderPresetSelect();
    FFS.syncStateToInputs();
    FFS.rememberOrder();
    FFS.reset2DView();
    FFS.updateAll(true);
    FFS.showToast(`Загружен заказ ${preset.name}`);
  };

  let saveCopy = false;
  let saving = false;

  function saveNameError() {
    const name = $('preset-name-input').value.trim();
    if (!name) return 'Укажите название заказа.';
    const existing = FFS.findPresetByName(name);
    if (existing && (saveCopy || existing.id !== FFS.ui.activePresetId)) {
      return 'Заказ с таким названием уже существует. Укажите другое название.';
    }
    return '';
  }

  function updateSaveModalHint() {
    const error = saveNameError();
    $('preset-save-hint').textContent = error || 'Заказ и макет сохраняются в этом браузере.';
    $('preset-save-hint').classList.toggle('overwrite', Boolean(error));
    $('btn-confirm-save').disabled = Boolean(error) || saving;
  }

  FFS.openSavePresetModal = function (copy = false) {
    if (saving || $('btn-save-preset').disabled) return;
    const modal = $('preset-modal');
    const inp = $('preset-name-input');
    const current = FFS.getPresetById(FFS.ui.activePresetId);
    const S = FFS.state;
    const base = current?.name || $('order-name').textContent;
    saveCopy = copy;
    $('preset-modal-title').textContent = copy ? 'Сохранить как новый заказ' : 'Сохранить заказ';
    inp.value = copy ? base.slice(0, 72) + ' (копия)' : (current?.name || `FFS ${S.B}×${S.A}`);
    updateSaveModalHint();
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    inp.focus();
    inp.select();
  };

  FFS.closeSavePresetModal = function () {
    const modal = $('preset-modal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  };

  FFS.confirmSavePreset = async function () {
    if (saving || saveNameError()) return;
    saving = true;
    updateSaveModalHint();
    try {
      const res = await FFS.saveCurrentAsPreset($('preset-name-input').value);
      if (!res) return;
      FFS.ui.activePresetId = res.preset.id;
      FFS.rememberOrder({ sessionOnly: !res.stored });
      FFS.renderPresetSelect();
      FFS.closeSavePresetModal();
      FFS.showToast(res.stored ? `Заказ ${res.preset.name} сохранён`
        : 'Заказ сохранён только в этой сессии. Скачайте файл заказов.');
    } finally {
      saving = false;
      updateSaveModalHint();
    }
  };

  FFS.deleteSelectedPreset = async function () {
    if (!FFS.ui.activePresetId) return;
    const cur = FFS.getPresetById(FFS.ui.activePresetId);
    if (!cur) return;
    if (!root.confirm(`Удалить заказ ${cur.name}?`)) return;
    if (!await FFS.deletePresetById(cur.id)) { FFS.showToast('Не удалось удалить заказ'); return; }
    FFS.ui.activePresetId = '';
    FFS.rememberOrder();
    FFS.renderPresetSelect();
    FFS.showToast(`Заказ ${cur.name} удалён`);
  };

  FFS.exportPresetsJSON = async function () {
    await FFS.presetsReady;
    if (!FFS.savedPresets.length) {
      FFS.showToast('Нет сохранённых заказов для скачивания');
      return;
    }
    const json = FFS.serializePresetsJSON();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ffs-bag-presets.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    FFS.showToast(`Скачано заказов: ${FFS.savedPresets.length}`);
  };

  FFS.triggerImportPresets = function () {
    const inp = $('in-import-presets');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  };

  FFS.syncStateToInputs = function () {
    const S = FFS.state;
    $('in-A').value = FFS.formatNum(S.A);
    $('in-B').value = FFS.formatNum(S.B);
    $('in-autoB').checked = !!S.autoB;
    $('in-B').disabled = !!S.autoB;
    $('in-autoB4').checked = !!S.autoB4;
    $('in-B4').disabled = !!S.autoB4;
    $('in-B1').value = FFS.formatNum(S.B1);
    $('in-B2').value = FFS.formatNum(S.B2);
    $('in-B2tolM').value = FFS.formatNum(S.B2tolM);
    $('in-B2tolP').value = FFS.formatNum(S.B2tolP);
    $('in-B3').value = FFS.formatNum(S.B3);
    $('in-B4').value = FFS.formatNum(S.B4);
    $('in-T1').value = FFS.formatNum(S.T1);
    $('in-T2').value = FFS.formatNum(S.T2);
    $('in-t1InB3').checked = S.t1InB3;
    $('lbl-B3').textContent = S.t1InB3 ? `B3 · внешний клапан, кромка T1 внутри, без кромки ${Math.max(0, S.B3 - S.T1)} мм` : 'B3 · Внешний клапан';

    $('in-symMode').value = S.symMode;
    $('in-symMargin').value = FFS.formatNum(S.symMargin);
    $('in-zones').checked = S.showZones;
    $('in-mirror2d').checked = S.mirror2d;

    $('in-S1').checked = S.S1;
    $('in-S2').checked = S.S2;
    $('in-S3').checked = S.S3;
    $('in-S2off').value = FFS.formatNum(S.S2off);
    $('in-S3off').value = FFS.formatNum(S.S3off);

    $('in-embOn').checked = S.embOn;
    $('in-embW').value = FFS.formatNum(S.embW);
    $('in-embAlign').value = S.embAlign;
    for (let i = 0; i < 5; i++) $('in-E' + (i + 1)).value = S.E[i] == null ? '' : FFS.formatNum(S.E[i]);

    $('in-perfOn').checked = S.perfOn;
    $('in-perfAllowGusset').checked = S.perfAllowGusset;
    $('in-perfW').value = FFS.formatNum(S.perfW);
    $('in-perfAlign').value = S.perfAlign || 'left';
    for (let i = 0; i < 4; i++) $('in-P' + (i + 1)).value = S.P[i] == null ? '' : FFS.formatNum(S.P[i]);

    $('in-cutExtOn').checked = S.cutExtOn;
    $('in-C1').value = FFS.formatNum(S.C1); $('in-D1').value = FFS.formatNum(S.D1); $('in-cutExtPat').value = S.cutExtPat;
    $('in-cutIntOn').checked = S.cutIntOn;
    $('in-C2').value = FFS.formatNum(S.C2); $('in-D2').value = FFS.formatNum(S.D2); $('in-cutIntPat').value = S.cutIntPat;
    $('in-fgOn').checked = S.fgOn;
    $('in-F').value = FFS.formatNum(S.F); $('in-G').value = FFS.formatNum(S.G);

    $('in-pmOn').checked = S.pmOn;
    $('in-pmW').value = FFS.formatNum(S.pmW); $('in-pmH').value = FFS.formatNum(S.pmH);
    $('in-pmX').value = FFS.formatNum(S.pmX); $('in-pmY').value = FFS.formatNum(S.pmY);
    $('in-pmColor').value = S.pmColor;

    $('in-scheme').value = S.scheme;

    $('in-transOn').checked = !!S.transOn;
    $('in-topSeal').value = FFS.formatNum(S.topSeal);
    $('in-botSeal').value = FFS.formatNum(S.botSeal);
    $('in-deadZone').value = FFS.formatNum(S.deadZone);

    $('in-omShow2D').checked = !!S.omShow2D;
    $('in-omShow3D').checked = !!S.omShow3D;
    $('in-omHideLabels3D').checked = !!S.omHideLabels3D;
    $('in-omOpacity2D').value = S.omOpacity2D;
    $('lbl-omOp2D').textContent = Math.round(S.omOpacity2D) + '%';
    $('in-omOpacity3D').value = S.omOpacity3D;
    $('lbl-omOp3D').textContent = Math.round(S.omOpacity3D) + '%';
    $('in-omFlipX').checked = !!S.omFlipX;
    $('in-omRot180').checked = !!S.omRot180;
    $('in-omCropL').value = FFS.formatNum(S.omCropL);
    $('in-omCropR').value = FFS.formatNum(S.omCropR);
    $('in-omCropT').value = FFS.formatNum(S.omCropT);
    $('in-omCropB').value = FFS.formatNum(S.omCropB);
  };

  function lastOrTemplate(key, min, max) {
    const last = FFS.state[key];
    const tmpl = FFS.DEFAULT_STATE[key];
    const base = Number.isFinite(last) ? last : tmpl;
    return clamp(base, min, max);
  }

  function readNum(id, key, min, max) {
    const raw = $(id).value.trim();
    if (raw === '') return lastOrTemplate(key, min, max);
    const v = FFS.parseLocaleNumber(raw);
    if (v === Infinity) return max;
    if (v === -Infinity) return min;
    return Number.isFinite(v) ? clamp(v, min, max) : lastOrTemplate(key, min, max);
  }

  function readSigned(id, key, sign, min, max) {
    const raw = $(id).value.trim();
    if (raw === '') return lastOrTemplate(key, min, max);
    const v = FFS.parseLocaleNumber(raw);
    if (!Number.isFinite(v) && v !== Infinity && v !== -Infinity) return lastOrTemplate(key, min, max);
    const signed = sign < 0 ? -Math.abs(v) : Math.abs(v);
    return clamp(signed, min, max);
  }

  function readOffset(id, key) {
    const raw = $(id).value.trim();
    if (raw === '') return lastOrTemplate(key, -1e9, 1e9);
    const v = FFS.parseLocaleNumber(raw);
    return Number.isFinite(v) ? v : lastOrTemplate(key, -1e9, 1e9);
  }

  function readOptNum(id) {
    const raw = $(id).value.trim();
    if (raw === '') return null;
    const v = FFS.parseLocaleNumber(raw);
    return Number.isFinite(v) ? Math.max(0, v) : null;
  }

  FFS.updateFoldUI = function () {
    const txt = Math.round(FFS.ui.foldPct) + '%';
    $('fold-label').textContent = txt;
    $('xz-pct').textContent = txt;
    $('in-fold').value = FFS.ui.foldPct;
  };

  FFS.updateBadgesAndSummary = function () {
    const S = FFS.state;
    const g = FFS.getGeom(S);
    const diff = Math.round((S.B - g.sumB) * 10) / 10;
    const rows = [];

    const bb = $('badge-balance');
    bb.title = 'Сумма участков полотна и ширина B';
    if (Math.abs(diff) < 0.5) {
      bb.className = 'pill pill-ok';
      bb.textContent = `✓ B сходится: ${FFS.formatNum(S.B)} мм`;
    } else {
      bb.className = 'pill pill-err';
      bb.textContent = `⚠ B не сходится: ${diff > 0 ? '+' : ''}${diff} мм`;
      rows.push({
        label: 'Ширина полотна B', status: 'err', field: 'B',
        text: `Сумма участков ${FFS.formatNum(g.sumB)} мм, ширина полотна ${FFS.formatNum(S.B)} мм. Проверьте B или включите Авто.`
      });
    }

    const bBack = $('badge-back');
    bBack.title = 'Закрытие тыла клапанами и вход фальцев в лицо';
    const warn3d = $('warn-3d');
    const errs3d = [];

    if (S.B4 < 0) {
      errs3d.push(`Не хватает ширины полотна. Внутренний клапан B4 получается ${FFS.formatNum(S.B4)} мм.`);
      rows.push({ label: 'Внутренний клапан B4', status: 'err', field: 'B', text: `Не хватает ${FFS.formatNum(-S.B4)} мм полотна. Проверьте B и ширину участков.` });
    }
    if (S.B2 >= S.B1) {
      errs3d.push(`Фальц B2 ${FFS.formatNum(S.B2)} мм не входит в лицо B1 ${FFS.formatNum(S.B1)} мм.`);
      rows.push({ label: 'Глубина фальца B2', status: 'err', field: 'B2', text: 'Фальц не помещается по ширине лица. Уменьшите B2 или проверьте B1.' });
    }
    if (g.backOverlap < -0.5) {
      errs3d.push(`Тыл не закрывается. Между клапанами зазор ${FFS.formatNum(-g.backOverlap)} мм.`);
      rows.push({ label: 'Тыл пакета', status: 'err', field: 'B3', text: `Между клапанами зазор ${FFS.formatNum(-g.backOverlap)} мм. Проверьте внешний клапан B3 и внутренний клапан B4.` });
    }
    if (g.b3Net > S.B1) {
      errs3d.push(`Внешний клапан B3 ${FFS.formatNum(g.b3Net)} мм шире лица B1 ${FFS.formatNum(S.B1)} мм.`);
      rows.push({ label: 'Внешний клапан B3', status: 'err', field: 'B3', text: 'Клапан шире лица B1. Проверьте его ширину.' });
    }
    if (S.B4 > S.B1) {
      errs3d.push(`Внутренний клапан B4 ${FFS.formatNum(S.B4)} мм шире лица B1 ${FFS.formatNum(S.B1)} мм.`);
      rows.push({ label: 'Внутренний клапан B4', status: 'err', field: 'B4', text: 'Клапан шире лица B1. Проверьте его ширину.' });
    }

    errs3d.push(...g.seamErrors);
    for (const text of g.seamErrors) {
      const name = text.slice(0, 2);
      const field = name === 'S2' ? 'S2off' : name === 'S3' ? 'S3off' : 'S1';
      rows.push({ label: `Продольный шов ${name}`, status: 'err', text, field });
    }
    if (errs3d.length) {
      bBack.className = 'pill pill-err';
      bBack.textContent = S.B4 < 0 ? `⚠ Клапан B4: ${FFS.formatNum(S.B4)} мм` : (S.B2 >= S.B1 ? '⚠ Фальц шире лица' : (g.backOverlap < 0 ? `⚠ Разрыв тыла ${Math.abs(Math.round(g.backOverlap))} мм` : (g.seamErrors.length ? '⚠ Шов за полотном' : '⚠ Клапан шире лица')));
      warn3d.innerHTML = errs3d.join('<br>');
      warn3d.style.display = 'block';
    } else if (g.channel || g.backOverlap > 0.5) {
      bBack.className = 'pill pill-info';
      bBack.textContent = g.channel ? `Зазор S1-S3: ${FFS.formatNum(g.channel.width)} мм` : `Нахлёст клапанов: ${FFS.formatNum(g.backOverlap)} мм`;
      warn3d.style.display = 'none';
    } else {
      bBack.className = 'pill pill-ok';
      bBack.textContent = '✓ Тыл и фальцы сходятся';
      warn3d.style.display = 'none';
    }

    const tl = FFS.evalPolytexTooling(S);
    const bt = $('badge-tooling');
    bt.className = 'pill ' + tl.cls;
    bt.textContent = tl.text;
    bt.dataset.hint = tl.hint;
    const toolingHint = $('tooling-hint');
    if (toolingHint && !toolingHint.hidden) toolingHint.textContent = tl.hint;
    if (tl.cls === 'pill-warn') rows.push({ label: 'Оснастка Polytex', status: 'warn', text: tl.detail, field: 'B2' });

    const valveLine = `Внешний клапан: <b>${FFS.formatNum(g.b3Net)} мм</b>` +
      (S.t1InB3 ? ' (кромка T1 входит в B3)' : '') +
      `. Внутренний клапан B4: <b>${FFS.formatNum(S.B4)} мм</b>` +
      (S.autoB4 ? ' (считается сам)' : '');
    const seamLine = [`Продольный шов S1: <b>${FFS.formatNum(g.seamS1)} мм</b>`];
    if (S.S2) seamLine.push(`Продольный шов S2: <b>${FFS.formatNum(g.seamS2)} мм</b>`);
    if (S.S3) seamLine.push(`Продольный шов S3: <b>${FFS.formatNum(g.seamS3)} мм</b>`);
    if (g.channel) seamLine.push(`Зазор швов S1-S3: <b>${FFS.formatNum(g.channel.width)} мм</b>`);
    const summaryLines = [
      `Сумма участков полотна: <b>${FFS.formatNum(g.sumB)} мм</b> (ширина B = ${FFS.formatNum(S.B)} мм)`,
      `Ось лица B1: <b>${g.xCenter.toFixed(1)} мм</b>. Лицо на полотне от <b>${FFS.formatNum(g.s4)}</b> до <b>${FFS.formatNum(g.s5)} мм</b>`,
      valveLine,
      seamLine.join('. ')
    ];
    if (S.transOn) {
      const tr = FFS.getTransverseGeom(S);
      summaryLines.push(`Чистая высота шага A: <b>${FFS.formatNum(tr.effA)} мм</b> (поперечные швы ${FFS.formatNum(S.topSeal)} и ${FFS.formatNum(S.botSeal)} мм, мёртвая зона ±${FFS.formatNum(S.deadZone)} мм)`);
    }
    summaryLines.push(`Пределы оснастки: <b>${tl.detail}</b>`);
    $('geo-summary').innerHTML = summaryLines.join('<br>');

    const operations = FFS.analyzeEmbossingAndPerf(S).filter(row => row.label !== 'Продольный шов');
    const artwork = typeof FFS.analyzeSeamArtwork === 'function' ? FFS.analyzeSeamArtwork(S) : [];
    FFS.renderOrderChecks([...rows, ...operations, ...artwork]);
    FFS.updateOrderHeader();
  };

  let redrawPending = false;
  FFS.updateAll = function (reframeCamera) {
    if (reframeCamera) FFS.reframe3D();
    if (redrawPending) return;
    redrawPending = true;
    requestAnimationFrame(() => {
      redrawPending = false;
      FFS.updateBadgesAndSummary();
      FFS.updateArtworkUI();
      FFS.draw2D();
      FFS.update3DTexture();
      FFS.update3DGeometry();
      FFS.drawCrossSection();
    });
  };

  function bindInputs() {
    const onEdit = (isBlur, ev) => {
      const S = FFS.state;
      const prevMaxDim = Math.max(S.A, S.B);
      FFS.ui.symNote = '';

      const el = ev.target;
      const srcId = el.id;
      if (el.inputMode === 'decimal' && el.value.trim() && !Number.isFinite(FFS.parseLocaleNumber(el.value))) {
        el.setAttribute('aria-invalid', 'true');
        if (!isBlur) return;
        FFS.showToast('Ошибка ввода числа. Восстановлено предыдущее значение.');
        el.value = el.dataset.original ?? '';
      }
      el.removeAttribute('aria-invalid');
      let autoB = $('in-autoB').checked;
      let autoB4 = $('in-autoB4').checked;
      if (srcId === 'in-autoB4' && autoB4) {
        autoB = false;
        $('in-autoB').checked = false;
      } else if (srcId === 'in-autoB' && autoB) {
        autoB4 = false;
        $('in-autoB4').checked = false;
      } else if (autoB && autoB4) {
        autoB = false;
        $('in-autoB').checked = false;
      }
      S.autoB = autoB;
      S.autoB4 = autoB4;
      $('in-B').disabled = S.autoB;
      $('in-B4').disabled = S.autoB4;

      S.A = readNum('in-A', 'A', 150, 2500);
      S.B1 = readNum('in-B1', 'B1', 80, 1500);
      S.B2 = readNum('in-B2', 'B2', 10, 600);
      S.B2tolM = readSigned('in-B2tolM', 'B2tolM', -1, -30, 0);
      S.B2tolP = readSigned('in-B2tolP', 'B2tolP', 1, 0, 30);
      S.t1InB3 = $('in-t1InB3').checked;
      S.T1 = readNum('in-T1', 'T1', 0, 150);
      S.T2 = readNum('in-T2', 'T2', 0, 150);
      S.B3 = readNum('in-B3', 'B3', S.t1InB3 ? S.T1 + 10 : 10, 1200);
      $('lbl-B3').textContent = S.t1InB3 ? `B3 · внешний клапан, кромка T1 внутри, без кромки ${Math.max(0, S.B3 - S.T1)} мм` : 'B3 · Внешний клапан';

      if (S.autoB4) {
        S.B = readNum('in-B', 'B', 200, 3000);
        S.B4 = FFS.calcAutoB4(S);
        $('in-B4').value = FFS.formatNum(S.B4);
      } else if (S.autoB) {
        S.B4 = readNum('in-B4', 'B4', 0, 1200);
        S.B = FFS.getGeom(S).sumB;
        $('in-B').value = FFS.formatNum(S.B);
      } else {
        S.B = readNum('in-B', 'B', 200, 3000);
        S.B4 = readNum('in-B4', 'B4', 0, 1200);
      }

      S.symMode = $('in-symMode').value;
      S.symMargin = readNum('in-symMargin', 'symMargin', 0, 200);
      S.showZones = $('in-zones').checked;
      S.mirror2d = $('in-mirror2d').checked;

      S.S1 = $('in-S1').checked;
      S.S2 = $('in-S2').checked;
      S.S3 = $('in-S3').checked;
      S.S2off = readOffset('in-S2off', 'S2off');
      S.S3off = readOffset('in-S3off', 'S3off');

      S.embOn = $('in-embOn').checked;
      S.embW = readNum('in-embW', 'embW', 5, 200);
      S.embAlign = $('in-embAlign').value;
      for (let i = 0; i < 5; i++) S.E[i] = readOptNum('in-E' + (i + 1));

      S.perfOn = $('in-perfOn').checked;
      S.perfAllowGusset = $('in-perfAllowGusset').checked;
      S.perfW = readNum('in-perfW', 'perfW', 5, 200);
      S.perfAlign = $('in-perfAlign').value;
      for (let i = 0; i < 4; i++) S.P[i] = readOptNum('in-P' + (i + 1));

      S.cutExtOn = $('in-cutExtOn').checked;
      S.C1 = readNum('in-C1', 'C1', 0, S.B); S.D1 = readNum('in-D1', 'D1', 0, S.A);
      S.cutExtPat = $('in-cutExtPat').value;
      S.cutIntOn = $('in-cutIntOn').checked;
      S.C2 = readNum('in-C2', 'C2', 0, S.B); S.D2 = readNum('in-D2', 'D2', 0, S.A);
      S.cutIntPat = $('in-cutIntPat').value;
      S.fgOn = $('in-fgOn').checked;
      S.F = readNum('in-F', 'F', 0, S.B); S.G = readNum('in-G', 'G', 0, S.A);

      S.pmOn = $('in-pmOn').checked;
      S.pmW = readNum('in-pmW', 'pmW', 2, 150); S.pmH = readNum('in-pmH', 'pmH', 2, 150);
      S.pmX = readNum('in-pmX', 'pmX', 0, S.B); S.pmY = readNum('in-pmY', 'pmY', 0, S.A);
      S.pmColor = $('in-pmColor').value;

      S.scheme = $('in-scheme').value;

      S.transOn = $('in-transOn').checked;
      S.topSeal = readNum('in-topSeal', 'topSeal', 0, 150);
      S.botSeal = readNum('in-botSeal', 'botSeal', 0, 150);
      S.deadZone = readNum('in-deadZone', 'deadZone', 0, 100);

      S.omShow2D = $('in-omShow2D').checked;
      S.omShow3D = $('in-omShow3D').checked;
      S.omHideLabels3D = $('in-omHideLabels3D').checked;
      S.omOpacity2D = readNum('in-omOpacity2D', 'omOpacity2D', 0, 100);
      $('lbl-omOp2D').textContent = Math.round(S.omOpacity2D) + '%';
      S.omOpacity3D = readNum('in-omOpacity3D', 'omOpacity3D', 0, 100);
      $('lbl-omOp3D').textContent = Math.round(S.omOpacity3D) + '%';
      S.omFlipX = $('in-omFlipX').checked;
      S.omRot180 = $('in-omRot180').checked;
      S.omCropL = readNum('in-omCropL', 'omCropL', 0, 92);
      S.omCropR = readNum('in-omCropR', 'omCropR', 0, 92);
      S.omCropT = readNum('in-omCropT', 'omCropT', 0, 92);
      S.omCropB = readNum('in-omCropB', 'omCropB', 0, 92);
      const cropLR = FFS.normalizeCropPair(S.omCropL, S.omCropR);
      const cropTB = FFS.normalizeCropPair(S.omCropT, S.omCropB);
      S.omCropL = cropLR[0]; S.omCropR = cropLR[1];
      S.omCropT = cropTB[0]; S.omCropB = cropTB[1];

      if (isBlur) FFS.syncStateToInputs();
      const scaleChanged = Math.abs(Math.max(S.A, S.B) - prevMaxDim) > 40;
      FFS.updateAll(scaleChanged);
    };

    document.querySelectorAll('aside input:not([type="file"]), aside select, #in-zones, #in-mirror2d').forEach(el => {
      if (el.inputMode === 'decimal') el.addEventListener('focus', () => { el.dataset.original = el.value; });
      el.addEventListener('input', ev => onEdit(false, ev));
      el.addEventListener('change', ev => onEdit(true, ev));
      el.addEventListener('blur', ev => onEdit(true, ev));
    });

    $('in-fold').addEventListener('input', e => {
      FFS.ui.isPlaying = false;
      FFS.ui.foldTarget = null;
      $('btn-play').textContent = '▶';
      FFS.ui.foldPct = parseFloat(e.target.value);
      FFS.updateFoldUI();
      FFS.update3DGeometry();
      FFS.drawCrossSection();
    });

    $('in-xray').addEventListener('change', e => {
      FFS.setXray(e.target.checked);
    });

    $('preset-select').addEventListener('change', e => {
      if (FFS.confirmOrderChange()) FFS.applySavedPreset(e.target.value);
      else FFS.renderPresetSelect();
    });

    const modal = $('preset-modal');
    const nameInp = $('preset-name-input');
    nameInp.addEventListener('input', updateSaveModalHint);
    nameInp.addEventListener('keydown', e => {
      if (e.key === 'Enter') FFS.confirmSavePreset();
      if (e.key === 'Escape') FFS.closeSavePresetModal();
    });
    modal.addEventListener('mousedown', e => {
      if (e.target === modal) FFS.closeSavePresetModal();
    });

    $('in-import-presets').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async function () {
        try {
          const active = FFS.getPresetById(FFS.ui.activePresetId);
          const previousData = active && active.data;
          const { added, updated, stored } = await FFS.importPresetsFromJSON(String(reader.result || ''));
          FFS.renderPresetSelect();
          if (active && active.id === FFS.ui.activePresetId && active.data !== previousData && !FFS.hasOrderChanges()) {
            FFS.applySavedPreset(active.id);
          }
          if (!stored) FFS.showToast('Заказы загружены только в эту сессию. Сохраните файл.');
          else if (added + updated === 0) {
            FFS.showToast('В файле нет заказов');
          } else {
            FFS.showToast(`Заказы из файла: добавлено ${added}, обновлено ${updated}`);
          }
        } catch (err) {
          FFS.showToast('Не удалось прочитать файл заказов');
        }
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  function initSplitter() {
    const splitter = $('splitter');
    const ws = $('workspace');
    const p2 = $('pane-2d');
    let active = false;

    splitter.addEventListener('mousedown', e => {
      e.preventDefault();
      active = true;
      splitter.classList.add('dragging');
    });
    window.addEventListener('mousemove', e => {
      if (!active) return;
      const rect = ws.getBoundingClientRect();
      p2.style.width = clamp(((e.clientX - rect.left) / rect.width) * 100, 22, 78) + '%';
      FFS.resize2D();
      FFS.resize3D();
    });
    window.addEventListener('mouseup', () => {
      if (!active) return;
      active = false;
      splitter.classList.remove('dragging');
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => { FFS.resize2D(); FFS.resize3D(); });
      ro.observe($('wrap-2d'));
      ro.observe($('wrap-3d'));
    } else {
      window.addEventListener('resize', () => { FFS.resize2D(); FFS.resize3D(); });
    }
  }

  // Boot sequence
  FFS.init2DInteraction();
  FFS.initArtworkEvents();
  bindInputs();
  initSplitter();
  FFS.initOrders();
  const toolingBadge = $('badge-tooling');
  const showToolingHint = () => {
    const hint = $('tooling-hint');
    if (!hint) return;
    hint.textContent = toolingBadge.dataset.hint || '';
    hint.hidden = false;
    const rect = toolingBadge.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 16);
    hint.style.width = width + 'px';
    hint.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    hint.style.top = (rect.bottom + 6) + 'px';
  };
  const hideToolingHint = () => {
    const hint = $('tooling-hint');
    if (hint) hint.hidden = true;
  };
  toolingBadge.addEventListener('mouseenter', showToolingHint);
  toolingBadge.addEventListener('focus', showToolingHint);
  toolingBadge.addEventListener('mouseleave', hideToolingHint);
  toolingBadge.addEventListener('blur', hideToolingHint);
  FFS.loadDefaultTemplate();
  FFS.presetsReady.then(FFS.renderPresetSelect);
  FFS.updateFoldUI();
  FFS.loadThree(() => {
    FFS.init3D();
    FFS.resize3D();
    FFS.updateAll(true);
  });
  setTimeout(() => { FFS.resize2D(); FFS.resize3D(); }, 50);
})(window);
