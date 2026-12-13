# Cloudflare Workers

Рабочий адрес — https://faenwald-wiki.stepadmitriev18.workers.dev

OpenNext собирает веб-вариант `@libsql/client` для Worker. Локальный Node.js может работать с файловой libSQL. Worker подключается к Turso по HTTPS и открывает поток соединения на время выполнения запроса или транзакции.

## Секреты

- `TURSO_DATABASE_URL` — адрес Turso в формате `libsql://…` или `https://…`.
- `TURSO_AUTH_TOKEN` — токен доступа к этой базе. Приложению нужен доступ на запись.
- `NEXTAUTH_SECRET` — постоянный секрет подписи сессий.

`NEXTAUTH_URL` задан в открытых `vars`. Для отдельного тестового Worker задайте его собственный HTTPS-адрес, имя и `WORKER_SELF_REFERENCE`. Во время рабочего переключения сохраните действующее значение `NEXTAUTH_SECRET`. `NEON_DATABASE_URL` нужен только операторскому импорту.

Секреты устанавливаются через Cloudflare Secrets. Для локального `cloudflare:preview` можно использовать игнорируемый файл `.dev.vars` с реквизитами отдельной Turso. `scripts/cloudflare-env.mjs` удаляет скопированные локальные переменные из артефактов OpenNext, сохраняя только `NEXT_PUBLIC_*`. Исходные файлы окружения остаются на месте.

## Сборка и публикация

```sh
npm ci
npm run typecheck
npm test
npm run cloudflare:build
```

Сборка не требует доступа к рабочим данным. Для Git-интеграции Cloudflare Builds настройте `npm run cloudflare:build` и `npm run cloudflare:deploy`, корень `/` и ветку `main`. Команда `npm run cloudflare:deploy` публикует собранный Worker. Перед рабочей публикацией выполните [порядок переноса и проверки](TURSO.md). Слияние в автоматически публикуемую ветку также запускает публикацию.

## Диагностика

```sh
npx wrangler deployments list --name faenwald-wiki
npx wrangler secret list --name faenwald-wiki
npx wrangler tail faenwald-wiki --format json
```

При HTTP 500 проверьте журнал свежего запроса и активную версию Worker. Для проверки подключения и прав выполните чтение статьи, поиск, вход и запись на выделенном тестовом аккаунте.

## Игровой календарь

Ответ `/states` содержит заголовок `X-Faenwald-Worker-Version` с идентификатором обслуживающей версии Worker.

Wrangler публикует `worker.mjs`, который передаёт HTTP-запросы OpenNext и принимает минутный Cron Trigger. Миграция `007_game_turns.sql` должна быть применена до публикации этой версии. Порядок проверки и семантика календаря описаны в [F‑08](game-turns.md).

Установка npm использует бинарники из lockfile. Загрузка rclone на этапе `postinstall` отключена в `.npmrc`: рабочая конфигурация OpenNext не использует rclone для заполнения кэша.

## BTL-03 · Сетевая тренировка

[Комнаты двух игроков](battle-multiplayer.md) используют NextAuth и SQLite Durable Objects через BATTLES. Сохраняйте общее ядро applyCommand и отдельный локальный режим. Перед выпуском проверяйте оба режима через Playwright. Следующий этап BTL-04 — лобби.
