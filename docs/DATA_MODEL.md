# Модель данных

## Сущности и ограничения

- **articles**: UUID, неизменяемый public_id из транзакционного счётчика article_public_sequence, автор, даты, версия оптимистической блокировки, номер публикации. draft и published — отдельные типизированные JSON-снимки в TEXT. Опубликованные status/access вынесены в индексируемые столбцы и не меняются при сохранении черновика. Отдельные внешние ключи draft_category_id / published_category_id защищают категории от удаления. Непрерывность нумерации ID не гарантируется и не требуется.
- **categories**: пространство, имя, родитель с FK RESTRICT, уникальность включая корневые NULL, запрет самоссылки. Сервис в транзакции записи проверяет весь путь родителей и единое пространство. Смена пространства занятой категории запрещена.
- **tags**, **article_tags**: контролируемые названия и M:N связи; **tag_redirects** сохраняет соответствия после объединения для восстановления старых редакций.
- **aliases**: альтернативные названия опубликованной статьи. Совпадения между статьями допустимы, но публикация неоднозначной wikilink запрещена; редактор выбирает постоянный ID.
- **redirects**: старый путь → статья. Основной маршрутизатор определяет статью по ID и перенаправляет любой устаревший slug на текущий.
- **article_links**: исходная статья, целевая статья (nullable для отсутствующих), исходная подпись, подраздел, фрагмент. Индекс входящих связей, уникальность source/label/section.
- **entity_relations**: FK источника и цели, контролируемый тип, JSON-метаданные, необязательные внутриигровые даты; уникальная тройка source/target/type.
- **article_revisions**: предыдущий опубликованный снимок, номер, редактор, дата и комментарий действия, заменившего снимок. Восстановление — новая публикация, последующие снимки сохраняются. Удалённые категории снимаются при восстановлении, объединённые теги разрешаются по tag_redirects.
- **users**: закрытые роли Administrator/Editor; bcrypt hash. JWT содержит ID, текущая роль проверяется в БД. Public reader — отсутствие сессии.
- **media_assets**: метаданные URL, alt, MIME и размера до 5 МБ; загрузчик бинарных файлов пока не реализован.
- **login_attempts**: лимит неудачных попыток на email, окно 15 минут.

## Содержимое снимка

title, slug, description, markdown, space, categoryId, type, canonicity, access, knowledge, source, aliases, tagIds, metadata, cover, demo, relations. Пять независимых аспектов статуса не смешиваются. Максимальный текст Markdown — 200 000 символов. Схема Zod в src/domain/content.ts — исполняемый контракт.

## Метаданные типов

Необязательные поля; неизвестные ключи запрещены. Ссылочные значения — постоянные публичные ID, массивы ссылок — массивы ID. Валидация проверяет существование целей.

| Тип              | Поля                                                              |
| ---------------- | ----------------------------------------------------------------- |
| General article  | notes                                                             |
| State            | capital*, ruler*, government, religion*, dynasty*, territories[]* |
| Region           | parent*, territories[]*                                           |
| Province         | owner*, region*, settlements[]*                                   |
| Settlement       | province*, organization[]*                                        |
| Character        | birth, death, dynasty*, titles[]_, relatives[]_, origin*          |
| Dynasty          | founder*, members[]*                                              |
| Historical event | start, end, location*, participants[]*, causes, consequences      |
| War              | start, end, participants[]*, causes, consequences                 |
| Religion         | beliefs, organizations[]*                                         |
| Organization     | location*, leader*, members[]*                                    |
| Culture          | regions[]*, traditions                                            |
| Item             | owner*, origin*, description                                      |
| Game mechanic    | conditions, cost, limitations, formulas, examples                 |
| Document         | date, issuer*, participants[]*                                    |

Звёздочкой помечены ссылки. Даты — текст авторского календаря; приложение не предполагает григорианскую систему. Формулы хранятся текстом и не исполняют код.

Пример отношений: `[{"target":"FW-ART-000001","type":"related_to","metadata":{}}]`. Типы: rules, belongs_to, owns, practices, located_in, participated_in, dependent_on, parent_of, related_to.

## Поиск и публичная проекция

Нормализованный search_text включает заголовки, псевдонимы, категории, теги и содержание. FTS5 индексирует слова и русские основы Snowball. Поиск поддерживает префиксы, подстроки и одну опечатку в слове от четырёх символов. Триггеры синхронизируют индекс с публикацией и архивацией. Изменения доступа обновляют текст в той же транзакции, чтобы подписи закрытых ссылок не раскрывались.

Публичный DTO не содержит исходные JSON-поля draft/published. Ссылки и метаданные фильтруются по публично доступным ID. Ручной обычный текст остаётся ответственностью редактора: редактору нельзя писать секреты в публичной статье.
