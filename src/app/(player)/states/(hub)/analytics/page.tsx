import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { PageHeading } from "@/components/ui/Workspace";
import Link from "next/link";
import { z } from "zod";
import { currentAccount } from "@/server/auth";
import { readWorldAnalytics, analyticsQuery } from "@/server/world-analytics";
import {
  metrics,
  metricIds,
  summaryMetrics,
  comparisonMetrics,
  formatMetric,
  type MetricId,
} from "@/domain/world-analytics";
import {
  AnalyticsFilters,
  CompareForm,
} from "@/components/analytics/AnalyticsFilters";
import { FocusRow } from "@/components/analytics/FocusRow";
import { WorldTrend, WorldBars } from "@/components/analytics/Plots";
import "@/components/analytics/atlas.css";

export const metadata = { title: "Мировая статистика" };
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) =>
  typeof value === "string" && value ? value : undefined;
const uuid = (value: unknown) =>
  z.uuid().safeParse(value).success ? (value as string) : undefined;
function queryFrom(raw: Params) {
  const compare = Array.isArray(raw.compare)
    ? raw.compare
    : raw.compare
      ? [raw.compare]
      : [];
  const page = Number(one(raw.page));
  return {
    metric: metricIds.includes(raw.metric as MetricId)
      ? (raw.metric as MetricId)
      : undefined,
    turn: uuid(raw.turn),
    history: uuid(raw.history),
    focus: uuid(raw.focus),
    page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1,
    order: raw.order === "low" ? ("low" as const) : ("high" as const),
    q: one(raw.q)?.slice(0, 120),
    compare: [
      ...new Set(compare.map(uuid).filter((id): id is string => Boolean(id))),
    ].slice(0, 4),
  } satisfies z.input<typeof analyticsQuery>;
}

