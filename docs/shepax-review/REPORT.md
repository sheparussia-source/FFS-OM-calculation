# Отчёт приёмки адаптации дизайна SHEPAX (FFS-D01 — FFS-D04)

**Дата:** 09.12.2026  
**Ветка:** `design/shepax`  
**База `origin/main`:** `5eff87cbc5e71583fff7d8f6a7f40fa7af43cfea`  
**Базовый коммит ветки до изменений:** `5fb4225a379c61e9641c925b20b2a88b1d31882e`  
**Ограничения соблюдены:** `main`, GitHub Pages, VPS, DNS, видимость репозитория и исторические файлы `audit/` не изменялись. Все данные на скриншотах — синтетические.

---

## 1. Состав изменений (FFS-D02 / FFS-D03)

Изменены и добавлены **только** файлы слоя оформления и приёмки:

| Файл | Тип | Назначение |
| --- | --- | --- |
| `favicon.svg` | новый | Локальный favicon с утверждённым знаком **SHEPAX Монолит 1C** (`viewBox="0 0 36 36"`, центральный кобальтовый мост `M11.6 16.3H21.2L24.4 19.7H14.8L11.6 16.3Z`). |
| `js/theme-ui.js` | новый | Изолированный скрипт переключения светлой/тёмной темы (`localStorage` ключ `shepax_ffs_theme`, по умолчанию `light`) и закрытия меню `details.preset-menu` по `Escape` / клику вне меню. Не изменяет `window.FFS`, `FFS.state` и хранилище заказов. |
| `index.html` | изменён (`+37 / -8`) | Подключён `favicon.svg`, синхронная инициализация `data-theme` без FOUC, встроен точный SVG-знак **Монолит 1C** в шапке, добавлена кнопка переключения темы `#btn-theme-toggle` (с `data-help-title`/`data-help`, без нативных `title`), подключён `js/theme-ui.js` после `js/app.js`. |
| `styles.css` | изменён | Перенесены токены `--sx-*` светлой (`#F4F6F9 / #FFFFFF / #1D4ED8 / #0D1118 / #3C4556`) и тёмной (`#090B0F / #12151D / #6EA0FF / #F4F6FA / #B8C1D2`) тем, системный стек шрифтов без внешних запросов, выровнены поля ввода и авто-режимы, улучшена иерархия 6 секций `#geo-summary`, адаптированы подсказки `help.js`, модальные окна и `<dialog>`, защищена белая палитра 2D-чертежа (`#wrap-2d`), сцена 3D (`#pane-3d`) и всегда светлая печать `@media print`, улучшена адаптивность (`1920`, `1440`, `1366`, `390`, `zoom 200%`). |
| `docs/shepax-review/` | новый | Синтетические скриншоты `before/` (12 шт.), `after/` (22 шт.) и настоящий отчёт. |

### Проверка diff защищённых файлов (FFS-D03)

Команда:
```powershell
git diff -- js/geometry.js js/canvas2d.js js/scene3d.js js/artwork.js js/presets.js js/orders.js js/geometry-summary.js js/help.js js/app.js js/three-loader.js tests/ audit/ AGENTS.md FORMULAS.md TECHNOLOGY.md ARCHITECTURE.md DECISIONS.md REQUIREMENTS.md TESTING.md GLOSSARY.md ROADMAP.md PROJECT_HANDOVER.md
```
**Результат:** пустой вывод (`0` изменённых строк в защищённых файлах).

---

## 2. Сверка DOM-контракта, ID, обработчиков и скриптов (до / после)

| Параметр | До (`baseline`) | После (`design/shepax`) | Результат |
| --- | --- | --- | --- |
| Количество DOM ID | `157` | `158` (`+btn-theme-toggle`) | Все 157 исходных ID сохранены (`missingIds: []`) |
| Изменённые атрибуты (`tag`, `type`, `min`, `max`, `step`, `onclick`, `data-help-title`, `name`, `inputmode`) | — | `0` изменений | `changedAttrs: []` |
| Нативные `title=""` в `index.html` | `0` | `0` | Подтверждено тестом `audit-remediation.test.cjs` |
| Публичные ключи `Object.keys(window.FFS)` | `144` | `144` | `missingFfsKeys: []`, `addedFfsKeys: []` |
| Порядок загрузки 10 исходных скриптов | `./lib/three.min.js` → `presets` → `geometry` → `artwork` → `canvas2d` → `scene3d` → `three-loader` → `orders` → `geometry-summary` → `help` → `app` | Идентичный префикс + `js/theme-ui.js` в конце | `baseScriptsPrefixOk: true` |
| Контрольные значения шаблона (`A=700, B=880`) | `B4=150, sumB=880, S1=848, backOverlap=0, Polytex средние` | Идентичны | `defaultControlEqual: true` |

---

## 3. Автоматические тесты и стресс-прогон (до / после)

