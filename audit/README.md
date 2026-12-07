# Как прогнать проверки

Команды из корня репозитория. Сеть и ключи не нужны.

Штатные и регрессионные тесты:

```
node --test tests/calculator.test.cjs tests/audit-remediation.test.cjs
```

Стресс, seed 20261207. 200000 геометрий, 20000 мусорных вводов, 20000 профилей, 20000 швов, прежние 114 пересечений и ширины 880, 940, 1020, 1030, 1500. Сводка пишется в audit/post-fix/stress-summary.json, провалы в audit/post-fix/FAILED_CASES_AFTER.csv.

```
node audit/post-fix/stress.cjs
```

Печатный лист и замер предупреждения профиля. Нужен Google Chrome в PATH. Скрипт поднимает страницу сам, каталог профиля браузера берёт во временной папке системы.

```
node audit/post-fix/print-sheet.cjs
```

PDF появляется в audit/post-fix/print-invalid-grid.pdf.
