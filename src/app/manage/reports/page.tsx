import Link from "next/link";
import { notFound } from "next/navigation";
import { allows } from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";
import { readReportingOffice } from "@/server/game-reports";
import { ListPages, pageNumber } from "@/components/GameStateList";
import { EnrollmentForm } from "@/components/reports/EnrollmentForm";
import "@/components/reports/reports.css";

const labels = {
  "": "Все государства",
  complete: "Сдали отчёт",
  draft: "Заполняют отчёт",
  new: "Не начали",
  overdue: "Имеют задолженность",
  none: "Календарь недоступен",
};

export default async function ReportingOffice({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const actor = await requirePageAccount();
  if (!allows(actor, "reports.read.all") || !allows(actor, "reports.review"))
    notFound();
  const query = await searchParams;
  const page = pageNumber(query.page);
  const filter =
    query.status && Object.hasOwn(labels, query.status) ? query.status : "";
  const { result, canEnroll, turns } = await readReportingOffice(
    actor.id,
    filter,
    (page - 1) * 40,
  );
  return (
    <section className="game-office report-office">
      <Link href="/manage">← Управление</Link>
      <header className="report-masthead">
        <h1>Государственная отчётность</h1>
      </header>
      <form className="game-actions">
        <label>
          Статус{" "}
          <select name="status" defaultValue={filter}>
            {Object.entries(labels)
              .filter(([id]) => id !== "none")
              .map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        <button>Показать</button>
      </form>
      {!result.length && <p>Государства не найдены.</p>}
      <ul className="report-timeline">
        {result.slice(0, 40).map((item) => {
          const base = `/states/${item.state_id}`;
          return (
            <li key={item.state_id}>
              <Link href={base + "?module=reports"}>{item.name}</Link>
              <span>
                {labels[item.status as keyof typeof labels]} · пропущено{" "}
                {item.overdue}
              </span>
              <span>
                Последний завершённый ход · {item.latest ?? "—"}. Последняя
                активность ·{" "}
                {item.activity
                  ? new Date(item.activity).toLocaleString("ru-RU", {
                      timeZone: "UTC",
                    }) + " UTC"
                  : "—"}
              </span>
              <div className="game-actions">
                {item.draft_id && (
                  <Link href={base + "/reports/" + item.next_id}>
                    Открыть черновик
                  </Link>
                )}
                {item.latest_id && (
                  <Link href={base + "/reports/" + item.latest_id}>
                    Последний отчёт
                  </Link>
                )}
              </div>
              {canEnroll && !item.latest && !item.draft_id && (
                <EnrollmentForm
                  stateId={item.state_id}
                  turns={turns}
                  first={item.first_number}
                />
              )}
            </li>
          );
        })}
      </ul>
      <ListPages
        page={page}
        hasNext={result.length > 40}
        href={(n) => `/manage/reports?status=${filter}&page=${n}`}
      />
    </section>
  );
}
