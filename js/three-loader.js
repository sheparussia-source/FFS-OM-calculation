(function (root) {
  'use strict';

  const FFS = root.FFS;
  FFS.loadThree = function (onReady, onUnavailable) {
    if (root.THREE) {
      onReady();
      return;
    }

    const script = document.createElement('script');
    script.src = './lib/three.min.js';
    script.async = true;

    function unavailable() {
      script.remove();
      const mount = FFS.$('three-mount');
      if (mount) {
        const status = document.createElement('div');
        status.className = 'three-status';
        status.setAttribute('role', 'status');
        status.textContent = '3D недоступно: не загрузилась локальная библиотека Three.js. Расчёты и чертёж 2D работают.';
        mount.replaceChildren(status);
      }
      onUnavailable();
    }

    script.onload = () => root.THREE ? onReady() : unavailable();
    script.onerror = unavailable;
    document.head.appendChild(script);
  };
})(window);
