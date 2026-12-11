# FAENWALD WIKI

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
