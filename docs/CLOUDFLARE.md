# Cloudflare Workers

Рабочий адрес: https://faenwald-wiki.stepadmitriev18.workers.dev

Приложение использует существующий адаптер OpenNext, PostgreSQL и NextAuth.
`wrangler.jsonc` сохраняет имя Worker, дату совместимости и привязки `ASSETS`,
`IMAGES`, `WORKER_SELF_REFERENCE`. `NEXTAUTH_URL` — открытая переменная в `vars`.
`keep_vars` сохраняет дополнительные переменные панели при публикации.

В Workers каждый отдельный SQL-вызов получает собственный пул, который
закрывается в `finally`. Транзакция сохраняет одно соединение на всё время
выполнения. Глобальный пул допустим только в локальном Node.js: сокеты Workers
принадлежат запросу и не должны переиспользоваться следующим запросом.

## Секреты и база

В Cloudflare Secrets должны находиться:

- `NEXTAUTH_SECRET`: случайная постоянная строка для подписи сессий.
- `DATABASE_URL`: URL доступной по сети PostgreSQL-базы, с TLS.

Значения не хранятся в Git. `.env`, `.dev.vars`, файлы авторизации CLI и
сгенерированные каталоги исключены. `scripts/cloudflare-env.mjs` очищает
скопированные OpenNext локальные переменные из артефактов сборки, сохраняя
только `NEXT_PUBLIC_*`. Исходные `.env` на компьютере остаются нетронутыми.
Публиковать через команды ниже, а не напрямую из неочищенного вывода OpenNext.

Cloudflare не может подключиться к PostgreSQL на `localhost` вашего компьютера.
PGlite применяется только в локальной разработке и тестах; включать его в
production нельзя. Для новой базы сначала применяются SQL-миграции через
`npm run db:migrate` с production-подключением. Существующую базу сначала
проверяют и резервируют; seed не запускается поверх пользовательских данных.

Production подключён к Neon: проект `sparkling-dew-05200176`, организация
`org-dark-sky-12290079`, ветка `production`. Строка подключения хранится только
в Cloudflare Secrets и локальном исключённом из Git файле. Локальная `.env`
сохраняет отдельную базу разработки; данные между ней и Neon автоматически
не синхронизируются.

## Сборка и публикация

```sh
npm ci
npm run typecheck
npm test
npm run cloudflare:build
npm run cloudflare:deploy
```

Для Cloudflare Builds: команда сборки `npm run cloudflare:build`, команда
публикации `npm run cloudflare:deploy`, корень проекта `/`, ветка `main`.
Runtime-секреты настраиваются отдельно от переменных сборки. Сборка не требует
доступа к production-данным. Не передавайте секреты через `NEXT_PUBLIC_*`.

## Диагностика

```sh
npx wrangler whoami
npx wrangler deployments list --name faenwald-wiki
npx wrangler secret list --name faenwald-wiki
npx wrangler tail faenwald-wiki --format json
```

При HTTP 500 проверьте журнал именно свежего запроса и активную версию Worker.
Успешный `/api/auth/session` с `{}` означает доступность endpoint, но не
подтверждает подключение БД или вход пользователя. После публикации проверяются
главная, каталог, категория, статья, поиск, экспорт и вход с действующей учётной
записью. Не сохраняйте сырые журналы с пользовательскими данными в репозиторий.
