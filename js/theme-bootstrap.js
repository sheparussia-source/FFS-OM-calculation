try {
    if (window.localStorage.getItem('shepax_ffs_theme') === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  } catch (_) {}
