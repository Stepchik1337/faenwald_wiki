import { allows } from "@/domain/accounts";
import { WorldPosition } from "@/components/analytics/WorldPosition";
import { readReportSummary } from "@/server/game-reports";
import "@/components/reports/reports.css";
import { GameTurnBanner } from "@/components/GameTurnBanner";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { StateDetailsForm } from "@/components/StateDetailsForm";
import { StateEconomy } from "@/components/economy/StateEconomy";
import { Metric } from "@/components/economy/Fields";
import { calculateState } from "@/domain/economy/calculate";
import { SOCIAL_ORDERS, TIERS } from "@/domain/economy/constants";
import { modelVersion, stateStatusNames } from "@/domain/game-states";
import { currentAccount } from "@/server/auth";
import { readCalculatorModifiers } from "@/server/economy-modifiers";
import { readState } from "@/server/game-states";

const sections = [
  ["overview", "Обзор"],
  ["economy", "Экономика"],
  ["military", "Военное дело"],
  ["politics", "Политика"],
  ["dynasty", "Династия"],
  ["reports", "Отчётность"],
] as const;

export default async function StatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    module?: string;
    turn?: string;
    metric?: string;
    created?: string;
  }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const query = await searchParams;
  const module = query.module ?? "overview";
  const analyticsTurn = z.uuid().safeParse(query.turn).success
    ? query.turn
    : undefined;
  const section = sections.find(([key]) => key === module);
  if (!section) notFound();
  const account = await currentAccount();
  const data = await readState(id, account);
  if (!data) notFound();
  const { state, economy, editEconomy, editState, reportLocked } = data;
  const reporting = await readReportSummary(state, account);
  const cycle = reporting?.cycle;
  const reportPath = `/states/${id}/reports`;
  const input =
    economy && economy.model_version === modelVersion
      ? {
          domain: economy.domain,
          vassals: economy.vassals,
          treasury: economy.treasury,
        }
      : null;
  const result =
    input && module === "overview" ? calculateState(input, reportLocked) : null;

  const modifiers =
    module === "economy" && input && account
      ? await readCalculatorModifiers(account.id, id)
      : undefined;

  return (
    <section className="game-office">
      <Link href="/states">← Каталог</Link>
      <header className="game-state-title">
        <h1>{state.name}</h1>
        <p>
          {state.short_name} · {stateStatusNames[state.status]}
        </p>
      </header>
      {query.created === "1" &&
        state.status === "DRAFT" &&
        state.membership === "OWNER" && (
          <p role="status">Черновик государства создан.</p>
        )}
      <GameTurnBanner />
      <Link
        href={`/states/analytics?${new URLSearchParams({ history: id, focus: id, ...(analyticsTurn ? { turn: analyticsTurn } : {}), ...(typeof query.metric === "string" ? { metric: query.metric } : {}) })}#history`}
      >
        Мировая статистика
      </Link>
      {module === "overview" && (
        <WorldPosition
          actorId={account?.id ?? null}
          stateId={id}
          turn={analyticsTurn}
        />
      )}
      {reporting && (
        <section className="report-state-strip" aria-label="Статус отчётности">
          <div>
            <strong>
              {cycle
                ? cycle.next_id
                  ? `Отчёт за ход ${cycle.next_number}`
                  : "Текущий ход закрыт"
                : "Отчётность ожидает начала кампании"}
            </strong>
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
            <Link href={reportPath}>История отчётности</Link>
          </div>
        </section>
      )}
      <nav className="game-actions" aria-label="Разделы государства">
        {sections.map(([key, label]) => (
          <Link
            key={key}
            aria-current={module === key ? "page" : undefined}
            href={
              "/states/" + id + (key === "overview" ? "" : "?module=" + key)
            }
          >
            {label}
          </Link>
        ))}
        <Link href={`/states/${id}/orders`}>Канцелярия</Link>
        {(allows(account, "effects.read.all") ||
          (state.membership && allows(account, "effects.read.own"))) && (
          <Link href={`/states/${id}/effects`}>Игровые модификаторы</Link>
        )}
      </nav>
      {module === "overview" ? (
        <>
          <dl className="game-facts">
            <div>
              <dt>Правитель</dt>
              <dd>{state.ruler}</dd>
            </div>
            <div>
              <dt>Форма правления</dt>
              <dd>{state.government}</dd>
            </div>
            <div>
              <dt>Столица</dt>
              <dd>{state.capital}</dd>
            </div>
          </dl>
          {state.description && (
            <p className="game-description">{state.description}</p>
          )}
          {result ? (
            <section
              className="game-panel"
              aria-label="Экономические показатели"
            >
              <h2>Показатели последнего сохранения</h2>
              <dl className="game-facts">
                <Metric
                  label="Население домена"
                  value={input?.domain.population}
                />
                <Metric
                  label="Население вассалов"
                  value={input?.vassals.population}
                />
                <Metric
                  label="Совокупное население"
                  value={result.population}
                />
                <Metric label="Текущая казна" value={input?.treasury.opening} />
                <Metric
                  label="Расчётный экономический доход"
                  value={result.totals?.income}
                />
                <Metric
                  label="Производительность домена"
                  value={input?.domain.productivity}
                />
                <Metric
                  label="Эксплуатация домена"
                  value={input?.domain.exploitation}
                />
                <Metric
                  label="Технологическое развитие домена"
                  value={input?.domain.technology}
                />
                {(
                  [
                    ["Уклад домена", result.domain.result?.order],
                    ["Уклад вассалов", result.vassals.result?.order],
                  ] as const
                ).map(([label, order]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {order
                        ? SOCIAL_ORDERS[order.strategy][order.tier - 1].title +
                          " · " +
                          TIERS[order.tier - 1]
                        : "—"}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : (
            <p className="muted">
              Подробные экономические показатели доступны управляющим и
              уполномоченным пользователям.
            </p>
          )}
          {editState && (
            <details className="game-panel">
              <summary>Редактировать сведения</summary>
              <StateDetailsForm
                id={id}
                initial={{
                  name: state.name,
                  shortName: state.short_name,
                  government: state.government,
                  ruler: state.ruler,
                  capital: state.capital,
                  description: state.description,
                }}
              />
            </details>
          )}
        </>
      ) : module === "economy" ? (
        input && economy ? (
          <StateEconomy
            key={id}
            title="Экономика государства"
            modifiers={modifiers}
            links={{
              "Экономическая система": "/catalog?q=Экономическая%20система",
            }}
            saved={{
              id,
              input,
              version: economy.version,
              editable: editEconomy,
            }}
          />
        ) : (
          <>
            <h2>Экономика</h2>
            <p>
              {economy
                ? "Для записи требуется поддержка сохранённой версии модели."
                : "Экономические данные доступны только при наличии разрешения."}
            </p>
          </>
        )
      ) : module === "reports" ? (
        <section className="report-folio">
          <h2>Отчётность государства</h2>
          {reporting ? (
            <p>
              Итоги каждого хода доступны в истории. Ходы сдаются
              последовательно.
            </p>
          ) : (
            <p>Отчётность доступна уполномоченным пользователям.</p>
          )}
          <Link href={`/states/${id}`}>Обзор государства</Link>
        </section>
      ) : (
        <>
          <h2>{section[1]}</h2>
          <p>Раздел в разработке.</p>
        </>
      )}
    </section>
  );
}
