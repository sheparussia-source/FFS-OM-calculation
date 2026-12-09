(function (root) {
  'use strict';

  const FFS = root.FFS;
  const $ = FFS.$;
  const clamp = FFS.clamp;

  let cropCanvas = null;
  let cropCtx = null;
  let cropDraft = { L: 0, R: 0, T: 0, B: 0 };
  let cropBox = null; // fitted image rect on cropCanvas
  let cropDrag = null;
  let seamCache;

  FFS.hasArtwork = function () {
    return !!(FFS.artwork && FFS.artwork.img && FFS.artwork.naturalW > 0);
  };

  FFS.getArtworkSourceRect = function (S) {
    const st = S || FFS.state;
    const nw = FFS.artwork.naturalW || 1;
    const nh = FFS.artwork.naturalH || 1;
    const lr = FFS.normalizeCropPair(st.omCropL || 0, st.omCropR || 0);
    const tb = FFS.normalizeCropPair(st.omCropT || 0, st.omCropB || 0);
    const cL = lr[0] / 100;
    const cR = lr[1] / 100;
    const cT = tb[0] / 100;
    const cB = tb[1] / 100;
    return {
      sx: nw * cL,
      sy: nh * cT,
      sw: Math.max(1, nw * (1 - cL - cR)),
      sh: Math.max(1, nh * (1 - cT - cB))
    };
  };

  FFS.artworkProportionDeviation = function (S) {
    const st = S || FFS.state;
    const src = FFS.getArtworkSourceRect(st);
    const imgRatio = src.sw / Math.max(1, src.sh);
    const bagRatio = st.B / Math.max(1, st.A);
    return Math.abs(imgRatio - bagRatio) / bagRatio * 100;
  };

  // Shared pixel-accurate artwork renderer for both 2D blueprint and 3D bag texture
  FFS.drawArtworkOnCtx = function (ctx, x, y, w, h, flipX, rot180, opacity, S) {
    if (!FFS.hasArtwork() || opacity <= 0.001) return;
    const src = FFS.getArtworkSourceRect(S);
    ctx.save();
    ctx.globalAlpha = clamp(opacity, 0, 1);
    ctx.translate(x + w / 2, y + h / 2);
    if (rot180) ctx.rotate(Math.PI);
    if (flipX) ctx.scale(-1, 1);
    ctx.drawImage(FFS.artwork.img, src.sx, src.sy, src.sw, src.sh, -w / 2, -h / 2, w, h);
    ctx.restore();
  };

  FFS.updateArtworkUI = function () {
    const loaded = FFS.hasArtwork();
    const dz = $('om-dropzone');
    const lbl = $('om-file-label');
    const meta = $('om-file-meta');
    const cropBtn = $('btn-om-crop');
    const clrBtn = $('btn-om-clear');
    const quickBtn = $('btn-quick-om');
    const ratioEl = $('om-ratio-info');

    if (dz) dz.classList.toggle('loaded', loaded);
    if (cropBtn) {
      cropBtn.disabled = !loaded;
      FFS.setHelp(cropBtn,{title:'Выделение полотна на ОМ',body:loaded?'Рамкой выделите один полный шаг полотна, исключив поля файла.':'Сначала загрузите оригинал-макет.'});
    }
    if (clrBtn) clrBtn.disabled = !loaded;
    if (quickBtn) {
      quickBtn.textContent = loaded ? 'Заменить макет' : 'Макет';
    }

    if (loaded) {
      if (lbl) lbl.textContent = FFS.artwork.fileName || 'Оригинал-макет загружен';
      if (meta) meta.textContent = `${FFS.artwork.naturalW} × ${FFS.artwork.naturalH} px • Клик для замены`;
      if (ratioEl) {
        const src = FFS.getArtworkSourceRect(FFS.state);
        const imgRatio = src.sw / Math.max(1, src.sh);
        const bagRatio = FFS.state.B / Math.max(1, FFS.state.A);
        const diffPct = FFS.artworkProportionDeviation(FFS.state);
        const status = diffPct <= 3.5
          ? `<span style="color:#166534;font-weight:700;">Совпадает: расхождение ${diffPct.toFixed(1)}% не больше 3.5%</span>`
          : `<span style="color:#92400e;font-weight:700;">Расхождение ${diffPct.toFixed(1)}% больше 3.5%, проверьте обрезку</span>`;
        ratioEl.innerHTML =
          `Пропорция макета (ширина файла / высота файла) <b>${imgRatio.toFixed(3)}</b>, полотно B/A (ширина / длина) <b>${bagRatio.toFixed(3)}</b><br>` +
          status;
      }
    } else {
      if (lbl) lbl.textContent = 'Нажмите или перетащите картинку макета';
      if (meta) meta.textContent = 'PNG, JPG, WebP. Картинка ляжет на чертёж и на рукав';
      if (ratioEl) ratioEl.textContent = 'Загрузите макет, чтобы сверить его пропорции с шириной B и длиной A.';
    }
  };

  let artworkRequest = 0;
  function decodeArtwork(source, request, uploaded) {
    const img = new Image();
    img.onload = () => {
      if (request !== artworkRequest) return;
      $('btn-save-preset').disabled = false;
      FFS.artwork = { img, fileName: source.name, naturalW: img.naturalWidth, naturalH: img.naturalHeight, source };
      if (uploaded) {
        FFS.state.omShow2D = FFS.state.omShow3D = true;
        FFS.syncStateToInputs();
        FFS.showToast(`Макет ${source.name} загружен`);
      }
      FFS.updateAll(false);
    };
    img.onerror = () => { if (request === artworkRequest) { $('btn-save-preset').disabled = false; FFS.showToast('Не удалось прочитать изображение'); } };
    img.src = source.src;
  }

  FFS.restoreArtwork = function (source) {
    const request = ++artworkRequest;
    seamCache = null;
    FFS.closeCropModal();
    $('btn-save-preset').disabled = false;
    FFS.artwork = { img: null, fileName: '', naturalW: 0, naturalH: 0, source };
    if (source) decodeArtwork(source, request, false);
  };

  FFS.loadArtworkFile = async function (file) {
    if (!file) return;
    if (file.size > FFS.importLimits.artwork) {
      FFS.showToast('Один ОМ не должен превышать 20 MiB.');
      return;
    }
    const request = ++artworkRequest;
    const save = $('btn-save-preset');
    save.disabled = true;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (request !== artworkRequest) return;
      const type = await FFS.checkArtworkBytes(bytes, file.type === 'application/octet-stream' ? '' : file.type);
      if (request !== artworkRequest) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (request === artworkRequest) decodeArtwork({name:file.name, src:reader.result}, request, true);
      };
      reader.onerror = () => {
        if (request !== artworkRequest) return;
        save.disabled = false;
        FFS.showToast('Не удалось прочитать файл ОМ.');
      };
      reader.readAsDataURL(new Blob([bytes], {type}));
    } catch (error) {
      if (request !== artworkRequest) return;
      save.disabled = false;
      FFS.showToast(error.message || 'Не удалось открыть ОМ.');
    }
  };

  FFS.triggerUploadOM = function () {
    const inp = $('in-om-file');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  };

  FFS.clearArtwork = function () {
    FFS.restoreArtwork(null);
    FFS.updateArtworkUI();
    if (typeof FFS.updateAll === 'function') FFS.updateAll(false);
    if (typeof FFS.showToast === 'function') FFS.showToast('Макет убран');
  };

  FFS.resetArtworkCrop = function () {
    FFS.state.omCropL = 0;
    FFS.state.omCropR = 0;
    FFS.state.omCropT = 0;
    FFS.state.omCropB = 0;
    if (typeof FFS.syncStateToInputs === 'function') FFS.syncStateToInputs();
    FFS.updateArtworkUI();
    if (typeof FFS.updateAll === 'function') FFS.updateAll(false);
  };

  // ===================== INTERACTIVE CROP MODAL =====================
  function drawCropModal() {
    if (!cropCanvas || !cropCtx || !FFS.hasArtwork()) return;
    const wrap = cropCanvas.parentElement;
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    if (W < 20 || H < 20) return;

    const dpr = window.devicePixelRatio || 1;
    if (cropCanvas.width !== Math.floor(W * dpr) || cropCanvas.height !== Math.floor(H * dpr)) {
      cropCanvas.width = Math.floor(W * dpr);
      cropCanvas.height = Math.floor(H * dpr);
    }
    cropCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cropCtx.clearRect(0, 0, W, H);

    const pad = 22;
    const nw = FFS.artwork.naturalW;
    const nh = FFS.artwork.naturalH;
    const sc = Math.min((W - pad * 2) / nw, (H - pad * 2) / nh);
    const iw = nw * sc;
    const ih = nh * sc;
    const ix = (W - iw) / 2;
    const iy = (H - ih) / 2;
    cropBox = { ix, iy, iw, ih };

    cropCtx.drawImage(FFS.artwork.img, ix, iy, iw, ih);

    const x1 = ix + iw * (cropDraft.L / 100);
    const x2 = ix + iw * (1 - cropDraft.R / 100);
    const y1 = iy + ih * (cropDraft.T / 100);
    const y2 = iy + ih * (1 - cropDraft.B / 100);
    const rw = Math.max(2, x2 - x1);
    const rh = Math.max(2, y2 - y1);

    // Dark mask outside selection
    cropCtx.fillStyle = 'rgba(15, 23, 42, 0.56)';
    cropCtx.fillRect(ix, iy, iw, Math.max(0, y1 - iy));
    cropCtx.fillRect(ix, y2, iw, Math.max(0, iy + ih - y2));
    cropCtx.fillRect(ix, y1, Math.max(0, x1 - ix), rh);
    cropCtx.fillRect(x2, y1, Math.max(0, ix + iw - x2), rh);

    // Selection frame & rule-of-thirds / center cross
    cropCtx.strokeStyle = '#3b82f6';
    cropCtx.lineWidth = 2;
    cropCtx.strokeRect(x1, y1, rw, rh);

    cropCtx.save();
    cropCtx.strokeStyle = 'rgba(96, 165, 250, 0.55)';
    cropCtx.lineWidth = 1;
    cropCtx.setLineDash([5, 4]);
    cropCtx.beginPath();
    cropCtx.moveTo((x1 + x2) / 2, y1); cropCtx.lineTo((x1 + x2) / 2, y2);
    cropCtx.moveTo(x1, (y1 + y2) / 2); cropCtx.lineTo(x2, (y1 + y2) / 2);
    cropCtx.stroke();
    cropCtx.restore();

    // 8 resize handles
    const handles = [
      [x1, y1], [(x1 + x2) / 2, y1], [x2, y1],
      [x1, (y1 + y2) / 2], [x2, (y1 + y2) / 2],
      [x1, y2], [(x1 + x2) / 2, y2], [x2, y2]
    ];
    cropCtx.fillStyle = '#ffffff';
    cropCtx.strokeStyle = '#2563eb';
    cropCtx.lineWidth = 2;
    handles.forEach(([hx, hy]) => {
      cropCtx.fillRect(hx - 5, hy - 5, 10, 10);
      cropCtx.strokeRect(hx - 5, hy - 5, 10, 10);
    });

    const stats = $('crop-stats');
    if (stats) {
      const selW = nw * (1 - (cropDraft.L + cropDraft.R) / 100);
      const selH = nh * (1 - (cropDraft.T + cropDraft.B) / 100);
      const rSel = selW / Math.max(1, selH);
      const rBag = FFS.state.B / Math.max(1, FFS.state.A);
      const diff = Math.abs(rSel - rBag) / rBag * 100;
      stats.textContent =
        `Лево ${cropDraft.L.toFixed(1)}%, право ${cropDraft.R.toFixed(1)}%, верх ${cropDraft.T.toFixed(1)}%, низ ${cropDraft.B.toFixed(1)}%. ` +
        `Рамка ${rSel.toFixed(3)}, полотно B/A ${rBag.toFixed(3)}, расхождение ${diff.toFixed(1)}%`;
    }
  }

  function hitCropHandle(mx, my) {
    if (!cropBox) return 'new';
    const { ix, iy, iw, ih } = cropBox;
    const x1 = ix + iw * (cropDraft.L / 100);
    const x2 = ix + iw * (1 - cropDraft.R / 100);
    const y1 = iy + ih * (cropDraft.T / 100);
    const y2 = iy + ih * (1 - cropDraft.B / 100);
    const near = (a, b) => Math.abs(a - b) <= 10;

    if (near(mx, x1) && near(my, y1)) return 'tl';
    if (near(mx, x2) && near(my, y1)) return 'tr';
    if (near(mx, x1) && near(my, y2)) return 'bl';
    if (near(mx, x2) && near(my, y2)) return 'br';
    if (near(mx, x1) && my >= y1 && my <= y2) return 'l';
    if (near(mx, x2) && my >= y1 && my <= y2) return 'r';
    if (near(my, y1) && mx >= x1 && mx <= x2) return 't';
    if (near(my, y2) && mx >= x1 && mx <= x2) return 'b';
    if (mx > x1 && mx < x2 && my > y1 && my < y2) return 'move';
    return 'new';
  }

  FFS.openCropModal = function () {
    if (!FFS.hasArtwork()) return;
    const modal = $('crop-modal');
    if (!modal) return;
    cropDraft = {
      L: FFS.state.omCropL || 0,
      R: FFS.state.omCropR || 0,
      T: FFS.state.omCropT || 0,
      B: FFS.state.omCropB || 0
    };
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(drawCropModal, 20);
  };

  FFS.closeCropModal = function () {
    const modal = $('crop-modal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    cropDrag = null;
  };

  FFS.resetCropDraft = function () {
    cropDraft = { L: 0, R: 0, T: 0, B: 0 };
    drawCropModal();
  };

  FFS.applyCropModal = function () {
    FFS.state.omCropL = Math.round(cropDraft.L * 10) / 10;
    FFS.state.omCropR = Math.round(cropDraft.R * 10) / 10;
    FFS.state.omCropT = Math.round(cropDraft.T * 10) / 10;
    FFS.state.omCropB = Math.round(cropDraft.B * 10) / 10;
    if (typeof FFS.syncStateToInputs === 'function') FFS.syncStateToInputs();
    FFS.updateArtworkUI();
    FFS.closeCropModal();
    if (typeof FFS.updateAll === 'function') FFS.updateAll(false);
    if (typeof FFS.showToast === 'function') FFS.showToast('Рамка макета применена');
  };

  const seamBandMm = 4;
  const seamBinMm = 2;
  const seamPixelsPerMm = 3;

  function sampleSeamBand(st, start) {
    const canvas = document.createElement('canvas');
    canvas.width = seamBandMm * seamPixelsPerMm;
    canvas.height = Math.ceil(st.A * seamPixelsPerMm);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    FFS.drawArtworkOnCtx(ctx, -start * seamPixelsPerMm, 0,
      st.B * seamPixelsPerMm, canvas.height, st.omFlipX, st.omRot180, 1, st);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const binHeight = seamBinMm * seamPixelsPerMm;
    const profile = [];
    for (let y = 0; y < canvas.height; y += binHeight) {
      const end = Math.min(y + binHeight, canvas.height) * canvas.width;
      const begin = y * canvas.width;
      const rgb = [0, 0, 0];
      for (let i = begin; i < end; i++) {
        for (let c = 0; c < 3; c++) rgb[c] += pixels[i * 4 + c];
      }
      profile.push(rgb.map(sum => sum / (end - begin)));
    }
    return profile;
  }

  function compareSeamBands(a, b, shift) {
    const first = Math.max(0, -shift), last = Math.min(a.length, b.length - shift);
    let sum = 0, max = 0;
    for (let i = first; i < last; i++) {
      const color = a[i], other = b[i + shift];
      const difference = Math.max(...color.map((v, c) => Math.abs(v - other[c])));
      sum += difference;
      max = Math.max(max, difference);
    }
    return { mean: sum / (last - first), max };
  }

  // Ищет сдвиг на всю высоту профиля, не только на ±12 мм. Иначе большой сдвиг звучит как другой цвет.
  FFS.measureSeamShift = function (left, right) {
    const matches = score => score.mean <= 12 && score.max <= 48 && Number.isFinite(score.mean);
    if (matches(compareSeamBands(left, right, 0))) return { colorsMatch: true, shiftMm: 0 };
    const maxShift = Math.max(0, Math.min(left.length, right.length) - 1);
    const minOverlap = Math.min(left.length, right.length, 4);
    let bestShift = 0;
    let bestCost = Infinity;
    for (let shift = -maxShift; shift <= maxShift; shift++) {
      if (shift === 0) continue;
      const overlap = Math.min(left.length, right.length - shift) - Math.max(0, -shift);
      if (overlap < minOverlap) continue;
      const score = compareSeamBands(left, right, shift);
      if (!matches(score)) continue;
      const cost = score.mean + 0.5 * Math.abs(shift);
      if (cost < bestCost) {
        bestCost = cost;
        bestShift = shift;
      }
    }
    if (!bestShift) return { colorsMatch: false, shiftMm: 0 };
    return { colorsMatch: true, shiftMm: Math.abs(bestShift) * seamBinMm };
  };

  // Сдвиг до 3 мм ещё считается продолжением рисунка. Цвета сравниваются отдельно.
  FFS.describeSeamArtwork = function (colorsMatch, shiftMm, uniform) {
    const result = (status, text) => [{ label: 'Стык рисунка на шве S1', status, text }];
    const pair = ' Сравниваются цвет у наружного края T1 и цвет у линии S1, это одна пара шва, не второй шов.';
    const shift = Math.abs(Number(shiftMm) || 0);
    if (colorsMatch && shift <= 3) {
      return uniform
        ? result('ok', 'Однотонные края у шва S1 совпадают.' + pair)
        : result('ok', 'Рисунок на шве S1 продолжается.' + pair);
    }
    if (colorsMatch) return result('warn', `Рисунок на шве S1 смещён на ${shift} мм.` + pair);
    return result('warn', 'Цвет или рисунок на шве S1 не совпадает.' + pair);
  };

  FFS.analyzeSeamArtwork = function (st = FFS.state) {
    if (!st.S1 || !FFS.hasArtwork()) return [];
    const g = FFS.getGeom(st);
    const seamCut = g.seamS1 - st.T1;
    const result = (status, text) => [{ label: 'Стык рисунка на шве S1', status, text }];
    if (g.seamS1 > st.B || seamCut - seamBandMm < g.s7 || seamCut > st.B) {
      return result('warn', 'Недостаточно полотна в зоне стыка для проверки рисунка');
    }

    const key = [st.B, st.A, seamCut, st.omFlipX, st.omRot180,
      st.omCropL, st.omCropR, st.omCropT, st.omCropB].join('|');
    if (seamCache && seamCache.image === FFS.artwork.img && seamCache.key === key) return seamCache.rows;
    const left = sampleSeamBand(st, 0);
    const right = sampleSeamBand(st, seamCut - seamBandMm);
    // A close match must agree in color as well as in vertical placement.
    // The thresholds are for a raster preview and do not grade print quality.
    const uniform = left.every(rgb => rgb.every((value, c) => Math.abs(value - left[0][c]) <= 12));
    const found = FFS.measureSeamShift(left, right);
    const rows = FFS.describeSeamArtwork(found.colorsMatch, found.shiftMm, uniform);
    seamCache = { image: FFS.artwork.img, key, rows };
    return rows;
  };

  FFS.initArtworkEvents = function () {
    const fileInp = $('in-om-file');
    if (fileInp) {
      fileInp.addEventListener('change', e => {
        const f = e.target.files && e.target.files[0];
        if (f) FFS.loadArtworkFile(f);
      });
    }

    // Drag-and-drop image onto dropzone OR directly onto 2D canvas
    [$('om-dropzone'), $('wrap-2d')].forEach(target => {
      if (!target) return;
      target.addEventListener('dragover', e => {
        e.preventDefault();
        target.classList.add('dragover');
      });
      target.addEventListener('dragleave', () => {
        target.classList.remove('dragover');
      });
      target.addEventListener('drop', e => {
        e.preventDefault();
        target.classList.remove('dragover');
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) FFS.loadArtworkFile(f);
      });
    });

    cropCanvas = $('crop-canvas');
    if (!cropCanvas) return;
    cropCtx = cropCanvas.getContext('2d');

    const modal = $('crop-modal');
    if (modal) {
      modal.addEventListener('mousedown', e => {
        if (e.target === modal) FFS.closeCropModal();
      });
    }

    cropCanvas.addEventListener('pointerdown', e => {
      if (!cropBox) return;
      const rect = cropCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const mode = hitCropHandle(mx, my);
      cropDrag = { mode, startX: mx, startY: my, orig: { ...cropDraft } };
    });

    window.addEventListener('pointermove', e => {
      if (!cropCanvas || !cropBox) return;
      const modalEl = $('crop-modal');
      if (!modalEl || !modalEl.classList.contains('open')) return;
      const rect = cropCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (!cropDrag) {
        const h = hitCropHandle(mx, my);
        const curMap = {
          tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize',
          l: 'ew-resize', r: 'ew-resize', t: 'ns-resize', b: 'ns-resize',
          move: 'move', new: 'crosshair'
        };
        cropCanvas.style.cursor = curMap[h] || 'crosshair';
        return;
      }

      const { ix, iy, iw, ih } = cropBox;
      const pxToPctX = px => clamp(((px - ix) / iw) * 100, 0, 100);
      const pxToPctY = py => clamp(((py - iy) / ih) * 100, 0, 100);
      const o = cropDrag.orig;
      const m = cropDrag.mode;

      if (m === 'new') {
        const aX = pxToPctX(cropDrag.startX), bX = pxToPctX(mx);
        const aY = pxToPctY(cropDrag.startY), bY = pxToPctY(my);
        [cropDraft.L, cropDraft.R] = FFS.normalizeCropPair(Math.min(aX, bX), 100 - Math.max(aX, bX));
        [cropDraft.T, cropDraft.B] = FFS.normalizeCropPair(Math.min(aY, bY), 100 - Math.max(aY, bY));
      } else if (m === 'move') {
        const dx = clamp((mx - cropDrag.startX) * 100 / iw, -o.L, o.R);
        const dy = clamp((my - cropDrag.startY) * 100 / ih, -o.T, o.B);
        cropDraft.L = o.L + dx;
        cropDraft.R = o.R - dx;
        cropDraft.T = o.T + dy;
        cropDraft.B = o.B - dy;
      } else {
        if (m.includes('l')) cropDraft.L = clamp(pxToPctX(mx), 0, 92 - cropDraft.R);
        if (m.includes('r')) cropDraft.R = clamp(100 - pxToPctX(mx), 0, 92 - cropDraft.L);
        if (m.includes('t')) cropDraft.T = clamp(pxToPctY(my), 0, 92 - cropDraft.B);
        if (m.includes('b')) cropDraft.B = clamp(100 - pxToPctY(my), 0, 92 - cropDraft.T);
      }
      drawCropModal();
    });

    const endCropDrag = () => { cropDrag = null; };
    window.addEventListener('pointerup', endCropDrag);
    window.addEventListener('pointercancel', endCropDrag);

    window.addEventListener('resize', () => {
      const modalEl = $('crop-modal');
      if (modalEl && modalEl.classList.contains('open')) drawCropModal();
    });
  };
})(window);
