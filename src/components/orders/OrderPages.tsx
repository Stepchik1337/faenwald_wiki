import { OrderRow } from "./OrderRow";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import {
  DataTable,
  FilterBar,
  SearchField,
  Tabs,
  StatusBadge,
  EmptyState,
  Pagination,
} from "@/components/ui/Workspace";
import "@/components/effects/effects.css";
import { PublishedReform } from "@/components/reforms/Evaluation";
import "@/components/reforms/reforms.css";
import Link from "next/link";
import { Markdown } from "@/components/Markdown";
import { orderStatuses } from "@/domain/game-orders";
import type { listOrders, readOrder } from "@/server/game-orders";
import { LocalDrafts, PlayerDraft } from "./PlayerDraft";
import { CopyDocument } from "./DocumentEditor";
import { OfficeActions } from "./OfficeActions";
import "./orders.css";

export function OrderRegister({
  data,
  draftsOnly = false,
  account,
}: {
  data: NonNullable<Awaited<ReturnType<typeof listOrders>>>;
  account?: string;
  draftsOnly?: boolean;
}) {
  const { state, items, counts, filter, turns } = data;
  const path = state ? `/states/${state.id}/orders` : "/manage/orders";
  const active = turns.find((t) => t.status === "ACTIVE");
  const values = Object.entries(filter).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === "string" && entry[1] !== "",
  );
  const page = (number: number) =>
    path + "?" + new URLSearchParams([...values, ["page", String(number)]]);
  const lane = (status: string, mine?: string) => {
    const params = new URLSearchParams(values);
    params.delete("status");
    params.delete("mine");
    if (status) params.set("status", status);
    if (mine) params.set("mine", mine);
    return path + "?" + params;
  };
  return (
    <section className="game-office order-office">
      <header className="order-title">
        <h1>{state ? "Канцелярия" : "Игровые приказы"}</h1>
        {active && <small>Ход {active.number}</small>}
        {draftsOnly && <Link href={path}>Все приказы</Link>}
        {data.canCreate && (
          <Link
            className="button"
            href={
              path +
              "/new?" +
              new URLSearchParams({ registryFrom: page(filter.page) })
            }
          >
            Составить приказ
          </Link>
        )}
      </header>
      {!state && (
        <Tabs className="order-counts" label="Очереди приказов">
          <Link
            href={lane("")}
            aria-current={
              !draftsOnly && !filter.status && !filter.mine ? "page" : undefined
            }
          >
            Все{" "}
            <strong>{counts.reduce((sum, item) => sum + item.count, 0)}</strong>
          </Link>
          {Object.entries(orderStatuses).map(([key, title]) => (
            <Link
              key={key}
              href={lane(key)}
              aria-current={
                filter.status === key && !filter.mine ? "page" : undefined
              }
            >
              {title}{" "}
              <strong>
                {counts.find((item) => item.status === key)?.count ?? 0}
              </strong>
            </Link>
          ))}
          <Link
            href={lane("", "1")}
            aria-current={filter.mine ? "page" : undefined}
          >
            Назначены мне
          </Link>
        </Tabs>
      )}
      {!draftsOnly && (
        <FilterBar
          action={path}
          reset={path}
          key={page(filter.page)}
          filters={filter}
          account={account ?? data.actorId}
          presets={
            !state
              ? [
                  { label: "На рассмотрении", href: path + "?status=REVIEW" },
                  { label: "Назначены мне", href: path + "?mine=1" },
                ]
              : []
          }
          count={{ shown: Math.min(30, items.length), more: items.length > 30 }}
          extra={
            <>
              {!state && (
                <>
                  <label>
                    Государство
                    <select name="state" defaultValue={filter.state ?? ""}>
                      <option value="">Все государства</option>
                      {data.states.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Автор
                    <input
                      name="author"
                      maxLength={80}
                      defaultValue={filter.author}
                    />
                  </label>
                  <label>
                    Ответственный
                    <input
                      name="assignee"
                      maxLength={80}
                      defaultValue={filter.assignee}
                    />
                  </label>
                  {filter.mine && <input type="hidden" name="mine" value="1" />}
                </>
              )}
              <label>
                Подан с
                <input type="date" name="since" defaultValue={filter.since} />
              </label>
              <label>
                Подан по
                <input type="date" name="until" defaultValue={filter.until} />
              </label>
              <label>
                Порядок
                <select name="sort" defaultValue={filter.sort ?? ""}>
                  <option value="">Сначала новые</option>
                  <option value="oldest">Сначала старые</option>
                </select>
              </label>
            </>
          }
        >
          <SearchField
            label="Поиск по названию"
            name="q"
            maxLength={120}
            defaultValue={filter.q}
          />
          <label>
            Игровой ход
            <select name="turn" defaultValue={filter.turn ?? ""}>
              <option value="">Все ходы</option>
              {turns.map((t) => (
                <option key={t.id} value={t.id}>
                  Ход {t.number}
                </option>
              ))}
            </select>
          </label>
          <label>
            Статус
            <select name="status" defaultValue={filter.status ?? ""}>
              <option value="">Все статусы</option>
              {Object.entries(orderStatuses).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <div className="game-actions">
            <button>
              <ActionIcon name="check" />
              Применить
            </button>
          </div>
        </FilterBar>
      )}
      {state && data.actorId && (
        <LocalDrafts actor={data.actorId} state={state.id} />
      )}
      {!draftsOnly && (
        <section>
          {!state && <h2>Очередь рассмотрения</h2>}
          {!items.length ? (
            <EmptyState>
              {Object.keys(filter).some(
                (key) => key !== "page" && filter[key as keyof typeof filter],
              )
                ? "Приказы по этим фильтрам не найдены."
                : state && data.canCreate
                  ? "В реестре ещё нет приказов. Составьте первое распоряжение."
                  : "В реестре пока нет приказов."}
            </EmptyState>
          ) : state ? (
            <div className="chancery-list">
              {items.slice(0, 30).map((item) => (
                <OrderRow
                  key={item.id}
                  title={item.title}
                  date={item.submitted_at}
                  turn={item.turn}
                  status={item.status}
                  href={
                    path +
                    "/" +
                    item.id +
                    "?" +
                    new URLSearchParams({ registryFrom: page(filter.page) })
                  }
                />
              ))}
            </div>
          ) : (
            <DataTable label="Таблица приказов">
              <thead>
                <tr>
                  <th>Приказ</th>
                  {!state && <th>Государство</th>}
                  <th className="fw-number">Ход</th>
                  <th>Статус</th>
                  <th>Подан, UTC</th>
                  {!state && <th>Ответственный</th>}
                </tr>
              </thead>
              <tbody>
                {items.slice(0, 30).map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link
                        href={
                          path +
                          "/" +
                          item.id +
                          "?" +
                          new URLSearchParams({
                            registryFrom: page(filter.page),
                          })
                        }
                      >
                        {item.title}
                      </Link>
                      <small>{item.author}</small>
                    </td>
                    {!state && (
                      <td>
                        <Link href={`/states/${item.state_id}`}>
                          {item.state}
                        </Link>
                      </td>
                    )}
                    <td className="fw-number">{item.turn}</td>
                    <td>
                      <StatusBadge
                        tone={
                          item.status === "RESOLVED"
                            ? "positive"
                            : item.status === "WITHDRAWN"
                              ? "neutral"
                              : "warning"
                        }
                      >
                        {orderStatuses[item.status]}
                      </StatusBadge>
                    </td>
                    <td>
                      <time dateTime={item.submitted_at}>
                        {item.submitted_at.slice(0, 10)}
                      </time>
                    </td>
                    {!state && <td>{item.assignee ?? "Не назначен"}</td>}
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
          <Pagination
            label="Страницы приказов"
            page={filter.page}
            hasNext={items.length > 30}
            href={page}
          />
        </section>
      )}
    </section>
  );
}

export function OrderDocument({
  data,
  admin = false,
  officeBack,
  registryBack,
  editing,
  turns = [],
}: {
  data: NonNullable<Awaited<ReturnType<typeof readOrder>>>;
  admin?: boolean;
  officeBack?: string | null;
  registryBack?: string | null;
  editing?: boolean;
  turns?: { id: string; number: number; status: string }[];
}) {
  const { order, revisions, history, verdicts } = data;
  const path = `/states/${order.state_id}/orders`;
  const editable = !admin && order.status === "RETURNED" && data.canRevise;
  if (editing && editable && data.actorId)
    return (
      <div className="order-office">
        <PlayerDraft
          back={registryBack}
          key={order.version}
          actor={data.actorId}
          state={order.state_id}
          id={order.id}
          turns={turns}
          initial={{
            turn: order.turn_id,
            version: order.version,
            title: order.title,
            body: order.body,
          }}
        />
      </div>
    );
  return (
    <section
      className={
        "game-office order-office" + (admin ? "" : " chancery-reading")
      }
    >
      <div className="game-actions">
        <Link
          href={officeBack ?? registryBack ?? (admin ? "/manage/orders" : path)}
        >
          ←{" "}
          {officeBack
            ? "К рабочей очереди"
            : admin
              ? "Очередь приказов"
              : "Канцелярия"}
        </Link>
        {editable && (
          <Link
            id="revision"
            href={
              "?" +
              new URLSearchParams({
                edit: "1",
                registryFrom: registryBack ?? path,
              })
            }
          >
            Редактировать
          </Link>
        )}
        {admin && data.next && (
          <Link
            href={
              `/manage/orders/${data.next}` +
              (officeBack || registryBack
                ? "?" +
                  new URLSearchParams(
                    officeBack
                      ? { officeFrom: officeBack }
                      : { registryFrom: registryBack! },
                  )
                : "")
            }
          >
            Следующий в очереди →
          </Link>
        )}
        {admin && (
          <Link href={path + "/" + order.id}>Ссылка для государства</Link>
        )}
      </div>
      <header className="order-title">
        <div>
          <h1>{order.title}</h1>
          <p>
            <Link href={`/states/${order.state_id}`}>{order.state}</Link> · Ход{" "}
            {order.turn} · {(admin || data.actorId) && order.author + " · "}
            {!admin &&
              data.actorId &&
              order.assignee &&
              "Вердер " + order.assignee + " · "}{" "}
            <time dateTime={order.submitted_at}>
              {order.submitted_at.slice(0, 10)} UTC
            </time>
          </p>
          <p>
            <span className="order-chip" data-state={order.status}>
              {orderStatuses[order.status]}
            </span>
            {admin &&
              ` · ${order.assignee ?? "Ответственный не назначен"} · ${order.visibility === "PUBLIC" ? "Публичный" : "Закрытый"}`}
          </p>
        </div>
      </header>
      <div className={admin ? "order-review-grid" : undefined}>
        <div className="order-document">
          <section>
            {admin && <h2>Приказ</h2>}
            <Markdown contents source={order.body} />
            <CopyDocument text={order.body} label="Копировать приказ" />
          </section>
          {!admin &&
            order.status === "RETURNED" &&
            history.find(
              (item) => item.status === "RETURNED" && item.reason,
            ) && (
              <p>
                Причина возврата ·{" "}
                {
                  history.find(
                    (item) => item.status === "RETURNED" && item.reason,
                  )?.reason
                }
              </p>
            )}
          {(revisions.length > 0 || history.length > 0) && (
            <details id="history">
              <summary>История и редакции</summary>
              {revisions.length > 0 && (
                <section>
                  <h2>Редакции приказа</h2>
                  {revisions.map((revision) => (
                    <details key={revision.revision}>
                      <summary>
                        Редакция {revision.revision} · {revision.author} ·{" "}
                        {revision.created_at.slice(0, 10)}
                      </summary>
                      <h3>{revision.title}</h3>
                      {revision.revision === order.revision ? (
                        <p>Текущая редакция</p>
                      ) : (
                        <Markdown contents source={revision.body} />
                      )}
                    </details>
                  ))}
                </section>
              )}
              {history.length > 0 && (
                <section>
                  <h2>История статусов</h2>
                  <ol>
                    {history.map((event) => (
                      <li key={event.version}>
                        {orderStatuses[event.status]} ·{" "}
                        <time dateTime={event.created_at}>
                          {event.created_at.slice(0, 16).replace("T", " ")} UTC
                        </time>
                        {event.reason && <p>{event.reason}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </details>
          )}
        </div>
        <div className="order-document">
          {verdicts.length > 0 && (
            <section className="order-verdict" id="verdict">
              <h2>Вердикт администрации</h2>
              <p>
                К редакции приказа {verdicts[0].order_revision} ·{" "}
                {verdicts[0].author} · {verdicts[0].published_at.slice(0, 10)}
              </p>
              <Markdown contents source={verdicts[0].body} />
              {data.linkedEffect && (
                <Link href={"/effects/" + data.linkedEffect}>
                  Полученный модификатор
                </Link>
              )}
              {verdicts[0].reform && (
                <PublishedReform result={verdicts[0].reform} />
              )}
              <CopyDocument
                text={verdicts[0].body}
                label="Копировать вердикт"
              />
              {verdicts.slice(1).map((item) => (
                <details key={item.revision}>
                  <summary>
                    Вердикт · редакция {item.revision} ·{" "}
                    {item.published_at.slice(0, 10)}
                  </summary>
                  <Markdown contents source={item.body} />
                  {item.reform && <PublishedReform result={item.reform} />}
                </details>
              ))}
            </section>
          )}
          {admin && (
            <OfficeActions
              key={order.id}
              state={order.state_id}
              id={order.id}
              version={order.version}
              status={order.status}
              visibility={order.visibility}
              draft={data.draft}
              reformSetup={data.reformSetup}
              canConfigureModifier={data.canConfigureModifier}
              canCorrectModifier={data.canCorrectModifier}
              latest={verdicts[0]?.body}
              assignee={order.assignee_id}
              candidates={data.candidates}
              review={data.canReview}
              assign={data.canAssign}
              save={data.canDraft}
              publish={data.canPublish}
              correct={data.canCorrect}
              changeVisibility={data.canVisibility}
            />
          )}
          {!admin && data.canWithdraw && (
            <OfficeActions
              state={order.state_id}
              id={order.id}
              version={order.version}
              status={order.status}
              visibility={order.visibility}
              withdraw
            />
          )}
        </div>
      </div>
    </section>
  );
}
