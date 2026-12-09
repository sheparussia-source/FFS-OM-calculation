/*
 * SHEPAX UI Theme, Portal Navigation, Mobile Pane Switcher & Touch-Mode Controls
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

  /* Unified with SHEPAX-Portal: light mode shows Moon + "Тёмная" (target), dark mode shows Sun + "Светлая" */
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
      labelEl.textContent = isDark ? 'Светлая' : 'Тёмная';
    }
  }

  function applyTheme(theme, persist) {
    var normalized = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    if (persist) writeStoredTheme(normalized);
    syncButton(document.getElementById('btn-theme-toggle'), normalized);
  }

  function setMobilePane(target) {
    var main = document.querySelector('.main');
    if (!main) return;
    var pane = (target === '2d' || target === '3d') ? target : 'params';
    main.setAttribute('data-mobile-pane', pane);

    var buttons = document.querySelectorAll('#mobile-pane-nav .mp-btn');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var active = btn.getAttribute('data-mobile-target') === pane;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }

    if (window.FFS) {
      if (pane === '2d' && typeof window.FFS.resize2D === 'function') {
        setTimeout(function () { window.FFS.resize2D(); }, 20);
      } else if (pane === '3d' && typeof window.FFS.resize3D === 'function') {
        setTimeout(function () {
          window.FFS.resize3D();
          if (typeof window.FFS.drawCrossSection === 'function') window.FFS.drawCrossSection();
        }, 20);
      }
    }
  }

  function wireTouchToggle(btnId, wrapId, activeMsg, scrollMsg) {
    var btn = document.getElementById(btnId);
    var wrap = document.getElementById(wrapId);
    if (!btn || !wrap) return;
    btn.addEventListener('click', function () {
      var next = !wrap.classList.contains('touch-interactive');
      wrap.classList.toggle('touch-interactive', next);
      btn.setAttribute('aria-pressed', String(next));
      if (window.FFS && typeof window.FFS.showToast === 'function') {
        window.FFS.showToast(next ? activeMsg : scrollMsg, 2200);
      }
    });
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

    /* Prepared back-to-portal button (inactive while data-portal-url is empty) */
    var portalBtn = document.getElementById('btn-back-to-portal');
    if (portalBtn) {
      portalBtn.addEventListener('click', function (ev) {
        var url = (portalBtn.getAttribute('data-portal-url') || '').trim();
        if (!url) {
          ev.preventDefault();
          if (window.FFS && typeof window.FFS.showToast === 'function') {
            window.FFS.showToast('Переход на главный портал SHEPAX (shepax.ru) будет активирован после развёртывания', 3200);
          }
          return;
        }
        window.location.href = url;
      });
    }

    /* Mobile workspace switcher (Параметры / 2D чертёж / 3D рукав) */
    var mobileNav = document.getElementById('mobile-pane-nav');
    if (mobileNav) {
      mobileNav.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('.mp-btn[data-mobile-target]') : null;
        if (!btn) return;
        setMobilePane(btn.getAttribute('data-mobile-target'));
      });
    }

    /* Keep mobile pane synchronized with header shortcuts */
    var checkBtn = document.getElementById('btn-order-check');
    if (checkBtn) {
      checkBtn.addEventListener('click', function () {
        if (window.innerWidth <= 850) setMobilePane('params');
      });
    }
    var vm2d = document.getElementById('vm-2d');
    if (vm2d) {
      vm2d.addEventListener('click', function () {
        if (window.innerWidth <= 850) setMobilePane('2d');
      });
    }
    var vm3d = document.getElementById('vm-3d');
    if (vm3d) {
      vm3d.addEventListener('click', function () {
        if (window.innerWidth <= 850) setMobilePane('3d');
      });
    }

    /* CR-02 touch interaction mode toggles */
    wireTouchToggle(
      'btn-touch-2d',
      'wrap-2d',
      '2D: режим панорамирования одним пальцем включён',
      '2D: вертикальный свайп прокручивает страницу'
    );
    wireTouchToggle(
      'btn-touch-3d',
      'wrap-3d',
      '3D: свободное вращение по всем осям включено',
      '3D: вертикальный свайп прокручивает страницу'
    );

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
