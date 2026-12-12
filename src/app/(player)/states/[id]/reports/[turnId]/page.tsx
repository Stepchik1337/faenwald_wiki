import { PlayerShell } from "@/components/player/PlayerShell";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ReportAction, ReportEditor } from "@/components/reports/ReportEditor";
import { requirePageAccount } from "@/server/auth";
import { readReport } from "@/server/game-reports";

export default async function ReportPage({
  params,
}: {
  params: Promise<{ id: string; turnId: string }>;
}) {
  const { id, turnId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(turnId).success)
    notFound();
  const actor = await requirePageAccount();
  const data = await readReport(actor.id, id, turnId);
  if (!data) notFound();
  const { state, turn, report, editable, cycle, modifiers } = data;
  const base = `/states/${id}`;
  return (
    <PlayerShell id={id} section="reports">
      <section className="game-office report-office">
        <nav className="game-actions" aria-label="Государственная канцелярия">
          <Link href={base}>{state.name}</Link>
          <Link href={base + "/reports"}>История отчётности</Link>
        </nav>
        <header className="report-masthead">
          <p className="report-label">
            Государственная канцелярия · {state.name}
          </p>
          <h1>Отчёт за ход {turn.number}</h1>
          <p>
            {turn.start_year}–{turn.end_year} гг. ·{" "}
            {report?.status === "COMPLETED"
              ? "Завершён"
              : turn.status === "COMPLETED"
                ? "Просрочен"
                : report
                  ? "Черновик"
                  : "Доступен для заполнения"}
          </p>
          {cycle && cycle.overdue > 0 && (
            <p className="report-error">Пропущено ходов · {cycle.overdue}</p>
          )}
        </header>
        {report ? (
          <ReportEditor
            key={report.id}
            initial={report}
            actorId={actor.id}
            editable={editable}
            modifiers={modifiers}
            historyPath={base + "/reports"}
          />
        ) : (
          <div className="report-folio">
            <p>
              Подтверждённое население и казна будут перенесены в новый отчёт.
            </p>
            <ReportAction stateId={id} turnId={turnId} />
          </div>
        )}
      </section>
    </PlayerShell>
  );
}