### 3.1. Node-тесты (`node --test`)

Фактическая команда (Windows PowerShell, явный список 4 файлов):
```powershell
node --test tests/calculator.test.cjs tests/audit-remediation.test.cjs tests/artwork-display.test.cjs tests/folding-profile.test.cjs
```

| Прогон | Всего тестов | Пройдено | Провалено | Пропущено | Время |
| --- | --- | --- | --- | --- | --- |
| До изменений (FFS-D01) | `71` | `71` | `0` | `0` | `4520.6 ms` |
| После изменений (FFS-D04) | `71` | `71` | `0` | `0` | `5549.4 ms` |

### 3.2. Штатный стресс-тест (`audit/post-fix/stress.cjs` во временной копии)

Запуск выполнялся во временной копии вне репозитория; исторические файлы `audit/post-fix/stress-summary.json` и `audit/post-fix/FAILED_CASES_AFTER.csv` не изменялись.

| Метрика (`seed: 20261207`) | До изменений | После изменений | Совпадение |
| --- | --- | --- | --- |
| `checksum200000` | `1180393292` | `1180393292` | Да |
| `prefixMatch` | `true` | `true` | Да |
| `failed` | `0` | `0` | Да |
| `audit114` (`checked / oldHits / geometry / picture`) | `2221 / 114 / 75 / 39` | `2221 / 114 / 75 / 39` | Да |
| `polytex` | `140` | `140` | Да |
| `counts` (`oracleMismatch / pitchFalseError / channelOkWhileOutside / hostileNan / profileNan`) | `0 / 0 / 0 / 0 / 0` | `0 / 0 / 0 / 0 / 0` | Да |

---

## 4. Браузерная проверка (Google Chrome Headless via CDP)

### 4.1. Сеть, протокол `file://`, тема и контрастность

- **Исходная тема по умолчанию:** `light` (`data-theme="light"`).
- **Favicon и знак в шапке:** `GET /favicon.svg` → `200 OK`, оба SVG содержат точный путь центрального моста **Монолит 1C**.
- **Сетевой журнал (`127.0.0.1`):** `32` локальных запроса, **`0` внешних запросов** (без Google Fonts, CDN и сторонних ресурсов).
- **Консольные / page ошибки:** `0` (`http://127.0.0.1` и `file://`).
- **Протокол `file://`:** открыт `file:///C:/Ai/SHEPAX/FFS-OM-calculation/index.html`, `FFS.state.B === 880`, переключение `light → dark` работает без ошибок (`errors: []`).
- **Измеренный контраст (WCAG AA+):**
  - **Светлая тема:** заголовок на шапке `18.91:1`, подзаголовок `6.65:1`, основная кнопка `6.70:1`, подписи полей на карточке `9.64:1`, `#wrap-2d` `rgb(255, 255, 255)`, `#pane-3d` `rgb(15, 23, 42)`.
  - **Тёмная тема:** заголовок на шапке `16.87:1`, подзаголовок `6.68:1`, основная кнопка `7.63:1`, подписи полей на карточке `10.08:1`, `#wrap-2d` сохраняет `rgb(255, 255, 255)`, `#pane-3d` сохраняет `rgb(15, 23, 42)`.

### 4.2. Разрешения, `zoom 200%` и переполнение

| Режим / разрешение | `scrollWidth <= innerWidth` (Light) | `scrollWidth <= innerWidth` (Dark) |
| --- | --- | --- |
| `1920×1080` | `1920 <= 1920` (ОК) | `1920 <= 1920` (ОК) |
| `1440×900` | `1440 <= 1440` (ОК) | `1440 <= 1440` (ОК) |
| `1366×768` | `1366 <= 1366` (ОК) | `1366 <= 1366` (ОК) |
| `390×844` (Mobile) | `390 <= 390` (ОК) | `390 <= 390` (ОК) |
| `Zoom 200%` (`720×450` CSS) | `705 <= 720` (ОК) | `705 <= 720` (ОК) |

### 4.3. Функциональные сценарии `AGENTS.md` и `TESTING.md`