export default async function Analytics({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const raw = await searchParams;
  const query = queryFrom(raw);
  const account = await currentAccount();
  const data = await readWorldAnalytics(account?.id ?? null, query);
  const {
    selected,
    metric: id,
    list,
    visible,
    comparison,
    states,
    mine,
    history,
    historyState,
    turns,
  } = data;
  const periodOptions =
    selected && !turns.some((turn) => turn.id === selected.id)
      ? [selected, ...turns]
      : turns;
  const showSummary = summaryMetrics.filter(
    (key) => visible.includes(key) && Object.hasOwn(data.totals, key),
  );
  const showComparison = comparisonMetrics.filter((key) =>
    visible.includes(key),
  );
  const choices = (query.compare ?? []).filter((key) =>
    states.some((state) => state.id === key),
  );
  function link(
    changes: Record<string, string | number | null> = {},
    hash = "",
  ) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({
      turn: selected?.id,
      metric: id,
      q: query.q,
      order: query.order,
      history: query.history,
      ...changes,
    }))
      if (value) params.set(key, String(value));
    for (const state of choices) params.append("compare", state);
    return "/states/analytics?" + params.toString() + hash;
  }
  const peak = Math.max(
    0,
    ...list.slice(0, 25).map((row) => Math.abs(row.value ?? 0)),
  );
  const accessLabel = !visible.length
    ? "Показатели недоступны"
    : !selected
      ? "Кампания ещё не началась"
      : undefined;
  return (
    <section
      className="game-office atlas"
      data-schema="010_world_analytics.sql"
    >
      <PageHeading title="Мировая статистика">
        {selected && (
          <p>
            Ход {selected.number} · {selected.start_year}–{selected.end_year}{" "}
            гг. · Завершённые государственные отчёты
          </p>
        )}
      </PageHeading>
      {accessLabel ? (
        <p className="atlas-empty">
          {accessLabel}.{" "}
          {visible.length
            ? "Здесь появятся данные после начала кампании."
            : "Доступ открывается по правилам публикации каждого показателя."}
        </p>
      ) : (
        selected && (
          <>
            <nav className="atlas-tabs" aria-label="Разделы статистики">
              <a href="#world">Сводка</a>
              <a href="#ranking">Рейтинг</a>
              <a href="#history">История позиции</a>
              <a href="#compare">Сравнение</a>
            </nav>
            <section id="world" className="atlas-ledger">
              <h2>Сводка за ход {selected.number}</h2>
              <dl className="atlas-totals">
                <div>
                  <dt>Государств в выборке</dt>
                  <dd>{data.eligible}</dd>
                </div>
                {showSummary.map((key) => (
                  <div key={key}>
                    <dt>
                      {key === "population"
                        ? "Население по отчётам"
                        : metrics[key].title}
                    </dt>
                    <dd>
                      <Link
                        href={link({ metric: key }, "#ranking")}
                        prefetch={false}
                        aria-current={key === id ? "true" : undefined}
                        aria-label={
                          "Рейтинг · " +
                          metrics[key].title +
                          " · " +
                          formatMetric(key, data.totals[key])
                        }
                      >
                        {formatMetric(key, data.totals[key])}{" "}
                        <span aria-hidden>→</span>
                      </Link>
                    </dd>
                  </div>
                ))}
              </dl>
              {showSummary.some((key) =>
                key.toLowerCase().includes("population"),
              ) && (
                <p className="muted">
                  Население вассалов может учитываться в отчётах нескольких
                  государств. Сумма отражает данные отчётов.
                </p>
              )}
              {data.fresh && (
                <p className="muted">
                  Последняя сдача ·{" "}
                  {new Date(data.fresh).toLocaleString("ru-RU", {
                    timeZone: "UTC",
                  })}{" "}
                  UTC
                </p>
              )}
              {id && data.world.length > 0 && (
                <details className="atlas-trend-panel">
                  <summary>
                    Динамика сводки · {metrics[id].title} · {metrics[id].unit}
                  </summary>
                  <WorldTrend
                    key={id + selected.id}
                    points={data.world}
                    states={[{ id: "world", name: "Сумма по отчётам" }]}
                    metric={id}
                    showSample
                  />
                </details>
              )}
            </section>
            <section id="ranking" className="atlas-ledger">
              <div className="atlas-section-head">
                <h2>Рейтинг государств</h2>
                <Link href="/states/analytics">
                  <ActionIcon name="reset" />
                  Сбросить фильтры
                </Link>
              </div>
              <AnalyticsFilters
                key={JSON.stringify(query)}
                available={visible}
                turns={periodOptions}
                selected={selected.id}
                metric={id}
                search={query.q ?? ""}
                order={query.order}
                compare={choices}
                history={query.history ?? ""}
                states={states}
                mine={mine}
              />
              {id ? (
                <>
                  <div className="atlas-section-head">
                    <p>
                      {data.sample} из {data.eligible} с доступным значением.
                      Полоса показывает величину по модулю относительно
                      максимума на странице.
                    </p>
                    <details>
                      <summary>Как читается показатель</summary>
                      <p>
                        {metrics[id].description} Равные значения делят место,
                        следующая позиция учитывает оба государства.
                      </p>
                    </details>
                  </div>
                  <FocusRow id={data.focus} />
                  {list.length ? (
                    <div className="atlas-tablebox">
                      <table className="atlas-table">
                        <thead>
                          <tr>
                            <th>Место</th>
                            <th>Государство</th>
                            <th>Значение · {metrics[id].unit}</th>
                            <th>Δ значения</th>
                            <th>Δ места</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.slice(0, 25).map((row) => (
                            <tr
                              key={row.id}
                              id={`state-${row.id}`}
                              className={
                                row.id === data.focus
                                  ? "atlas-focus"
                                  : row.mine
                                    ? "atlas-mine"
                                    : undefined
                              }
                            >
                              <td data-label="Место">
                                <strong data-rank={row.rank ?? undefined}>
                                  {row.rank ?? "—"}
                                </strong>
                              </td>
                              <th scope="row">
                                <Link
                                  href={`/states/${row.id}?turn=${selected.id}&metric=${id}`}
                                >
                                  {row.name}
                                </Link>
                                {row.mine && <small> Ваше</small>}{" "}
                                <Link
                                  className="atlas-history-link"
                                  href={link(
                                    { history: row.id, page: data.page },
                                    "#history",
                                  )}
                                >
                                  История
                                </Link>
                              </th>
                              <td data-label="Значение">
                                {row.value !== null && peak > 0 && (
                                  <span
                                    className="rank-meter"
                                    aria-hidden="true"
                                  >
                                    <i
                                      style={{
                                        width:
                                          (Math.abs(row.value) / peak) * 100 +
                                          "%",
                                      }}
                                    />
                                  </span>
                                )}
                                {row.value === null
                                  ? "Нет данных"
                                  : formatMetric(id, row.value)}
                              </td>
                              <td data-label="Δ значения">
                                {formatMetric(id, row.delta, true)}
                              </td>
                              <td data-label="Δ места">
                                {row.rank_delta == null
                                  ? "—"
                                  : row.rank_delta > 0
                                    ? `↑ ${row.rank_delta}`
                                    : row.rank_delta < 0
                                      ? `↓ ${Math.abs(row.rank_delta)}`
                                      : "0"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="atlas-empty">
                      Государства по выбранным условиям не найдены.
                    </p>
                  )}
                  <div className="game-actions" aria-label="Страницы рейтинга">
                    {data.page > 1 && (
                      <Link href={link({ page: data.page - 1 }, "#ranking")}>
                        ← Предыдущая
                      </Link>
                    )}
                    {list.length > 0 && <span>Страница {data.page}</span>}
                    {list.length > 25 && (
                      <Link href={link({ page: data.page + 1 }, "#ranking")}>
                        Следующая →
                      </Link>
                    )}
                  </div>
                </>
              ) : (
                <p className="atlas-empty">
                  Этот показатель недоступен. Выберите другой из списка.
                </p>
              )}
            </section>
            <section id="history" className="atlas-ledger">
              <h2>История позиции</h2>
              {id && historyState ? (
                <>
                  <p>
                    {historyState.name} · {metrics[id].title} ·{" "}
                    {metrics[id].unit}
                  </p>
                  <WorldTrend
                    key={id + historyState.id + selected.id}
                    points={history}
                    states={[historyState]}
                    metric={id}
                    rank
                  />
                </>
              ) : (
                <p className="atlas-empty">
                  Откройте историю государства в строке рейтинга.
                </p>
              )}
            </section>
            <section id="compare" className="atlas-ledger">
              <h2>Сравнение государств</h2>
              {states.length >= 2 && showComparison.length ? (
                <CompareForm
                  states={states}
                  chosen={choices}
                  keyId={choices.join(":")}
                  hidden={{
                    turn: selected.id,
                    metric: id ?? "",
                    q: query.q ?? "",
                    order: query.order,
                    history: query.history ?? "",
                  }}
                />
              ) : (
                <p className="atlas-empty">
                  Для сравнения нужны два доступных государства и сопоставимый
                  показатель.
                </p>
              )}
              {choices.length >= 2 && comparison.length < 2 && (
                <p className="atlas-empty">
                  Для этого хода доступны данные менее чем о двух выбранных
                  государствах.
                </p>
              )}
              {comparison.length >= 2 && (
                <>
                  <div className="atlas-tablebox">
                    <table className="atlas-compare">
                      <thead>
                        <tr>
                          <th>Показатель</th>
                          {comparison.map((state) => (
                            <th key={state.id}>{state.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {showComparison.map((key) => (
                          <tr key={key}>
                            <th scope="row">
                              {metrics[key].title} · {metrics[key].unit}
                            </th>
                            {comparison.map((state) => (
                              <td key={state.id}>
                                {formatMetric(key, state.values[key])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <WorldBars states={comparison} ids={showComparison} />
                  {id && (
                    <details className="atlas-trend-panel" open>
                      <summary>
                        Историческая динамика · {metrics[id].title} ·{" "}
                        {metrics[id].unit}
                      </summary>
                      <WorldTrend
                        key={
                          id +
                          comparison.map((state) => state.id).join() +
                          selected.id
                        }
                        points={data.trends}
                        states={comparison}
                        metric={id}
                      />
                    </details>
                  )}
                </>
              )}
            </section>
          </>
        )
      )}
    </section>
  );
}
