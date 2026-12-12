import { DataTable } from "@/components/ui/Workspace";
import { registryReturn } from "@/domain/registry-navigation";
import { queueReturn } from "@/domain/office-queue";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { number } from "@/domain/economy/format";
import { officeHref, reviewLabels } from "@/domain/administration";
import { requirePageAccount } from "@/server/auth";
import { readAdjudication } from "@/server/administration";
import { ReviewNoteForm } from "@/components/administration/ReviewNoteForm";
import type { StateEconomyInput } from "@/domain/economy/types";

const fields = [
  ["Население", "population", 1],
  ["Прирост населения, %", "growth", 100],
  ["Производительность, %", "productivity", 100],
  ["Эксплуатация, %", "exploitation", 100],
  ["Предел производительности, %", "productivityLimit", 100],
  ["Предел эксплуатации, %", "exploitationLimit", 100],
  ["Технологическое развитие", "technology", 1],
  ["Модификатор богатства", "wealthModifier", 1],
] as const;
const date = (value: string) =>
  new Date(value).toLocaleString("ru-RU", { timeZone: "UTC" }) + " UTC";
export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ officeFrom?: string; registryFrom?: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const actor = await requirePageAccount();
  const data = await readAdjudication(actor.id, id);
  if (!data) notFound();
  const { report, notes } = data;
  const q = await searchParams;
  const back = queueReturn(q.officeFrom);
  const from = registryReturn(q.registryFrom, "/manage/reports");
  const related = (target: string) =>
    officeHref("/manage/review/" + target, {
      officeFrom: back ?? undefined,
      registryFrom: from ?? undefined,
    });
  const last = notes[0];
  const baseline = report.report_baseline;
  const input = report.report_input;
  const final = report.report_final;
  const result = report.report_result;
  const totalPop = (item: StateEconomyInput) =>
    item.domain.population + item.vassals.population;
  const comparison = [
    {
      label: "Казна",
      before: baseline.treasury.opening,
      after: final?.treasury.opening,
    },
    {
      label: "Население",
      before: totalPop(baseline),
      after: final ? totalPop(final) : undefined,
    },
  ];
  return (
    <section className="game-office office-page">
      <nav className="game-actions" aria-label="Связанные отчёты">
        <Link href={back ?? from ?? "/manage/reports"}>
          {back ? "← К рабочей очереди" : "← Контроль отчётности"}
        </Link>
        {actor.permissions.includes("state.read.all") && (
          <Link href={`/manage/states/${report.state_id}`}>
            {report.state_name}
          </Link>
        )}
        {report.previous && (
          <Link href={related(report.previous)}>Предыдущий отчёт</Link>
        )}
        {report.next && (
          <Link href={related(report.next)}>Следующий отчёт</Link>
        )}
      </nav>
      <header className="office-masthead">
        <div>
          <p className="office-kicker">{report.state_name}</p>
          <h1>Отчёт за ход {report.number}</h1>
          <p>
            {report.status === "COMPLETED" ? "Завершён" : "Черновик"} ·{" "}
            {report.author} · Модель {report.model_version}
            {report.submitted_at && ` · ${date(report.submitted_at)}`}
          </p>
        </div>
      </header>
      <DataTable label="Динамика показателей">
        <thead>
          <tr>
            <th>Показатель</th>
            <th>До хода</th>
            <th>После хода</th>
            <th>Изменение</th>
          </tr>
        </thead>
        <tbody>
          {comparison.map(({ label, before, after }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{number(before)}</td>
              <td>{number(after)}</td>
              <td>
                {after !== undefined && after > before && "+"}
                {number(after === undefined ? null : after - before)}
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      {(["domain", "vassals"] as const).map((region) => (
        <details className="office-details" key={region}>
          <summary>
            {region === "domain" ? "Домен" : "Вассалы"} · исходные и введённые
            показатели
          </summary>
          <DataTable label={region === "domain" ? "Домен" : "Вассалы"}>
            <thead>
              <tr>
                <th>Показатель</th>
                <th>Исходное</th>
                <th>Введено</th>
                <th>Итог</th>
              </tr>
            </thead>
            <tbody>
              {fields.map(([label, field, scale]) => (
                <tr key={field}>
                  <th scope="row">{label}</th>
                  <td>{number(baseline[region][field] * scale)}</td>
                  <td>{number(input[region][field] * scale)}</td>
                  <td>{number(final ? final[region][field] * scale : null)}</td>
                </tr>
              ))}
              {region === "vassals" && (
                <tr>
                  <th scope="row">Доля сюзерена, %</th>
                  <td>{number(baseline.vassals.share * 100)}</td>
                  <td>{number(input.vassals.share * 100)}</td>
                  <td>{number(final ? final.vassals.share * 100 : null)}</td>
                </tr>
              )}
            </tbody>
          </DataTable>
        </details>
      ))}
      <details className="office-details">
        <summary>Финансы и приказы</summary>
        {result ? (
          <>
            <p>
              Налог домена {number(result.domain.result?.tax)} · налог вассалов{" "}
              {number(result.vassals.result?.tax)} · прочие поступления{" "}
              {number(result.receipts)}.
            </p>
            <p>
              Поступления {number(result.totals?.income)} · расходы{" "}
              {number(result.totals?.expenses)} · чистый итог{" "}
              {number(result.totals?.net)}.
            </p>
            <p>
              Налог = исходное население × доходность × доля сюзерена. Расходы
              включают приказы и разовые операции.
            </p>
          </>
        ) : (
          <p>Зафиксированного расчёта пока нет.</p>
        )}
        <ul>
          {Object.entries(input.treasury.counts)
            .filter(([, count]) => count > 0)
            .map(([key, count]) => (
              <li key={key}>
                {
                  {
                    small: "Малая реформа",
                    medium: "Средняя реформа",
                    large: "Крупная реформа",
                    agents: "Агентура",
                  }[key as keyof StateEconomyInput["treasury"]["counts"]]
                }{" "}
                · {number(count)} ×{" "}
                {number(
                  result?.orders.find((order) => order.id === key)?.price,
                )}
              </li>
            ))}
        </ul>
        {(["receipts", "expenses"] as const).map((key) => (
          <div key={key}>
            <h3>
              {key === "receipts" ? "Прочие поступления" : "Прочие расходы"}
            </h3>
            {input.treasury[key].length ? (
              <ul>
                {input.treasury[key].map((item, i) => (
                  <li key={i}>
                    {item.name} · {number(item.amount)}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Операций нет.</p>
            )}
          </div>
        ))}
      </details>
      {report.status === "COMPLETED" && (
        <section className="office-review">
          <h2>Административное ознакомление</h2>
          <p>{last ? reviewLabels[last.status] : "Не просмотрен"}</p>
          <ReviewNoteForm
            reportId={id}
            expected={last?.id ?? null}
            status={last?.status}
            comment={last?.comment}
          />
          {notes.length > 0 && (
            <details className="office-details">
              <summary>История отметок</summary>
              <ol className="office-alerts">
                {notes.map((note) => (
                  <li key={note.id}>
                    <strong>
                      {reviewLabels[note.status]} · {note.reviewer}
                    </strong>
                    <small>{date(note.created_at)}</small>
                    {note.comment && (
                      <p className="office-comment">{note.comment}</p>
                    )}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>
      )}
    </section>
  );
}
