import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { stateReformEffects } from "@/server/reforms";
import { effectText, reformCategories } from "@/domain/reforms";
import { pageNumber } from "@/components/GameStateList";
import "@/components/reforms/reforms.css";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requirePageAccount();
  const { id } = await params;
  const page = pageNumber((await searchParams).page);
  const data = await stateReformEffects(actor.id, id, page);
  if (!data) notFound();
  return (
    <section className="game-office reform-office">
      <nav className="game-actions">
        <Link href={`/states/${id}`}>← {data.state.name}</Link>
        <Link href="/states/reforms">Справочник реформ</Link>
      </nav>
      <h1>Эффекты реформ</h1>
      <p>
        Реестр выданных результатов. Эти эффекты пока не учитываются в игровых
        расчётах.
      </p>
      {!data.effects.length ? (
        <p>На этой странице нет выданных эффектов.</p>
      ) : (
        <div
          className="reform-table"
          role="region"
          aria-label="Реестр эффектов"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>Показатель</th>
                <th>Эффект</th>
                <th>Категория</th>
                <th>Оценка</th>
                <th>Игровой ход</th>
                <th>Документы</th>
              </tr>
            </thead>
            <tbody>
              {data.effects.slice(0, 30).map((entry) => (
                <tr key={entry.order_id}>
                  <td>{entry.result.metricName}</td>
                  <td>
                    {effectText(
                      entry.result.effect,
                      entry.result.units,
                      entry.result.dimension,
                    )}
                    <small>
                      {entry.result.direction === "INCREASE"
                        ? "Увеличение"
                        : "Уменьшение"}
                    </small>
                  </td>
                  <td>{reformCategories[entry.result.category]}</td>
                  <td>{entry.result.score} / 100</td>
                  <td>Ход {entry.turn}</td>
                  <td>
                    <Link href={`/states/${id}/orders/${entry.order_id}`}>
                      {entry.title}
                    </Link>
                    <small>
                      <Link
                        href={`/states/${id}/orders/${entry.order_id}#verdict`}
                      >
                        Вердикт
                      </Link>{" "}
                      · {entry.published_at.slice(0, 10)} UTC
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <nav className="game-actions" aria-label="Страницы эффектов">
        {page > 1 && <Link href={`?page=${page - 1}`}>Предыдущая</Link>}
        {data.effects.length > 30 && (
          <Link href={`?page=${page + 1}`}>Следующая</Link>
        )}
      </nav>
    </section>
  );
}
