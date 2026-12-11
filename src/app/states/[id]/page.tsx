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
  searchParams: Promise<{ module?: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const module = (await searchParams).module ?? "overview";
  const section = sections.find(([key]) => key === module);
  if (!section) notFound();
  const data = await readState(id, await currentAccount());
  if (!data) notFound();
  const { state, economy, editEconomy, editState } = data;
  const input =
    economy && economy.model_version === modelVersion
      ? {
          domain: economy.domain,
          vassals: economy.vassals,
          treasury: economy.treasury,
        }
      : null;
  const result = input && module === "overview" ? calculateState(input) : null;

  return (
    <section className="game-office">
      <Link href="/states">← Каталог</Link>
      <header className="game-state-title">
        <h1>{state.name}</h1>
        <p>
          {state.short_name} · {stateStatusNames[state.status]}
        </p>
      </header>
      <GameTurnBanner />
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
      ) : (
        <>
          <h2>{section[1]}</h2>
          <p>Раздел в разработке.</p>
        </>
      )}
    </section>
  );
}
