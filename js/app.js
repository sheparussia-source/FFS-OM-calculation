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
    ['split', '2d', '3d'].forEach(m => {
      const button = $('vm-' + m);
      button.classList.toggle('active', m === mode);
      button.setAttribute('aria-pressed', String(m === mode));
    });
    setTimeout(() => { FFS.resize2D(); FFS.resize3D(); }, 20);
  };

  let toastTimer = null;
  FFS.showToast = function (msg, holdMs) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), holdMs || 2600);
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
      opt.textContent = `${p.name}, ширина ${p.data.B} × длина ${p.data.A}`;
      sel.appendChild(opt);
    });

    sel.value = FFS.ui.activePresetId || '';
    if (delBtn) {
      delBtn.disabled = !FFS.ui.activePresetId;
      const current = FFS.getPresetById(FFS.ui.activePresetId);
      FFS.setHelp(delBtn,{title:'Удаление заказа',body:current ? `Удалить заказ «${current.name}» из этого браузера. Потребуется подтверждение.` : 'Сначала откройте сохранённый заказ.'});
    }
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
    inp.value = copy ? base.slice(0, 72) + ' (копия)' : (current?.name || `FFS, ширина ${S.B}, длина ${S.A}`);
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

  function colorCaption(hex) {
    const value = String(hex || '').toLowerCase();
    if (value === '#000000') return 'чёрный #000000';
    if (value === '#ffffff') return 'белый #ffffff';
    return value || 'цвет';
  }

  function setFieldsOff(ids, off) {
    ids.forEach(id => {
      const node = $(id);
      if (node) node.disabled = !!off;
    });
  }

  FFS.applySideLabels = function (S) {
    const st = S || FFS.state;
    const net = Math.max(0, st.B3 - st.T1);
    const b3 = $('lbl-B3');
    if (b3) {
      b3.textContent = st.t1InB3
        ? `B3 · в поле ${FFS.formatNum(st.B3)} мм с кромкой T1, клапан ${FFS.formatNum(net)} мм`
        : 'B3 · Внешний клапан, без кромки T1';
    }
    const measureOff = $('measure-off');
    const measureOn = $('measure-on');
    if (measureOff) measureOff.textContent = `Галочка «T1 входит в B3» снята. Поле B3 ${FFS.formatNum(st.B3)} мм - клапан от границы кромки T1. Кромка T1 ${FFS.formatNum(st.T1)} мм в это поле не входит.`;
    if (measureOn) measureOn.textContent = `Галочка «T1 входит в B3» включена. Поле B3 ${FFS.formatNum(st.B3)} мм меряется от края полотна и включает кромку T1 ${FFS.formatNum(st.T1)} мм. Клапан без кромки ${FFS.formatNum(net)} мм.`;
    const mirrorText = $('txt-mirror2d');
    if (mirrorText) mirrorText.textContent = st.mirror2d ? 'Зеркало, кромка T1 справа' : 'Зеркало, кромка T1 слева';
    const mirrorLabel = $('lbl-mirror2d');
    if (mirrorLabel) {
      FFS.setHelp(mirrorLabel,{title:'Зеркало чертежа',rows:[['Кромка T1 сейчас',st.mirror2d?'Справа':'Слева']],note:'Меняется только вид. Координаты остаются прежними.'});
    }
    const artText = $('txt-omFlipX');
    if (artText) artText.textContent = st.omFlipX ? 'Макет зеркальный, кромка T1 справа' : 'Макет, кромка T1 слева';
    const artLabel = $('lbl-omFlipX');
    if (artLabel) {
      FFS.setHelp(artLabel,{title:'Отражение макета',rows:[['Отражение ОМ',st.omFlipX?'Включено':'Выключено']],note:'Меняется изображение, а не геометрия чертежа.'});
    }
    const colorLabel = $('pm-color-name');
    if (colorLabel) colorLabel.textContent = colorCaption(st.pmColor);
    setFieldsOff(['in-topSeal', 'in-botSeal', 'in-deadZone'], !st.transOn);
    setFieldsOff(['in-embRollerId', 'in-embW', 'in-embAlign', 'in-E1', 'in-E2', 'in-E3', 'in-E4', 'in-E5'], !st.embOn);
    $('in-embW').disabled = !st.embOn || st.embRollerId !== 'manual';
    setFieldsOff(['in-perfAllowGusset', 'in-perfRollerId', 'in-perfW', 'in-perfAlign', 'in-P1', 'in-P2', 'in-P3', 'in-P4'], !st.perfOn);
    $('in-perfW').disabled = !st.perfOn || st.perfRollerId !== 'manual';
    setFieldsOff(['in-C1', 'in-D1', 'in-cutExtPat'], !st.cutExtOn);
    setFieldsOff(['in-C2', 'in-D2', 'in-cutIntPat'], !st.cutIntOn);
    setFieldsOff(['in-F', 'in-G'], !st.fgOn);
    setFieldsOff(['in-pmW', 'in-pmH', 'in-pmX', 'in-pmY', 'in-pmColor'], !st.pmOn);
    setFieldsOff(['in-S2off'], !st.S2);
    setFieldsOff(['in-S3off'], !st.S3);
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
    $('in-B2tolM').value = FFS.formatNum(Math.abs(S.B2tolM));
    $('in-B2tolP').value = FFS.formatNum(S.B2tolP);
    $('in-B3').value = FFS.formatNum(S.B3);
    $('in-B4').value = FFS.formatNum(S.B4);
    $('in-T1').value = FFS.formatNum(S.T1);
    $('in-T2').value = FFS.formatNum(S.T2);
    $('in-t1InB3').checked = S.t1InB3;
    FFS.applySideLabels(S);

    $('in-symMode').value = S.symMode;
    $('in-symMargin').value = FFS.formatNum(S.symMargin);
    $('in-zones').checked = S.showZones;
    $('in-mirror2d').checked = S.mirror2d;

    $('in-S1').checked = S.S1;
    $('in-S2').checked = S.S2;
    $('in-S3').checked = S.S3;
    $('mode-one').checked = S.productMode !== 'channel';
    $('mode-channel').checked = S.productMode === 'channel';
    $('in-S2off').value = FFS.formatNum(S.S2off);
    $('in-S3off').value = FFS.formatS3Shift(S);

    $('in-embOn').checked = S.embOn;
    $('in-embW').value = FFS.formatNum(S.embW);
    $('in-embRollerId').value = S.embRollerId || 'manual';
    $('in-embAlign').value = S.embAlign;
    for (let i = 0; i < 5; i++) $('in-E' + (i + 1)).value = S.E[i] == null ? '' : FFS.formatNum(S.E[i]);

    $('in-perfOn').checked = S.perfOn;
    $('in-perfAllowGusset').checked = S.perfAllowGusset;
    $('in-perfW').value = FFS.formatNum(S.perfW);
    $('in-perfRollerId').value = S.perfRollerId || 'manual';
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

  function readNum(id, key, min, max, onReplace) {
    const raw = $(id).value.trim();
    if (raw === '') return lastOrTemplate(key, min, max);
    const v = FFS.parseLocaleNumber(raw);
    if (v === Infinity) {
      if (onReplace) onReplace(id, raw, max);
      return max;
    }
    if (v === -Infinity) {
      if (onReplace) onReplace(id, raw, min);
      return min;
    }
    if (!Number.isFinite(v)) return lastOrTemplate(key, min, max);
    const limited = FFS.replacedByLimit(v, min, max);
    if (limited != null && onReplace) onReplace(id, raw, limited);
    return limited == null ? v : limited;
  }

  function readSigned(id, key, sign, min, max, onReplace) {
    const raw = $(id).value.trim();
    if (raw === '') return lastOrTemplate(key, min, max);
    const v = FFS.parseLocaleNumber(raw);
    if (!Number.isFinite(v) && v !== Infinity && v !== -Infinity) return lastOrTemplate(key, min, max);
    const magnitude = Number.isFinite(v) ? Math.abs(v) : Infinity;
    const signed = sign < 0 ? -magnitude : magnitude;
    const stored = clamp(Number.isFinite(signed) ? signed : (sign < 0 ? min : max), min, max);
    const shown = Math.abs(stored);
    if (onReplace && (v === Infinity || v === -Infinity || (Number.isFinite(v) && magnitude !== shown))) {
      onReplace(id, raw, shown);
    }
    return stored;
  }

  function readOffset(id, key) {
    const raw = $(id).value.trim();
    if (raw === '') return lastOrTemplate(key, -1e9, 1e9);
    const v = FFS.parseLocaleNumber(raw);
    return Number.isFinite(v) ? v : lastOrTemplate(key, -1e9, 1e9);
  }

  function readOptNum(id, onReplace) {
    const raw = $(id).value.trim();
    if (raw === '') return null;
    const v = FFS.parseLocaleNumber(raw);
    if (!Number.isFinite(v)) return null;
    if (v < 0) {
      if (onReplace) onReplace(id, raw, 0);
      return 0;
    }
    return v;
  }

  FFS.updateFoldUI = function () {
    const txt = FFS.formatFoldPct(FFS.ui.foldPct) + '%';
    $('fold-label').textContent = txt;
    $('xz-pct').textContent = 'тот же ' + txt;
    $('in-fold').value = FFS.ui.foldPct;
  };

  FFS.updateBadgesAndSummary = function () {
    const S = FFS.state;
    const g = FFS.getGeom(S);
    const rows = [];
    const balance = FFS.assessWidthBalance(S.B, g.sumB);
    const back = FFS.assessBackClosure(g.backOverlap);

    const bb = $('badge-balance');

    if (balance.status === 'ok') {
      bb.className = 'pill pill-ok';
      bb.textContent = `В порядке. ${balance.badge}`;
    } else {
      bb.className = 'pill pill-err';
      bb.textContent = `Ошибка. ${balance.badge}`;
      const advice = S.autoB4
        ? 'Авто клапана B4 включено, нехватка или лишек остаются в клапане B4.'
        : 'Проверьте B или включите авто ширины B.';
      rows.push({
        label: 'Ширина полотна B', status: 'err', field: 'B',
        text: `${balance.listText}. ${advice}`
      });
    }

    const bBack = $('badge-back');

    const warn3d = $('warn-3d');
    const errs3d = [];
    const machineWidth = FFS.machineWidthError(S.B);
    if (machineWidth) { rows.push(machineWidth); errs3d.push(machineWidth.text); }

    if (S.B4 < 0) {
      errs3d.push(`Не хватает ширины полотна. Внутренний клапан B4 получается ${FFS.formatNum(S.B4)} мм: это не ширина клапана, а нехватка полотна. Зазор тыла от этого больше.`);
      rows.push({ label: 'Внутренний клапан B4', status: 'err', field: 'B', text: `Не хватает ${FFS.formatNum(-S.B4)} мм полотна. Класс оснастки при этом считается отдельно. Проверьте B и ширину участков.` });
    }
    if (S.B2 >= S.B1) {
      errs3d.push(`Фальц B2 ${FFS.formatNum(S.B2)} мм не входит в лицо B1 ${FFS.formatNum(S.B1)} мм.`);
      rows.push({ label: 'Глубина фальца B2', status: 'err', field: 'B2', text: 'Фальц не помещается по ширине лица. Уменьшите B2 или проверьте B1.' });
    }
    if (back.status === 'err') {
      errs3d.push(`Тыл не закрывается. ${back.listText}.`);
      rows.push({ label: 'Тыл пакета', status: 'err', field: 'B3', text: `${back.listText}. Проверьте внешний клапан B3 и внутренний клапан B4.` });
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
    rows.push(...FFS.seamPitchWarnings(S, g));
    rows.push(...FFS.seamCoincidenceWarnings(S, g));
    const profileWarn = FFS.profileCrossingWarning(S, g);
    FFS.ui.profileCrossingActive = !!profileWarn;
    if (profileWarn) rows.push(profileWarn);
    const channelInfo = FFS.describeChannel(S, g);
    if (channelInfo) {
      rows.push({ label: channelInfo.label, status: channelInfo.status, field: 'S3off', text: channelInfo.text });
    }
    const channelNote = !channelInfo ? ''
      : (channelInfo.status === 'err'
        ? channelInfo.text
        : (channelInfo.width < 0.5
          ? 'Предупреждение. Воздушный клапан: воздушного зазора нет'
          : `Воздушный клапан: ${FFS.formatNum(channelInfo.width)} мм`));
    const warnings = rows.filter(row => row.status === 'warn');
    const joinNotes = parts => parts.filter(Boolean).join(' ');
    if (errs3d.length) {
      bBack.className = 'pill pill-err';
      const main = S.B4 < 0
        ? `Ошибка. Клапан B4: ${FFS.formatNum(S.B4)} мм, полотна не хватает`
        : (S.B2 >= S.B1
          ? 'Ошибка. Фальц B2 шире лица B1'
          : (back.status === 'err'
            ? `Ошибка. ${back.badge}`
            : (g.seamErrors.length ? `Ошибка. ${g.seamErrors[0]}` : 'Ошибка. Клапан шире лица B1')));
      const warnNote = warnings.length ? `Предупреждений ${warnings.length}, они в списке` : '';
      bBack.textContent = joinNotes([main, channelNote, warnNote]);
      warn3d.innerHTML = errs3d.map(text => `Ошибка. ${text}`).join('<br>');
      warn3d.style.display = 'block';
    } else if (warnings.length) {
      bBack.className = 'pill pill-warn';
      bBack.textContent = joinNotes([`Предупреждение. ${warnings[0].text}`, channelNote]);
      warn3d.style.display = 'none';
    } else if (g.channel || back.kind === 'overlap') {
      bBack.className = 'pill pill-info';
      bBack.textContent = joinNotes([`В порядке. ${back.badge}`, channelNote]);
      warn3d.style.display = 'none';
    } else {
      bBack.className = 'pill pill-ok';
      bBack.textContent = `В порядке. ${back.badge}`;
      warn3d.style.display = 'none';
    }

    const mm = n => FFS.formatNum(n) + ' мм';
    const widthBad = balance.status === 'err' || !!machineWidth;
    if (machineWidth) bb.className = 'pill pill-err';
    bb.textContent = widthBad ? 'Полотно: ошибка' : 'Полотно: ОК';
    FFS.setHelp(bb,{title:'Контроль ширины полотна',status:widthBad?'Есть ошибки':'Размеры сходятся',tone:widthBad?'err':'ok',
      rows:[['Ширина B',mm(S.B)],['Сумма участков',mm(g.sumB)],['Разница',mm(balance.raw)],['Предел линии',mm(FFS.MAX_MACHINE_WEB_WIDTH)]],
      items:[...(balance.status==='err'?[{tone:'err',text:balance.listText}]:[]),...(machineWidth?[{tone:'err',text:machineWidth.text}]:[])],
      note:'Проверка ширины не является разрешением на производство.'});
    bBack.textContent = errs3d.length ? 'Рукав: ошибка' : warnings.length ? 'Рукав: внимание' : 'Рукав: ОК';
    FFS.setHelp(bBack,{title:'Формирование рукава',status:errs3d.length?'Есть ошибки':warnings.length?'Требует внимания':'Геометрия согласована',tone:errs3d.length?'err':warnings.length?'warn':'ok',
      rows:[['Лицо B1',mm(S.B1)],['Фальц B2',mm(S.B2)],['Клапан B3 без T1',mm(g.b3Net)],['Клапан B4',mm(S.B4)],[g.backOverlap<0?'Зазор тыла':'Нахлёст тыла',mm(Math.abs(g.backOverlap))],...(channelInfo?[['Расстояние S1–S3',mm(channelInfo.width)]]:[])],
      items:[...errs3d.map(text=>({tone:'err',text})),...warnings.map(row=>({tone:'warn',text:row.text}))].slice(0,3),
      note:errs3d.length||warnings.length?'Полный список — во вкладке «Проверка».':'Нахлёст сам по себе не ошибка.'});

    const tl = FFS.evalPolytexTooling(S);
    const bt = $('badge-tooling');
    bt.className = 'pill ' + tl.cls;
    bt.textContent = 'Polytex: ' + tl.text.replace(/^Polytex оснастка\s*/, '').replace('вне маленьких, средних и больших', 'вне диапазона');
    FFS.setHelp(bt,FFS.polytexHelpModel(S,tl));
    if (tl.cls === 'pill-warn') rows.push({ label: 'Оснастка Polytex', status: 'warn', text: tl.detail, field: 'B2' });

    FFS.renderGeometrySummary(S, g, balance, back, tl, channelInfo, machineWidth);
    const channelLine = $('channel-line');
    if (channelLine) {
      channelLine.hidden = !channelInfo;
      channelLine.textContent = channelInfo ? channelInfo.text : '';
    }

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
      const optionalStrip = /^in-[EP][1-5]$/.test(srcId);
      const rawEmpty = el.inputMode === 'decimal' && !optionalStrip && el.value.trim() === '';
      const s3token = el.id === 'in-S3off' && el.value.trim() === FFS.S3_ON_S1;
      let limitNoted = false;
      const onReplace = isBlur ? (id, raw, limit) => {
        if (id !== srcId || limitNoted) return;
        limitNoted = true;
        const now = Date.now();
        if (FFS.ui.limitNoteId === id && now - (FFS.ui.limitNoteAt || 0) < 500) return;
        FFS.ui.limitNoteId = id;
        FFS.ui.limitNoteAt = now;
        const label = document.querySelector(`label[for="${id}"]`);
        const name = label ? label.textContent.replace(/\s+/g, ' ').trim() : id;
        FFS.showToast(FFS.limitReplacementNote(name, raw, limit), 8000);
      } : null;
      if (!s3token && el.inputMode === 'decimal' && el.value.trim() && !Number.isFinite(FFS.parseLocaleNumber(el.value))) {
        el.setAttribute('aria-invalid', 'true');
        if (!isBlur) return;
        const restored = el.dataset.original ?? '';
        el.value = restored;
        FFS.showToast(`Ошибка ввода числа. Возвращено ${restored}.`);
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

      S.A = readNum('in-A', 'A', 150, 2500, onReplace);
      S.B1 = readNum('in-B1', 'B1', 80, 1500, onReplace);
      S.B2 = readNum('in-B2', 'B2', 10, 600, onReplace);
      S.B2tolM = readSigned('in-B2tolM', 'B2tolM', -1, -30, 0, onReplace);
      S.B2tolP = readSigned('in-B2tolP', 'B2tolP', 1, 0, 30, onReplace);
      S.t1InB3 = $('in-t1InB3').checked;
      S.T1 = readNum('in-T1', 'T1', 0, 150, onReplace);
      S.T2 = readNum('in-T2', 'T2', 0, 150, onReplace);
      S.B3 = readNum('in-B3', 'B3', S.t1InB3 ? S.T1 + 10 : 10, 1200, onReplace);

      if (S.autoB4) {
        S.B = readNum('in-B', 'B', 200, 3000, onReplace);
        S.B4 = FFS.calcAutoB4(S);
        $('in-B4').value = FFS.formatNum(S.B4);
      } else if (S.autoB) {
        S.B4 = readNum('in-B4', 'B4', 0, 1200, onReplace);
        S.B = FFS.getGeom(S).sumB;
        $('in-B').value = FFS.formatNum(S.B);
      } else {
        S.B = readNum('in-B', 'B', 200, 3000, onReplace);
        S.B4 = readNum('in-B4', 'B4', 0, 1200, onReplace);
      }

      const wasS3 = S.S3;
      S.symMode = $('in-symMode').value;
      S.symMargin = readNum('in-symMargin', 'symMargin', 0, 200, onReplace);
      S.showZones = $('in-zones').checked;
      S.mirror2d = $('in-mirror2d').checked;

      if (srcId === 'mode-one' || srcId === 'mode-channel') {
        FFS.applyProductMode(S, el.value);
        $('in-S1').checked = S.S1;
        $('in-S2').checked = S.S2;
        $('in-S3').checked = S.S3;
        $('in-S3off').value = FFS.formatS3Shift(S);
      }
      S.S1 = $('in-S1').checked;
      S.S2 = $('in-S2').checked;
      S.S3 = $('in-S3').checked;
      if (srcId === 'in-S3') {
        FFS.armS3Shift(S, S.S3, wasS3);
        $('in-S3off').value = FFS.formatS3Shift(S);
      }
      S.S2off = readOffset('in-S2off', 'S2off');
      const s3 = FFS.readS3Shift($('in-S3off').value, { S3off: S.S3off, S3atS1: S.S3atS1 });
      S.S3off = s3.S3off;
      S.S3atS1 = s3.S3atS1;
      if (srcId === 'in-S1' || srcId === 'in-S2' || srcId === 'in-S3') {
        S.productMode = S.S1 && S.S3 ? 'channel' : 'one';
        $('mode-one').checked = S.productMode !== 'channel';
        $('mode-channel').checked = S.productMode === 'channel';
      } else {
        S.productMode = $('mode-channel').checked ? 'channel' : 'one';
      }

      S.embOn = $('in-embOn').checked;
      S.embRollerId = $('in-embRollerId').value;
      const embRoller = FFS.embRoller(S);
      S.embW = embRoller ? embRoller.width : readNum('in-embW', 'embW', 5, 200, onReplace);
      if (embRoller) $('in-embW').value = FFS.formatNum(S.embW);
      S.embAlign = $('in-embAlign').value;
      for (let i = 0; i < 5; i++) S.E[i] = readOptNum('in-E' + (i + 1), onReplace);

      S.perfOn = $('in-perfOn').checked;
      S.perfAllowGusset = $('in-perfAllowGusset').checked;
      S.perfRollerId = $('in-perfRollerId').value;
      const roller = FFS.perfRoller(S);
      S.perfW = roller ? roller.width : readNum('in-perfW', 'perfW', 5, 200, onReplace);
      if (roller) $('in-perfW').value = FFS.formatNum(S.perfW);
      S.perfAlign = $('in-perfAlign').value;
      for (let i = 0; i < 4; i++) S.P[i] = readOptNum('in-P' + (i + 1), onReplace);

      S.cutExtOn = $('in-cutExtOn').checked;
      S.C1 = readNum('in-C1', 'C1', 0, S.B, onReplace); S.D1 = readNum('in-D1', 'D1', 0, S.A, onReplace);
      S.cutExtPat = $('in-cutExtPat').value;
      S.cutIntOn = $('in-cutIntOn').checked;
      S.C2 = readNum('in-C2', 'C2', 0, S.B, onReplace); S.D2 = readNum('in-D2', 'D2', 0, S.A, onReplace);
      S.cutIntPat = $('in-cutIntPat').value;
      S.fgOn = $('in-fgOn').checked;
      S.F = readNum('in-F', 'F', 0, S.B, onReplace); S.G = readNum('in-G', 'G', 0, S.A, onReplace);

      S.pmOn = $('in-pmOn').checked;
      S.pmW = readNum('in-pmW', 'pmW', 2, 150, onReplace); S.pmH = readNum('in-pmH', 'pmH', 2, 150, onReplace);
      S.pmX = readNum('in-pmX', 'pmX', 0, S.B, onReplace); S.pmY = readNum('in-pmY', 'pmY', 0, S.A, onReplace);
      S.pmColor = $('in-pmColor').value;

      S.scheme = $('in-scheme').value;

      S.transOn = $('in-transOn').checked;
      S.topSeal = readNum('in-topSeal', 'topSeal', 0, 150, onReplace);
      S.botSeal = readNum('in-botSeal', 'botSeal', 0, 150, onReplace);
      S.deadZone = readNum('in-deadZone', 'deadZone', 0, 100, onReplace);

      S.omShow2D = $('in-omShow2D').checked;
      S.omShow3D = $('in-omShow3D').checked;
      S.omHideLabels3D = $('in-omHideLabels3D').checked;
      S.omOpacity2D = readNum('in-omOpacity2D', 'omOpacity2D', 0, 100, onReplace);
      $('lbl-omOp2D').textContent = Math.round(S.omOpacity2D) + '%';
      S.omOpacity3D = readNum('in-omOpacity3D', 'omOpacity3D', 0, 100, onReplace);
      $('lbl-omOp3D').textContent = Math.round(S.omOpacity3D) + '%';
      S.omFlipX = $('in-omFlipX').checked;
      S.omRot180 = $('in-omRot180').checked;
      S.omCropL = readNum('in-omCropL', 'omCropL', 0, 92, onReplace);
      S.omCropR = readNum('in-omCropR', 'omCropR', 0, 92, onReplace);
      S.omCropT = readNum('in-omCropT', 'omCropT', 0, 92, onReplace);
      S.omCropB = readNum('in-omCropB', 'omCropB', 0, 92, onReplace);
      const cropLR = FFS.normalizeCropPair(S.omCropL, S.omCropR);
      const cropTB = FFS.normalizeCropPair(S.omCropT, S.omCropB);
      S.omCropL = cropLR[0]; S.omCropR = cropLR[1];
      S.omCropT = cropTB[0]; S.omCropB = cropTB[1];

      if (isBlur) FFS.syncStateToInputs();
      else FFS.applySideLabels(S);
      if (isBlur && rawEmpty) {
        const now = Date.now();
        if (FFS.ui.emptyRestoreId !== el.id || now - (FFS.ui.emptyRestoreAt || 0) > 500) {
          FFS.ui.emptyRestoreId = el.id;
          FFS.ui.emptyRestoreAt = now;
          const label = document.querySelector(`label[for="${el.id}"]`);
          const name = label ? label.textContent.replace(/\s+/g, ' ').trim() : el.id;
          FFS.showToast(`Пустое поле ${name}. Возвращено ${el.value}.`, 8000);
        }
      }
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

    $('in-compact-fold').addEventListener('change', e => {
      FFS.ui.foldDisplayMode = e.target.checked ? 'compact' : 'illustrative';
      FFS.update3DGeometry();
      FFS.drawCrossSection();
    });

    $('in-clean-artwork').addEventListener('change', e => {
      FFS.ui.cleanArtwork3D = e.target.checked;
      FFS.update3DTexture();
      FFS.update3DGeometry();
    });

    $('in-xray').addEventListener('change', e => {
      FFS.setXray(e.target.checked);
    });

    $('preset-select').addEventListener('change', e => {
      if (FFS.confirmOrderChange('open')) FFS.applySavedPreset(e.target.value);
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

    const importStatus = $('import-progress');
    const importBar = $('import-progress-bar');
    const importLabel = $('import-progress-label');
    let activeImport;
    $('btn-cancel-import').addEventListener('click', () => activeImport?.abort());
    $('in-import-presets').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (!file || activeImport) return;
      if (file.size > FFS.importLimits.json) {
        FFS.showToast('JSON не должен превышать 50 MiB.');
        return;
      }
      activeImport = new AbortController();
      const {signal} = activeImport;
      importStatus.hidden = false;
      importBar.removeAttribute('value');
      importLabel.textContent = 'Чтение файла…';
      try {
        const text = await file.text();
        if (signal.aborted) {
          FFS.showToast('Импорт отменён');
          return;
        }
        const active = FFS.getPresetById(FFS.ui.activePresetId);
        const previousData = active && active.data;
        const {added, updated, stored, cancelled, duplicateNames} = await FFS.importPresetsFromJSON(
          text, names => root.confirm('Перезаписать сохранённые заказы?\\n\\n' + names.join('\\n') +
            '\\n\\nПри отмене файл не будет импортирован.'),
          {signal, onProgress({stage,done,total}) {
            importBar.max = Math.max(total, 1);
            if (stage === 'saving') importBar.removeAttribute('value');
            else importBar.value = done;
            const label = {checking:'Проверка', preparing:'Подготовка', saving:'Сохранение'}[stage];
            importLabel.textContent = stage === 'saving' ? label + '…' : label + ': ' + done + ' / ' + total;
          }}
        );
          if (duplicateNames) {
            const list = $('import-duplicate-names');
            const entries = document.createDocumentFragment();
            for (const name of duplicateNames) {
              const entry = document.createElement('li');
              entry.textContent = name;
              entries.append(entry);
            }
            list.replaceChildren(entries);
            const dialog = $('import-duplicates');
            if (!dialog.open) dialog.showModal();
            return;
          }
          if (cancelled) {
            FFS.showToast('Загрузка заказов отменена');
            return;
          }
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
        FFS.showToast(err instanceof Error ? err.message : 'Не удалось импортировать файл заказов.');
      } finally {
        activeImport = null;
        importStatus.hidden = true;
        e.target.value = '';
      }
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
  FFS.initHelp();
  FFS.loadDefaultTemplate();
  FFS.presetsReady.then(FFS.renderPresetSelect);
  FFS.updateFoldUI();
  FFS.loadThree(() => {
    FFS.init3D();
    FFS.resize3D();
    FFS.updateAll(true);
  }, () => FFS.updateAll(true));
  setTimeout(() => { FFS.resize2D(); FFS.resize3D(); }, 50);
})(window);
