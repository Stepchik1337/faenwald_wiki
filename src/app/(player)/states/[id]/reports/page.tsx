import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { PlayerShell } from "@/components/player/PlayerShell";
import { ReportProgress } from "@/components/player/ReportProgress";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageAccount } from "@/server/auth";
import { readReportHistory } from "@/server/game-reports";
import { ListPages, pageNumber } from "@/components/GameStateList";
import { HistoryChart } from "@/components/reports/HistoryChart";
import { number } from "@/domain/economy/format";
import "@/components/reports/reports.css";

const date = (value: string) =>
  new Date(value).toLocaleDateString("ru-RU", { timeZone: "UTC" });
export default async function HistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; from?: string; to?: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const actor = await requirePageAccount();
  const query = await searchParams;
  const page = pageNumber(query.page);
  const data = await readReportHistory(actor.id, id, (page - 1) * 20, [
    Number(query.from) || 0,
    Number(query.to) || 0,
  ]);
  if (!data) notFound();
  const base = `/states/${id}/reports`;
  const [before, after] = data.compared;
  return (
    <PlayerShell id={id} section="reports">
      <section className="game-office report-office">
        <Link href={`/states/${id}`}>← {data.state.name}</Link>
        <Link href={`/states/analytics?history=${id}#history`}>
          История позиции в рейтинге
        </Link>
        <header className="report-masthead">
          <p className="report-label">Летопись государства</p>
          <h1>История отчётности</h1>
        </header>
        <ReportProgress reporting={data} reportPath={base} history />
        <HistoryChart base={base} series={data.series} />
        {data.series.length > 1 && (
          <section className="report-folio">
            <h2>Сравнение ходов</h2>
            <form className="game-actions" action={base}>
              <label>
                Первый ход{" "}
                <input
                  type="number"
                  name="from"
                  min="1"
                  defaultValue={query.from ?? data.series[1].number}
                  required
                />
              </label>
              <label>
                Второй ход{" "}
                <input
                  type="number"
                  name="to"
                  min="1"
                  defaultValue={query.to ?? data.series[0].number}
                  required
                />
              </label>
              <button>
                <ActionIcon name="compare" />
                Сравнить
              </button>
            </form>
            {before && after ? (
              <dl className="report-ledger">
                <div>
                  <dt>Казна</dt>
                  <dd>
                    {number(before.treasury)} → {number(after.treasury)}
                  </dd>
                </div>
                <div>
                  <dt>Население</dt>
                  <dd>
                    {number(before.population)} → {number(after.population)}
                  </dd>
                </div>
                <div>
                  <dt>Налоги</dt>
                  <dd>
                    {number(before.taxes)} → {number(after.taxes)}
                  </dd>
                </div>
                <div>
                  <dt>Расходы</dt>
                  <dd>
                    {number(before.expenses)} → {number(after.expenses)}
                  </dd>
                </div>
              </dl>
            ) : (
              query.from &&
              query.to && <p>Укажите два разных завершённых отчёта.</p>
            )}
          </section>
        )}
        {!data.history.length && <p>Завершённых отчётов пока нет.</p>}
        <ol className="report-timeline">
          {data.history.slice(0, 20).map((entry) => (
            <li key={entry.id}>
              <Link href={base + "/" + entry.turn_id}>
                Ход {entry.number} · {entry.start_year}–{entry.end_year} гг.
              </Link>
              <span>
                Завершён · {date(entry.submitted_at)}
                {entry.completed_at &&
                  entry.submitted_at > entry.completed_at &&
                  " · сдан после смены хода"}
              </span>
              <span>
                Казна {number(entry.treasury)} · население{" "}
                {number(entry.population)} · чистый итог {number(entry.net)}
              </span>
            </li>
          ))}
        </ol>
        <ListPages
          page={page}
          hasNext={data.history.length > 20}
          href={(n) => base + `?page=${n}`}
        />
      </section>
    </PlayerShell>
  );
}
