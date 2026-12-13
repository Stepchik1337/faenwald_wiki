import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import {
  ActionMenu,
  DataTable,
  FilterBar,
  PageHeading,
  SearchField,
  StatusBadge,
  EmptyState,
} from "@/components/ui/Workspace";
import { queueReturn } from "@/domain/office-queue";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  officeHref,
  canUseRegistry,
  reportLabels,
  reviewLabels,
  value,
  type OfficeQuery,
} from "@/domain/administration";
import { requirePageAccount } from "@/server/auth";
import { readOfficeRegistry } from "@/server/administration";
import { ListPages, pageNumber } from "@/components/GameStateList";
import { EnrollmentForm } from "@/components/reports/EnrollmentForm";

export default async function ReportingOffice({
  searchParams,
}: {
  searchParams: Promise<OfficeQuery>;
}) {
  const actor = await requirePageAccount();
  const query = await searchParams;
  const back = queueReturn(query.officeFrom);
  const page = pageNumber(value(query.page));
  const data = await readOfficeRegistry(actor.id, query, (page - 1) * 40, true);
  if (!data) notFound();
  const { list, available, selected, reviewQueue, canEnroll } = data;
  const filter =
    reviewQueue && value(query.status) !== "draft"
      ? "unreviewed"
      : value(query.status);
  return (
    <section className="game-office office-page">
      {back && <Link href={back}>← К рабочей очереди</Link>}
      <PageHeading title="Государственная отчётность">
        {selected && (
          <p>
            Ход {selected.number} ·{" "}
            {selected.status === "ACTIVE" ? "Текущий" : "Завершённый"}
          </p>
        )}
        {reviewQueue && (
          <p>
            {filter === "draft"
              ? "Открытые черновики всех ходов"
              : "Не просмотренные отчёты всех ходов"}
          </p>
        )}
      </PageHeading>
      <FilterBar
        action="/manage/reports"
        reset="/manage/reports"
        key={officeHref("/manage/reports", query)}
        account={actor.id}
        filters={{
          q: value(query.q),
          status: value(query.status),
          turn: value(query.turn),
          debt: value(query.debt),
        }}
        presets={[
          {
            label: "Ожидают ознакомления",
            href: "/manage/reports?status=unreviewed&turn=all",
          },
        ]}
        count={{ shown: Math.min(40, list.length), more: list.length > 40 }}
      >
        {back && <input type="hidden" name="officeFrom" value={back} />}
        <SearchField
          label="Государство"
          name="q"
          maxLength={120}
          defaultValue={value(query.q)}
        />
        <label>
          Игровой ход
          <select
            name="turn"
            defaultValue={reviewQueue ? "all" : (selected?.id ?? "")}
          >
            <option value="">Текущий ход</option>
            <option value="all">Все ходы для черновиков и ознакомления</option>
            {selected && !available.some((turn) => turn.id === selected.id) && (
              <option value={selected.id}>Ход {selected.number}</option>
            )}
            {available.map((turn) => (
              <option key={turn.id} value={turn.id}>
                Ход {turn.number}
              </option>
            ))}
          </select>
        </label>
        <label>
          Состояние
          <select name="status" defaultValue={filter}>
            <option value="">Все государства</option>
            {Object.entries(reportLabels).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {!reviewQueue && (
          <label>
            Задолженность
            <select name="debt" defaultValue={value(query.debt)}>
              <option value="">Любая</option>
              <option value="yes">Есть</option>
              <option value="no">Нет</option>
            </select>
          </label>
        )}
        <div className="game-actions">
          <button>
            <ActionIcon name="search" />
            Показать
          </button>
        </div>
      </FilterBar>
      {!list.length ? (
        <EmptyState>Записей по выбранным условиям нет.</EmptyState>
      ) : (
        <DataTable label="Реестр отчётности">
          <thead>
            <tr>
              <th>Государство</th>
              <th>Отчётность</th>
              <th>Ознакомление</th>
              <th className="fw-number">Ходы в долгу</th>
              <th>Переходы</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 40).map((item) => (
              <tr key={reviewQueue ? item.report_id : item.id}>
                <th scope="row">
                  {canUseRegistry(actor) &&
                  (item.status === "ACTIVE" ||
                    actor.permissions.includes("state.read.all")) ? (
                    <Link href={`/manage/states/${item.id}`}>{item.name}</Link>
                  ) : (
                    item.name
                  )}
                </th>
                <td data-label="Отчётность">
                  {reviewQueue
                    ? `Ход ${item.next_number}`
                    : reportLabels[
                        item.report_status as keyof typeof reportLabels
                      ]}
                </td>
                <td data-label="Ознакомление">
                  {item.report_status === "complete"
                    ? item.review_status
                      ? reviewLabels[item.review_status]
                      : "Не просмотрен"
                    : "—"}
                </td>
                <td className="fw-number">
                  <span className={item.overdue ? "office-debt" : undefined}>
                    {reviewQueue ? "—" : item.overdue}
                  </span>
                </td>
                <td data-label="Переходы">
                  <ActionMenu label="Переходы">
                    {item.report_id && (
                      <Link
                        href={officeHref(`/manage/review/${item.report_id}`, {
                          registryFrom: officeHref("/manage/reports", query),
                        })}
                      >
                        Отчёт
                      </Link>
                    )}
                    {item.previous_report && (
                      <Link
                        href={officeHref(
                          `/manage/review/${item.previous_report}`,
                          {
                            registryFrom: officeHref("/manage/reports", query),
                          },
                        )}
                      >
                        Предыдущий
                      </Link>
                    )}
                    <Link href={`/states/${item.id}/reports`}>История</Link>
                  </ActionMenu>
                  {canEnroll &&
                    !item.latest_report &&
                    !item.next_report &&
                    item.status === "ACTIVE" && (
                      <EnrollmentForm
                        stateId={item.id}
                        turns={available}
                        first={item.first_number}
                      />
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      <ListPages
        page={page}
        hasNext={list.length > 40}
        href={(n) => officeHref("/manage/reports", query, { page: n })}
      />
    </section>
  );
}
