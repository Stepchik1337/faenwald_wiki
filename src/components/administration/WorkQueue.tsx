import Link from "next/link";
import { officeHref } from "@/domain/administration";
import {
  queueHref,
  queueStatuses,
  queueTypes,
  type QueueItem,
} from "@/domain/office-queue";
import type { readOfficeOverview } from "@/server/administration";

type Queue = NonNullable<
  NonNullable<Awaited<ReturnType<typeof readOfficeOverview>>>["queue"]
>;

function itemPath(item: QueueItem, back: string) {
  const query = { officeFrom: back };
  if (item.kind === "order")
    return officeHref("/manage/orders/" + item.item_id, query);
  if (item.kind === "state")
    return officeHref("/manage/states/" + item.item_id, query);
  return item.status === "overdue"
    ? officeHref("/manage/reports", {
        ...query,
        status: "overdue",
        q: item.state_name,
      })
    : officeHref("/manage/review/" + item.item_id, query);
}

export function WorkQueue({ queue }: { queue: Queue }) {
  const { sections, filters, items, page, total, pageSize, turns } = queue;
  const back = queueHref({ ...filters, queuePage: page });
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const pages = Math.ceil(total / pageSize);
  return (
    <section className="admin-panel admin-queue" aria-labelledby="queue">
      <h2 id="queue">Рабочая очередь</h2>
      {!sections.length ? (
        <p className="admin-empty">
          Для ваших полномочий нет реестров рабочей очереди.
        </p>
      ) : (
        <>
          <nav className="admin-queue-tabs" aria-label="Тип задачи">
            <Link
              aria-current={!filters.queueType ? "page" : undefined}
              href={queueHref({
                ...filters,
                queueType: undefined,
                queueStatus: undefined,
                queuePage: 1,
              })}
            >
              Все задачи
            </Link>
            {sections.map((key) => (
              <Link
                key={key}
                aria-current={filters.queueType === key ? "page" : undefined}
                href={queueHref({
                  ...filters,
                  queueType: key,
                  queueStatus: undefined,
                  queuePage: 1,
                })}
              >
                {queueTypes[key]}
              </Link>
            ))}
          </nav>
          <form
            className="admin-queue-filters"
            action="/manage#queue"
            aria-label="Фильтры рабочей очереди"
          >
            {filters.queueType && (
              <input type="hidden" name="queueType" value={filters.queueType} />
            )}
            <label>
              Государство
              <input
                name="queueState"
                type="search"
                defaultValue={filters.queueState}
                placeholder="Поиск по названию"
                maxLength={120}
              />
            </label>
            <label>
              Статус
              <select
                name="queueStatus"
                defaultValue={filters.queueStatus ?? ""}
              >
                <option value="">Любой статус</option>
                {Object.entries(queueStatuses)
                  .filter(([, status]) =>
                    filters.queueType
                      ? filters.queueType === status.kind
                      : sections.includes(status.kind),
                  )
                  .map(([key, status]) => (
                    <option value={key} key={key}>
                      {status.label}
                    </option>
                  ))}
              </select>
            </label>
            {turns.length > 0 && (
              <label>
                Игровой ход
                <select name="queueTurn" defaultValue={filters.queueTurn ?? ""}>
                  <option value="">Любой ход</option>
                  {turns.map((turn) => (
                    <option value={turn.id} key={turn.id}>
                      Ход {turn.number}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="admin-filter-actions">
              <button type="submit">Найти</button>
              <Link href={queueHref({ queueType: filters.queueType })}>
                Сбросить
              </Link>
            </div>
          </form>
          {items.length ? (
            <div
              className="admin-queue-scroll"
              tabIndex={0}
              role="region"
              aria-label="Таблица рабочей очереди"
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Государство</th>
                    <th scope="col">Задача</th>
                    <th scope="col">Статус</th>
                    <th scope="col">Ход</th>
                    <th scope="col">Ответственный</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr
                      key={item.kind + ":" + item.status + ":" + item.item_id}
                    >
                      <td>{item.state_name}</td>
                      <td>
                        <Link href={itemPath(item, back)}>{item.title}</Link>
                        <small>{queueTypes[item.kind]}</small>
                      </td>
                      <td>
                        <span
                          className="admin-task-status"
                          data-status={item.status}
                        >
                          {queueStatuses[item.status].label}
                        </span>
                      </td>
                      <td>{item.turn ?? "—"}</td>
                      <td>{item.assignee ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="admin-empty">По выбранным условиям задач нет.</p>
          )}
          <div className="admin-queue-foot">
            <span>
              {total
                ? first +
                  "–" +
                  Math.min(total, first + pageSize - 1) +
                  " из " +
                  total
                : "0 задач"}
            </span>
            {pages > 1 && (
              <nav aria-label="Страницы рабочей очереди">
                {page > 1 && (
                  <Link
                    href={queueHref({ ...filters, queuePage: page - 1 })}
                    aria-label="Предыдущая страница"
                  >
                    ←
                  </Link>
                )}
                <span>
                  {page} / {pages}
                </span>
                {page < pages && (
                  <Link
                    href={queueHref({ ...filters, queuePage: page + 1 })}
                    aria-label="Следующая страница"
                  >
                    →
                  </Link>
                )}
              </nav>
            )}
          </div>
        </>
      )}
    </section>
  );
}
