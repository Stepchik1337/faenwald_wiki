import { queueReturn } from "@/domain/office-queue";
import Link from "next/link";
import Form from "next/form";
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
      <header className="office-masthead">
        <div>
          <p className="office-kicker">Судейство</p>
          <h1>Государственная отчётность</h1>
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
        </div>
      </header>
      <Form action="/manage/reports" className="office-filters">
        <label>
          Государство
          <input name="q" maxLength={120} defaultValue={value(query.q)} />
        </label>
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
        <div className="game-actions">
          <button>Показать</button>
          <Link href="/manage/reports">Сбросить</Link>
        </div>
      </Form>
      {!list.length ? (
        <p className="office-empty">Записей по выбранным условиям нет.</p>
      ) : (
        <div className="office-tablebox">
          <table className="office-table office-responsive">
            <thead>
              <tr>
                <th>Государство</th>
                <th>Отчётность</th>
                <th>Ознакомление</th>
                <th>Ходы в долгу</th>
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
                      <Link href={`/manage/states/${item.id}`}>
                        {item.name}
                      </Link>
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
                  <td data-label="Ходы в долгу">
                    <span className={item.overdue ? "office-debt" : undefined}>
                      {reviewQueue ? "—" : item.overdue}
                    </span>
                  </td>
                  <td data-label="Переходы">
                    <div className="office-row-actions">
                      {item.report_id && (
                        <Link href={`/manage/review/${item.report_id}`}>
                          Отчёт
                        </Link>
                      )}
                      {item.previous_report && (
                        <Link href={`/manage/review/${item.previous_report}`}>
                          Предыдущий
                        </Link>
                      )}
                      <Link href={`/states/${item.id}/reports`}>История</Link>
                    </div>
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
          </table>
        </div>
      )}
      <ListPages
        page={page}
        hasNext={list.length > 40}
        href={(n) => officeHref("/manage/reports", query, { page: n })}
      />
    </section>
  );
}