| Сценарий | Фактический результат |
| --- | --- |
| Авто `B`, авто `B4`, ручной режим | Взаимоисключение сохранено; `B2=120,25` → `auto-B4 = 149.5` без округления; переключение в `auto-B` снимает `auto-B4`; ручной режим снимает оба флага. |
| `B=940`, `S3` (`+10 мм`) | Первое включение `S3` ставит `70`; после ввода `10` канал `10 мм`, нахлёст `60 мм`, ошибок швов `0`, предупреждение шага `1`, статус канала `ok`. |
| `B=880`, два шва → `S3=918` | `seamS3 = 918`, ошибка «S3 на 918 мм, вне полотна 0-880 мм, выход 38 мм», статус канала `err`, в шапке `Рукав: ошибка` (`pill-err`), показан `#warn-3d`. |
| Клик по `B4` на 2D без изменения | Открыт `#inline-edit` (`150`), закрытие без изменения числа сохранило `autoB4 = true` и `B4 = 150`. |
| Инлайн-редактирование на 2D | Клик по `B1` (`300`) → ввод `310` → `B1 = 310`, `B4` автоматически пересчитан в `140`. |
| `B=1020` и `B=1030`, ход `0 / 50 / 100%` | `B4 = 290` / `300`, предупреждения самопересечения профиля нет (`profileWarn: false`), метки `0% / 50% / 100%` и сечение обновляются. |
| `S1` и синтетический ОМ + обрезка | Однотонный ОМ: `ok` (края совпадают); разноцветный ОМ: `warn` (цвет/рисунок не совпадает); `#crop-modal` открывается и закрывается. |
| Зеркало 2D и 3D | `mirror2d = true`, подпись «Зеркало, кромка T1 справа», `seamErrors: 0`. |
| Экспорт / импорт JSON + сохранение и перезагрузка | Экспорт `FFS Bag CAD v2`, обратный импорт `stored: true`; после перезагрузки заказ сохранён в IndexedDB (`savedOrdersCount: 1`), тема `dark` восстановлена из отдельного ключа `shepax_ffs_theme`. |
| Печать / PDF из тёмной темы | При активной `data-theme="dark"` эмуляция `@media print` даёт `sheetBg: rgb(255, 255, 255)`, `sheetColor: rgb(17, 17, 17)`, `bodyBg: rgb(255, 255, 255)`, `hasDrawingImg: true`; сформирован PDF `114 621` байт. |
| `WebGL-off` (`--disable-webgl --disable-webgl2`) | Показан fallback «Объёмная модель недоступна. Чертёж и сечение рукава работают.», сечение `#canvas-xz` отрисовано (`1517` непустых пикселей). |
| Сплиттер, перетаскивание 2D, модалки, подсказки, клавиатура | Перетаскивание `#splitter` изменило ширину `#pane-2d` (`554px → 617px`); подсказка Polytex (`3` строки таблицы) помещается в экран на `1440×900` и `390×844` (`left: 34, right: 382 <= 390`) и закрывается по `Escape`; модальное окно сохранения и `<dialog>` открываются и закрываются по `Escape`. |
| Длинное название заказа (77 символов) | Обрезается с многоточием; кнопки `Сохранить заказ`, `Печать / PDF`, `2D + 3D`, переключение темы и `Проверка заказа · 2` остаются в пределах окна (`right <= 1426`). |

---

## 5. Известные ограничения и заметки

1. Проверка в браузере выполнялась в Google Chrome (headless CDP) на Windows 11; ручной визуальный просмотр в других движках (Firefox / Safari) на этом этапе не проводился.
2. Открытые PR в репозитории на момент начала работы: `#34` (`test/browser-audit`) и `#20` (`fix/confirmed-air-channel-seam-order`); ветка `design/shepax` отведена от актуального `origin/main` (`5eff87c`), параллельные ветки не затрагивались.
3. Попутные технологические расчёты и формулы не изменялись (строгое соблюдение `FFS-D03`).

---

## 6. Скриншоты для сравнения (синтетические)

- **До (`docs/shepax-review/before/`):** `before_1920x1080.png`, `before_1440x900.png`, `before_1366x768.png`, `before_390x844.png`, `before_tab_geo_summary_1440x900.png`, `before_tab_proc_1440x900.png`, `before_tab_om_1440x900.png`, `before_tab_check_1440x900.png`, `before_mode_2d_1440x900.png`, `before_mode_3d_1440x900.png`, `before_help_popover_1440x900.png`, `before_long_order_warnings_1440x900.png`.
- **После (`docs/shepax-review/after/`):** `after_light_1920x1080.png`, `after_dark_1920x1080.png`, `after_light_1440x900.png`, `after_dark_1440x900.png`, `after_light_1366x768.png`, `after_dark_1366x768.png`, `after_light_390x844.png`, `after_dark_390x844.png`, `after_light_zoom200_720x450.png`, `after_light_geo_summary_1440x900.png`, `after_dark_geo_summary_1440x900.png`, `after_light_tab_proc_1440x900.png`, `after_light_tab_om_1440x900.png`, `after_light_tab_check_1440x900.png`, `after_light_mode_2d_1440x900.png`, `after_light_mode_3d_1440x900.png`, `after_light_help_popover_1440x900.png`, `after_dark_help_popover_1440x900.png`, `after_light_long_order_errors_1440x900.png`, `after_dark_long_order_errors_1440x900.png`, `after_dark_save_modal_1440x900.png`, `after_dark_help_dialog_1440x900.png`.

**Следующий шаг:** независимое ревью ChatGPT и утверждение владельца. Ветка `main` и GitHub Pages не изменялись.
