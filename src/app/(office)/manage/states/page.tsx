import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import {
  DataTable,
  FilterBar,
  PageHeading,
  SearchField,
  StatusBadge,
  EmptyState,
} from "@/components/ui/Workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { allows } from "@/domain/accounts";
import {
  officeHref,
  registrySorts,
  reportLabels,
  value,
  type OfficeQuery,
} from "@/domain/administration";
import { stateStatusNames } from "@/domain/game-states";
import { number } from "@/domain/economy/format";
import { SOCIAL_ORDERS } from "@/domain/economy/constants";
import type { Strategy } from "@/domain/economy/types";
import { requirePageAccount } from "@/server/auth";
import { readOfficeRegistry } from "@/server/administration";
import { ListPages, pageNumber } from "@/components/GameStateList";

const extraColumns = [
  "population",
  "treasury",
  "taxes",
  "productivity",
  "exploitation",
  "technology",
  "order",
] as const;
function columnName(col: (typeof extraColumns)[number]) {
  return col === "order" ? "Уклад домена" : registrySorts[col];
}
export default async function StatesRegistry({
  searchParams,
}: {
  searchParams: Promise<OfficeQuery>;
}) {
  const actor = await requirePageAccount();
  const query = await searchParams;
  const page = pageNumber(value(query.page));
  const offset = (page - 1) * 40;
  const data = await readOfficeRegistry(actor.id, query, offset);
  if (!data) notFound();
  const { list, reports, economy, sort, direction } = data;
  const selected =
    typeof query.col === "string" ? [query.col] : (query.col ?? []);
  const columns = economy
    ? extraColumns.filter((col) => selected.includes(col))
    : [];
  const link = (changes: Record<string, string | number | undefined> = {}) =>
    officeHref("/manage/states", query, changes);
  function sortable(key: keyof typeof registrySorts, title: string) {
    return (
      <Link
        href={link({
          sort: key,
          dir: sort === key && direction === "ASC" ? "desc" : "asc",
          page: undefined,
        })}
      >
        {title}
        {sort === key && (direction === "ASC" ? " ↑" : " ↓")}
      </Link>
    );
  }
  return (
    <section className="game-office office-page">
      <PageHeading title="Реестр государств" />
      <FilterBar
        action="/manage/states"
        key={link()}
        reset="/manage/states"
        account={actor.id}
        filters={{
          q: value(query.q),
          owner: value(query.owner),
          status: value(query.status),
          report: value(query.report),
          debt: value(query.debt),
          sort: value(query.sort),
          dir: value(query.dir),
          col: query.col,
        }}
        count={{ shown: Math.min(40, list.length), more: list.length > 40 }}
        presets={[
          ...(reports
            ? [{ label: "С задолженностью", href: "/manage/states?debt=yes" }]
            : []),
          ...(allows(actor, "state.read.all")
            ? [
                {
                  label: "Ожидают активации",
                  href: "/manage/states?status=DRAFT",
                },
              ]
            : []),
        ]}
        extra={
          <>
            <label>
              Владелец
              <input
                name="owner"
                defaultValue={value(query.owner)}
                placeholder="Никнейм игрока"
                maxLength={120}
              />
            </label>
            {reports && (
              <>
                <label>
                  Отчётность
                  <select name="report" defaultValue={value(query.report)}>
                    <option value="">Все состояния</option>
                    {Object.entries(reportLabels)
                      .filter(([id]) => id !== "overdue")
                      .map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Задолженность
                  <select name="debt" defaultValue={value(query.debt)}>
                    <option value="">Любая</option>
                    <option value="yes">Есть</option>
                    <option value="no">Нет</option>
                  </select>
                </label>
              </>
            )}
            <label>
              Сортировка
              <select name="sort" defaultValue={sort}>
                {Object.entries(registrySorts)
                  .filter(
                    ([id]) => economy || id === "name" || id === "activity",
                  )
                  .map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Порядок
              <select name="dir" defaultValue={direction.toLowerCase()}>
                <option value="asc">По возрастанию</option>
                <option value="desc">По убыванию</option>
              </select>
            </label>
            {economy && (
              <details className="office-columns">
                <summary>Колонки экономики</summary>
                {extraColumns.map((col) => (
                  <label key={col}>
                    <input
                      name="col"
                      type="checkbox"
                      value={col}
                      defaultChecked={columns.includes(col)}
                    />
                    {columnName(col)}
                  </label>
                ))}
              </details>
            )}
          </>
        }
      >
        <SearchField
          label="Государство"
          name="q"
          defaultValue={value(query.q)}
          placeholder="Название государства"
          maxLength={120}
        />
        <label>
          Игровой статус
          <select name="status" defaultValue={value(query.status)}>
            <option value="">Все статусы</option>
            {Object.entries(stateStatusNames)
              .filter(
                ([id]) => id === "ACTIVE" || allows(actor, "state.read.all"),
              )
              .map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        <div className="game-actions">
          <button>
            <ActionIcon name="filter" />
            Применить фильтры
          </button>
        </div>
      </FilterBar>
      {!list.length ? (
        <EmptyState>По выбранным условиям государств нет.</EmptyState>
      ) : (
        <DataTable label="Реестр государств">
          <thead>
            <tr>
              <th
                scope="col"
                aria-sort={
                  sort === "name"
                    ? direction === "ASC"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
              >
                {sortable("name", "Государство")}
              </th>
              <th scope="col">Статус</th>
              <th scope="col">Владелец</th>
              {reports && (
                <>
                  <th className="fw-number" scope="col">
                    Последний ход
                  </th>
                  <th scope="col">Отчётность</th>
                  <th className="fw-number" scope="col">
                    Долг
                  </th>
                </>
              )}
              {columns.map((col) => (
                <th
                  scope="col"
                  key={col}
                  className={col === "order" ? undefined : "fw-number"}
                >
                  {col === "order"
                    ? columnName(col)
                    : sortable(col, columnName(col))}
                </th>
              ))}
              <th
                scope="col"
                aria-sort={
                  sort === "activity"
                    ? direction === "ASC"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
              >
                {sortable("activity", "Изменено")}
              </th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 40).map((state, index) => (
              <tr key={state.id}>
                <th scope="row">
                  <Link
                    href={officeHref(`/manage/states/${state.id}`, query, {
                      pos: offset + index,
                    })}
                  >
                    {state.name}
                  </Link>
                </th>
                <td data-label="Статус">
                  <StatusBadge
                    tone={
                      state.status === "ACTIVE"
                        ? "positive"
                        : state.status === "DRAFT"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {stateStatusNames[state.status]}
                  </StatusBadge>
                </td>
                <td data-label="Владелец">{state.owner ?? "—"}</td>
                {reports && (
                  <>
                    <td className="fw-number">{state.latest_number ?? "—"}</td>
                    <td data-label="Отчётность">
                      {
                        reportLabels[
                          state.report_status as keyof typeof reportLabels
                        ]
                      }
                    </td>
                    <td className="fw-number">
                      <span
                        className={state.overdue ? "office-debt" : undefined}
                      >
                        {state.overdue}
                      </span>
                    </td>
                  </>
                )}
                {columns.map((col) => (
                  <td
                    key={col}
                    className={col === "order" ? undefined : "fw-number"}
                  >
                    {col === "order"
                      ? (SOCIAL_ORDERS[state.order_strategy as Strategy]?.[
                          (state.order_tier ?? 0) - 1
                        ]?.title ?? "—")
                      : col === "productivity" || col === "exploitation"
                        ? state[col] === null
                          ? "—"
                          : number(state[col] * 100) + "%"
                        : number(state[col])}
                  </td>
                ))}
                <td data-label="Изменено">
                  {new Date(state.updated_at).toLocaleDateString("ru-RU", {
                    timeZone: "UTC",
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      <ListPages
        page={page}
        hasNext={list.length > 40}
        href={(n) => link({ page: n })}
      />
    </section>
  );
}
