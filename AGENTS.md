# FAENWALD WPG

Для изменений каталога проверяйте docs/battle-catalog.md, тесты battle-catalog и миграцию 017. CATALOG_LOCAL=1 использовать только с отдельной локальной БД. Для сетевой части см. docs/battle-lobby.md.

## [BTL-RELEASE-01 · ход работ](docs/BTL-RELEASE-01-progress.md)

Перед изменениями Battle проверьте актуальные origin/main, открытые PR, PROJECT_STATUS.md, docs/PROJECT_CONTEXT.md, docs/ROADMAP.md и журнал релиза. Сохраняйте закреплённые редакции, приватность расстановки и отдельную тестовую БД.


- Общую панель FAENWALD WPG подключает только корневой layout. Вложенные оболочки отвечают за контекст. Регистрируйте переходы через commandsFor в src/server/platform-search.ts и проверяйте права до выдачи. Порядок расширения описан в docs/INTERFACE.md.

Русскоязычная энциклопедия авторского мира и игровых правил. Не выдумывать канон: все seed-материалы — демонстрационные.

- Рабочая вики — Next.js в src/, вход http://localhost:3000. Главная использует визуальный ориентир Juice, но категории и статьи берёт из БД. Не заменять маршруты приложения статичными макетами.
- design/juice-qQPPBLFb3hrKnRl/design.original.html — архив исходного референса. design.html — локальный переход в работающую вики. Интерфейс на русском, без переключателя English и ссылок-заглушек. Монограмма — FW.

- Next App Router, строгий TypeScript, Turso/libSQL, Drizzle SQL. Единственный источник истины — БД.
- Бизнес-логика в src/server; UI не определяет права. Публичная выдача только Published + Public.
- Рабочая редакция хранится отдельно от опубликованного снимка. Публикация, ссылки и история меняются транзакционно. Использовать optimistic locking.
- Все mutations требуют серверной сессии, роли и same-origin проверки. Никакого HTML/JS из Markdown, никаких секретов в git.
- Публичные сервисы не должны выдавать закрытые названия, связи, метаданные или черновики.
- Изменения модели сопровождать нумерованной SQL-миграцией. SQL-параметры передавать через Drizzle sql.
- Проверки: npm run typecheck; npm test; npm run build; npm run test:e2e. Интеграционные тесты используют изолированную локальную libSQL.
- Обновлять docs и README при существенных изменениях; не объявлять непроверенные сценарии готовыми.
- Только тёмная тема. Форматирование выделения и вставка изображений общие для основного и полного редактора: FormattingToolbar/useMarkdownEditor. Размер, обтекание и подпись картинок хранятся в Markdown через валидируемый fw-image title; не вводить произвольный HTML/CSS. Инструкции — docs/IMAGES.md и глава images встроенного руководства.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Игровой контур и выпуск

- `src/domain` содержит контракты, схемы и чистые расчёты. `src/server` выполняет проверки RBAC, запросы и транзакции. `src/app` связывает сервер и интерфейс, а `src/components` содержит переиспользуемое представление.
- Не менять утверждённые игровые формулы и правила без согласования. Сохранять снимки завершённых отчётов. Экономика, снимок, прогресс и событие финализации записываются атомарно. Cron меняет глобальный ход независимо от сдачи отчёта.
- Проверять принадлежность сущности и полномочия пользователя в транзакции изменения. До ранжирования и агрегации отфильтровывать закрытые записи и поля. Для ожидаемых отказов API использовать `RequestError`, технические ошибки обрабатывать через `apiError`.
- Сохранять существующие идентификаторы и историю. Не редактировать применённые миграции. Новые миграции делать добавочными и проверять повторное применение, внешние ключи и восстановление из резервной копии на отдельной базе.
- Для интерфейса использовать общие классы и компоненты форм. Проверять клавиатурное управление и ширины 360–1920 px. Использовать горизонтальную прокрутку внутри таблицы, когда столбцы нельзя читаемо сжать.
- Для локальной проверки использовать `npm run db:migrate` и `npm run db:seed` только на отдельной базе. Выполнять `npm test`, `npm run typecheck`, `npm run test:e2e` и `npm run cloudflare:build`. Публикация идёт через существующий Workers Builds после проверок GitHub Actions. Порядок резервного копирования и восстановления описан в [документации Turso](docs/TURSO.md).

## Интерфейс реестров и форм

- Переиспользовать общие компоненты из `src/components/ui` в административной части и кабинетах игроков. Доменные подписи и статусы брать из `src/domain`. Оболочки определяют навигацию, а сервер проверяет видимость данных и доступ к операциям.
- Сохранять параметры серверных реестров в URL. Плотность и сохранённые представления можно хранить локально в браузере. В таблицах на мобильном экране прокручивать область данных и сохранять семантику заголовков.

## BTL-03 · Сетевая тренировка

[Комнаты двух игроков](docs/battle-multiplayer.md) используют NextAuth и SQLite Durable Objects через BATTLES. Сохраняйте общее ядро applyCommand и отдельный локальный режим. Перед выпуском проверяйте оба режима через Playwright. В BTL-04 доступны лобби и дополнительные гексы.

## BTL-RULES · Экспериментальная редакция

[Боевая конституция](docs/battle-rules.md) доступна Ординарию в /manage/battle-rules. До первой публикации остаётся прототип. Миграция 016 добавляет историю редакций. Сохраняйте совместимость v1/v2, общий resolve и закрепление снимка v3. Активация до согласования открытых правил запрещена.

## BTL-RULES-07.1 · Правила [CF]

[Первоисточник «[CF] Боевая система», части I и II](docs/FAENWALD_CF_Боевая_система_первоисточник.txt) имеет приоритет над производным ТЗ. [Сверка и ограничения](docs/battle-cf-audit.md) · [Решения автора](docs/battle-rule-decisions.md). Сохранения и комнаты используют закреплённый алгоритм. Не пересчитывать версию 2 по алгоритму 3. Для новых боёв реализован возврат к прототипу с записью в истории. Следующий шаг — согласовать спорные случаи, завершить совместный прорыв и снабжение, повторить обе серии испытаний. Игровая редакция не опубликована.
