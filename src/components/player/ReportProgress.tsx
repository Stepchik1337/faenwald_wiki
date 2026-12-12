import Link from "next/link";
import type { readReportSummary } from "@/server/game-reports";
import "@/components/reports/reports.css";
export function ReportProgress({
  reporting,
  reportPath,
  history = false,
}: {
  reporting: Awaited<ReturnType<typeof readReportSummary>>;
  reportPath: string;
  history?: boolean;
}) {
  const cycle = reporting?.cycle;
  return (
    <>
      {reporting && (
        <section className="report-state-strip" aria-label="Статус отчётности">
          <div>
            <strong>
              {cycle
                ? cycle.next_id
                  ? `Отчёт за ход ${cycle.next_number}`
                  : `Отчёт за ход ${cycle.active_number} завершён`
                : "Государство пока не участвует в отчётности"}
            </strong>
            {history && cycle?.next_id && (
              <small>
                Текущий ход кампании · {cycle.active_number}. После сдачи{" "}
                {cycle.next_number < cycle.active_number
                  ? "откроется ход " + (cycle.next_number + 1)
                  : "ожидайте смены хода"}
                .
              </small>
            )}
            {cycle?.overdue ? (
              <p className="report-error">
                Пропущено ходов · {cycle.overdue}. Сначала сдайте самый ранний
                отчёт.
              </p>
            ) : null}
            {cycle?.next_id && !cycle.overdue && (
              <p>
                {cycle.draft_id ? "Заполняется" : "Доступен для заполнения"}
              </p>
            )}
          </div>
          <div className="game-actions">
            {cycle?.next_id && (reporting.editable || cycle.draft_id) && (
              <Link
                className="button report-primary"
                href={reportPath + "/" + cycle.next_id}
              >
                {cycle.draft_id
                  ? "Продолжить отчёт"
                  : cycle.overdue
                    ? "Открыть пропущенный отчёт"
                    : "Открыть отчёт текущего хода"}
              </Link>
            )}
            {!history && <Link href={reportPath}>История отчётности</Link>}
          </div>
        </section>
      )}
    </>
  );
}
