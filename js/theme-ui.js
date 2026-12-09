/*
 * SHEPAX UI Theme & Presentation Controls (FFS-D02 / FFS-D03)
 * Isolated from calculation engine, order storage, and window.FFS public API.
 * Uses a dedicated localStorage key ('shepax_ffs_theme'); defaults to 'light' for CAD familiarity.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'shepax_ffs_theme';
  var DEFAULT_THEME = 'light';

  function readStoredTheme() {
    try {
      var saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (_) {
      /* Storage may be unavailable under strict file:// or privacy policies */
    }
    return DEFAULT_THEME;
  }

  function writeStoredTheme(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (_) {
      /* Ignore storage write failures */
    }
  }

  function syncButton(btn, theme) {
    if (!btn) return;
    var isDark = theme === 'dark';
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute(
      'aria-label',
      isDark ? 'Переключить на светлую тему' : 'Переключить на тёмную тему'
    );
    var labelEl = btn.querySelector('.theme-toggle-text');
    if (labelEl) {
      labelEl.textContent = isDark ? 'Тёмная' : 'Светлая';
    }
  }

  function applyTheme(theme, persist) {
    var normalized = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    if (persist) writeStoredTheme(normalized);
    syncButton(document.getElementById('btn-theme-toggle'), normalized);
  }

  function initThemeUI() {
    var current = document.documentElement.getAttribute('data-theme');
    if (current !== 'dark' && current !== 'light') {
      current = readStoredTheme();
    }
    applyTheme(current, false);

    var toggleBtn = document.getElementById('btn-theme-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        var now = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(now, true);
      });
    }

    /* Close <details class="preset-menu"> on Escape or click outside for clean keyboard/mouse UX */
    var presetMenu = document.querySelector('details.preset-menu');
    if (presetMenu) {
      document.addEventListener('click', function (ev) {
        if (presetMenu.open && !presetMenu.contains(ev.target)) {
          presetMenu.open = false;
        }
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && presetMenu.open) {
          presetMenu.open = false;
          var summary = presetMenu.querySelector('summary');
          if (summary) summary.focus();
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initThemeUI);
  } else {
    initThemeUI();
  }
})();
