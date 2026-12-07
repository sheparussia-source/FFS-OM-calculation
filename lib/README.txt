Локальный офлайн-режим Three.js
================================

По умолчанию загрузчик js/three-loader.js ищет Three.js в таком порядке:
  1. ./lib/three.min.js   (локальная копия — 100% автономно без интернета)
  2. https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js
  3. https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js

В репозитории уже лежит lib/three.min.js, сборка r128, лицензия MIT в lib/LICENSE.
Загрузчик берёт этот файл первым. CDN остаётся запасным и версию не поднимает.
Это не новый предел станка и не замена расчёта.
