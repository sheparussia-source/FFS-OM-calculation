(function (root) {
  'use strict';

  // Polyfill CanvasRenderingContext2D.roundRect for older factory PC browsers
  if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      const rad = Math.min(Array.isArray(r) ? r[0] : (r || 0), w / 2, h / 2);
      this.moveTo(x + rad, y);
      this.arcTo(x + w, y, x + w, y + h, rad);
      this.arcTo(x + w, y + h, x, y + h, rad);
      this.arcTo(x, y + h, x, y, rad);
      this.arcTo(x, y, x + w, y, rad);
      this.closePath();
      return this;
    };
  }

  const FFS = root.FFS = root.FFS || {};
  const STORAGE_KEY = 'ffs_bag_cad_user_presets_v1';

  FFS.$ = function (id) { return document.getElementById(id); };
  FFS.clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };

  // null, если число уже внутри предела. Иначе предел, которым его заменяют.
  FFS.replacedByLimit = function (value, min, max) {
    if (!Number.isFinite(value)) return null;
    const limited = FFS.clamp(value, min, max);
    return limited === value ? null : limited;
  };

  FFS.limitReplacementNote = function (name, raw, limit) {
    return `Поле ${name}. ${raw} заменено на предел ${FFS.formatNum(limit)}.`;
  };

  // Запятая и точка - десятичные разделители. Пробел между разрядами снимается.
  FFS.parseLocaleNumber = function (raw) {
    if (typeof raw === 'number') return raw;
    if (raw == null) return NaN;
    let s = String(raw).trim();
    if (!s) return NaN;
    // Accept grouped thousands only in complete groups, and consume the whole field.
    const groupedSpace = /^[+-]?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/;
    if (groupedSpace.test(s)) s = s.replace(/\s/g, '');
    if (s.includes(',') && s.includes('.')) {
      if (/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '');
      else if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '');
      else return NaN;
    }
    s = s.replace(',', '.');
    return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) ? Number(s) : NaN;
  };

  FFS.formatNum = function (n) {
    if (!Number.isFinite(n)) return '';
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 10000) / 10000);
  };

  FFS.normalizeCropPair = function (a, b) {
    let x = FFS.clamp(FFS.parseLocaleNumber(a), 0, 92);
    let y = FFS.clamp(FFS.parseLocaleNumber(b), 0, 92);
    if (!Number.isFinite(x)) x = 0;
    if (!Number.isFinite(y)) y = 0;
    if (x + y > 92) {
      const k = 92 / (x + y);
      x = Math.round(x * k * 10) / 10;
      y = Math.round(y * k * 10) / 10;
      if (x + y > 92) {
        const over = Math.round((x + y - 92) * 10) / 10;
        if (x >= y) x = Math.round((x - over) * 10) / 10;
        else y = Math.round((y - over) * 10) / 10;
      }
    }
    return [x, y];
  };

  FFS.NUM_RANGES = {
    A: [150, 2500], B: [200, 3000], B1: [80, 1500], B2: [10, 600],
    B3: [10, 1200], B4: [0, 1200], T1: [0, 150], T2: [0, 150],
    symMargin: [0, 200], embW: [5, 200], perfW: [5, 200],
    topSeal: [0, 150], botSeal: [0, 150], deadZone: [0, 100],
    pmW: [2, 150], pmH: [2, 150],
    omOpacity2D: [0, 100], omOpacity3D: [0, 100],
    omCropL: [0, 92], omCropR: [0, 92], omCropT: [0, 92], omCropB: [0, 92]
  };
  FFS.smoothstep = function (e0, e1, x) {
    const t = FFS.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // Neutral starting geometry (no hardcoded client/TK/RL presets)
  FFS.DEFAULT_STATE = {
    A: 700, B: 880, autoB: false, autoB4: true, B1: 300, B2: 120, B2tolM: -6, B2tolP: 6,
    B3: 150, B4: 150, T1: 8, T2: 32, t1InB3: false,
    productMode: 'one', S1: true, S2: false, S3: false, S2off: 35, S3off: 0, S3atS1: false,
    symMode: 'face_back', symMargin: 15, showZones: true, mirror2d: false,
    embOn: false, embW: 62, embRollerId: 'manual', embAlign: 'left', E: [null, null, null, null, null],
    perfOn: false, perfAllowGusset: false, perfW: 25, perfRollerId: 'manual', perfAlign: 'left', P: [null, null, null, null],
    cutExtOn: false, C1: 50, D1: 80, cutExtPat: '3x6',
    cutIntOn: false, C2: 750, D2: 250, cutIntPat: '3x6',
    fgOn: false, F: 820, G: 200,
    pmOn: false, pmW: 40, pmH: 15, pmX: 50, pmY: 25, pmColor: '#000000',
    scheme: 'A1',
    transOn: false, topSeal: 20, botSeal: 20, deadZone: 10,
    omShow2D: true, omShow3D: true, omHideLabels3D: true,
    omOpacity2D: 55, omOpacity3D: 100, omFlipX: false, omRot180: false,
    omCropL: 0, omCropR: 0, omCropT: 0, omCropB: 0
  };

  FFS.cloneDefaultState = function () {
    return JSON.parse(JSON.stringify(FFS.DEFAULT_STATE));
  };

  FFS.sanitizeState = function (raw) {
    const base = FFS.cloneDefaultState();
    if (!raw || typeof raw !== 'object') return base;

    const numKeys = ['A', 'B', 'B1', 'B2', 'B2tolM', 'B2tolP', 'B3', 'B4', 'T1', 'T2',
      'S2off', 'S3off', 'symMargin', 'embW', 'perfW', 'C1', 'D1', 'C2', 'D2', 'F', 'G',
      'pmW', 'pmH', 'pmX', 'pmY', 'topSeal', 'botSeal', 'deadZone',
      'omOpacity2D', 'omOpacity3D', 'omCropL', 'omCropR', 'omCropT', 'omCropB'];
    const boolKeys = ['autoB', 'autoB4', 't1InB3', 'S1', 'S2', 'S3', 'S3atS1', 'showZones', 'mirror2d',
      'embOn', 'perfOn', 'perfAllowGusset', 'cutExtOn', 'cutIntOn', 'fgOn', 'pmOn',
      'transOn', 'omShow2D', 'omShow3D', 'omHideLabels3D', 'omFlipX', 'omRot180'];
    const strKeys = ['symMode', 'embAlign', 'perfAlign', 'cutExtPat', 'cutIntPat', 'pmColor', 'scheme'];

    numKeys.forEach(k => {
      const n = FFS.parseLocaleNumber(raw[k]);
      if (!Number.isFinite(n) && n !== Infinity && n !== -Infinity) return;
      if (k === 'B2tolM') base[k] = FFS.clamp(-Math.abs(n), -30, 0);
      else if (k === 'B2tolP') base[k] = FFS.clamp(Math.abs(n), 0, 30);
      else if (FFS.NUM_RANGES[k]) {
        const [lo, hi] = FFS.NUM_RANGES[k];
        base[k] = FFS.clamp(n, lo, hi);
      } else if (Number.isFinite(n)) base[k] = n;
    });
    boolKeys.forEach(k => {
      if (typeof raw[k] === 'boolean') base[k] = raw[k];
    });
    strKeys.forEach(k => {
      if (typeof raw[k] === 'string' && raw[k].length) base[k] = raw[k];
    });

    if (typeof raw.autoB4 !== 'boolean') {
      // Старый файл без флага. Записанный клапан B4 оставляем как есть, авто его не переписывает.
      const writtenB4 = raw.B4 != null && raw.B4 !== '' && Number.isFinite(FFS.parseLocaleNumber(raw.B4));
      base.autoB4 = writtenB4 ? false : !base.autoB;
    }
    if (base.autoB4 && base.autoB) {
      base.autoB = false;
    }
    if (!['face_back', 'off'].includes(base.symMode)) base.symMode = 'face_back';
    if (!['left', 'center'].includes(base.embAlign)) base.embAlign = 'left';
    const embWidths = {solid62:62,split70:70};
    base.embRollerId = typeof raw.embRollerId === 'string' && Object.hasOwn(embWidths,raw.embRollerId) ? raw.embRollerId : 'manual';
    if (base.embRollerId !== 'manual') base.embW = embWidths[base.embRollerId];
    if (!['left', 'center'].includes(base.perfAlign)) base.perfAlign = 'left';
    const rollerWidths = {'95':95,'73':73,'37':37,split95:95};
    // Legacy numeric widths are unambiguous; other non-string IDs are invalid.
    const perfId = typeof raw.perfRollerId === 'number' && Number.isFinite(raw.perfRollerId) ? String(raw.perfRollerId) : raw.perfRollerId;
    base.perfRollerId = typeof perfId === 'string' && Object.hasOwn(rollerWidths, perfId) ? perfId : 'manual';
    if (base.perfRollerId !== 'manual') base.perfW = rollerWidths[base.perfRollerId];
    if (!['A1', 'A2'].includes(base.scheme)) base.scheme = 'A1';
    // Старый заказ без поля: два включённых шва S1 и S3 - это воздушный клапан, иначе один шов.
    // Сдвиги и авто B / авто B4 здесь не переписываются.
    if (raw.productMode === 'channel' || raw.productMode === 'one') base.productMode = raw.productMode;
    else base.productMode = base.S1 && base.S3 ? 'channel' : 'one';

    const optNum = v => {
      const n = FFS.parseLocaleNumber(v);
      return Number.isFinite(n) ? Math.max(0, n) : null;
    };
    if (Array.isArray(raw.E)) {
      base.E = [0, 1, 2, 3, 4].map(i => optNum(raw.E[i]));
    }
    if (Array.isArray(raw.P)) {
      base.P = [0, 1, 2, 3].map(i => optNum(raw.P[i]));
    }

    const b3min = base.t1InB3 ? base.T1 + 10 : 10;
    base.B3 = FFS.clamp(base.B3, b3min, 1200);
    if (typeof FFS.finalizeAutoBalance === 'function') FFS.finalizeAutoBalance(base);
    ['C1', 'C2', 'F', 'pmX'].forEach(k => { base[k] = FFS.clamp(base[k], 0, base.B); });
    ['D1', 'D2', 'G', 'pmY'].forEach(k => { base[k] = FFS.clamp(base[k], 0, base.A); });
    const lr = FFS.normalizeCropPair(base.omCropL, base.omCropR);
    const tb = FFS.normalizeCropPair(base.omCropT, base.omCropB);
    base.omCropL = lr[0]; base.omCropR = lr[1];
    base.omCropT = tb[0]; base.omCropB = tb[1];
    return base;
  };

  function readArtwork(value) {
    if (!value || typeof value.src !== 'string' || !/^data:image\/(?:png|jpeg|webp);base64,/i.test(value.src)) return null;
    return { name: String(value.name || 'ОМ'), src: value.src };
  }

  FFS.loadSavedPresets = function () {
    try {
      const raw = root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(item => item && typeof item.name === 'string' && item.name.trim())
        .map(item => ({
          id: String(item.id || ('p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7))),
          name: item.name.trim().slice(0, 80),
          updatedAt: item.updatedAt || new Date().toISOString(),
          artwork: readArtwork(item.artwork),
          data: FFS.sanitizeState(item.data)
        }));
    } catch (e) {
      return [];
    }
  };

  // Keep images with their order. IndexedDB has room for production-size artwork.
  // On first use import the original localStorage records in one upgrade transaction.
  let db;
  FFS.savedPresets = FFS.loadSavedPresets();
  FFS.presetsReady = new Promise(resolve => {
    let request;
    try { request = root.indexedDB.open('ffs_bag_cad', 1); }
    catch { resolve(); return; }
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('presets', { keyPath: 'id' });
      FFS.savedPresets.forEach(preset => store.put(preset));
    };
    request.onerror = () => resolve();
    request.onsuccess = () => {
      db = request.result;
      const read = db.transaction('presets').objectStore('presets').getAll();
      read.onsuccess = () => { FFS.savedPresets = read.result; resolve(); };
      read.onerror = () => { db.close(); db = null; resolve(); };
    };
  });

  async function persistChanges(changed, removedId) {
    await FFS.presetsReady;
    try {
      if (!db) {
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(FFS.savedPresets));
        return true;
      }
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('presets', 'readwrite');
        const store = tx.objectStore('presets');
        changed.forEach(preset => store.put(preset));
        if (removedId) store.delete(removedId);
        tx.oncomplete = () => resolve(true);
        tx.onabort = () => reject(tx.error);
      });
    } catch { return false; }
  }

  FFS.getPresetById = function (id) {
    return FFS.savedPresets.find(p => p.id === id) || null;
  };

  FFS.findPresetByName = function (name) {
    const norm = String(name || '').trim().toLowerCase();
    if (!norm) return null;
    return FFS.savedPresets.find(p => p.name.trim().toLowerCase() === norm) || null;
  };

  FFS.saveCurrentAsPreset = async function (name) {
    await FFS.presetsReady;
    const clean = String(name || '').trim().slice(0, 80);
    if (!clean) return null;

    const snapshot = FFS.sanitizeState(FFS.state);
    const existing = FFS.findPresetByName(clean);
    let updated = false;
    let target;

    if (existing) {
      existing.name = clean;
      existing.data = snapshot;
      existing.updatedAt = new Date().toISOString();
      target = existing;
      updated = true;
    } else {
      target = {
        id: 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        name: clean,
        updatedAt: new Date().toISOString(),
        data: snapshot
      };
      FFS.savedPresets.push(target);
    }

    target.artwork = FFS.artwork.source || null;
    const stored = await persistChanges([target]);
    return { preset: target, updated, stored };
  };

  FFS.deletePresetById = async function (id) {
    await FFS.presetsReady;
    const idx = FFS.savedPresets.findIndex(p => p.id === id);
    if (idx === -1) return null;
    const removed = FFS.savedPresets.splice(idx, 1)[0];
    if (!await persistChanges([], id)) {
      FFS.savedPresets.splice(idx, 0, removed);
      return null;
    }
    return removed;
  };

  FFS.serializePresetsJSON = function () {
    return JSON.stringify({
      app: 'FFS Bag CAD',
      version: 2,
      exportedAt: new Date().toISOString(),
      presets: FFS.savedPresets
    }, null, 2);
  };

  FFS.importPresetsFromJSON = async function (jsonText, confirmOverwrite) {
    await FFS.presetsReady;
    const parsed = JSON.parse(jsonText);
    let incoming = [];
    if (Array.isArray(parsed)) incoming = parsed;
    else if (parsed && Array.isArray(parsed.presets)) incoming = parsed.presets;
    else if (parsed && typeof parsed.name === 'string' && parsed.data) incoming = [parsed];
    else throw new Error('Неверный формат JSON');

    const orders = incoming
      .filter(item => item && typeof item.name === 'string' && item.name.trim())
      .map(item => ({ item, cleanName: item.name.trim().slice(0, 80).trimEnd() }));
    const namesByKey = new Map();
    const duplicateNames = new Set();
    for (const { cleanName } of orders) {
      const key = cleanName.toLowerCase();
      if (namesByKey.has(key)) duplicateNames.add(namesByKey.get(key));
      else namesByKey.set(key, cleanName);
    }
    if (duplicateNames.size) {
      return { added: 0, updated: 0, cancelled: true, duplicateNames: [...duplicateNames] };
    }

    const conflicts = new Set();
    for (const { cleanName } of orders) {
      const existing = FFS.findPresetByName(cleanName);
      if (existing) conflicts.add(existing.name);
    }
    if (conflicts.size && confirmOverwrite?.([...conflicts]) !== true) {
      return { added: 0, updated: 0, cancelled: true };
    }

    const changed = new Set();
    let added = 0;
    let updated = 0;
    orders.forEach(({ item, cleanName }) => {
      const data = FFS.sanitizeState(item.data || item);
      const existing = FFS.findPresetByName(cleanName);
      if (existing) {
        existing.data = data;
        existing.artwork = readArtwork(item.artwork);
        changed.add(existing);
        existing.updatedAt = item.updatedAt || new Date().toISOString();
        updated++;
      } else {
        FFS.savedPresets.push({
          id: 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
          name: cleanName,
          artwork: readArtwork(item.artwork),
          updatedAt: item.updatedAt || new Date().toISOString(),
          data
        });
        changed.add(FFS.savedPresets[FFS.savedPresets.length - 1]);
        added++;
      }
    });

    const stored = await persistChanges(changed);
    return { added, updated, stored };
  };

  FFS.state = FFS.cloneDefaultState();
  FFS.ui = {
    foldPct: 65,
    foldDisplayMode: 'illustrative',
    cleanArtwork3D: false,
    isPlaying: false,
    playDir: 1,
    foldTarget: null,
    xrayOn: false,
    symNote: '',
    activePresetId: ''
  };
  FFS.artwork = {
    img: null,
    fileName: '',
    naturalW: 0,
    naturalH: 0
  };
})(window);
