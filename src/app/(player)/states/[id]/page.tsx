import { PlayerShell } from "@/components/player/PlayerShell";
import { PlayerBrief } from "@/components/player/PlayerBrief";
import { ReportProgress } from "@/components/player/ReportProgress";
import { MetricStrip, SectionPanel } from "@/components/ui/Workspace";
import { MembershipForm } from "@/components/GameAdminForms";
import { stateMembers } from "@/server/game-states";
import { readPlayer } from "@/server/player-workspace";
import { applyModifiers } from "@/domain/economy/modifiers";
import { allows } from "@/domain/accounts";
import { WorldPosition } from "@/components/analytics/WorldPosition";
import { readReportSummary } from "@/server/game-reports";
import "@/components/reports/reports.css";
import { GameTurnBanner } from "@/components/GameTurnBanner";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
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
  ["settings", "Управление"],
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
  if (["military", "politics", "dynasty"].includes(module))
    redirect("/states/" + id);
  const analyticsTurn = z.uuid().safeParse(query.turn).success
    ? query.turn
    : undefined;
  const section = sections.find(([key]) => key === module);
  if (!section) notFound();
  const account = await currentAccount();
  const data = await readState(id, account);
  if (!data) notFound();
  const { state, economy, editEconomy, editState, reportLocked } = data;
  const player =
    account && (await readPlayer(account.id, id, module === "overview"));
  const reporting = player
    ? player.access.reports
      ? {
          cycle: player.cycles[0] ?? null,
          editable:
            state.status === "ACTIVE" &&
            allows(player.account, "reports.submit"),
        }
      : null
    : await readReportSummary(state, account);
  if (module === "reports" && player && reporting)
    redirect("/states/" + id + "/reports");
  const management = module === "settings" && player?.access.members;
  if (module === "settings" && !editState && !management) notFound();
  const members = management ? await stateMembers(player.account, id) : [];
  const reportPath = `/states/${id}/reports`;
  const input =
    economy && economy.model_version === modelVersion
      ? {
          domain: economy.domain,
          vassals: economy.vassals,
          treasury: economy.treasury,
        }
      : null;
  const modifiers =
    (module === "economy" || module === "overview") && input && account
      ? await readCalculatorModifiers(account.id, id)
      : undefined;
  const impact =
    modifiers && input && module === "overview"
      ? applyModifiers(input, modifiers)
      : undefined;
  const result =
    input && module === "overview"
      ? calculateState(impact?.effective ?? input, reportLocked)
      : null;
  const details = editState && (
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
  );
  return (
    <PlayerShell id={id} section={section[0]}>
      <section className="game-office">
        {!player && <Link href="/states">← Каталог</Link>}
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
        {!player && <GameTurnBanner />}
        <Link
          href={`/states/analytics?${new URLSearchParams({ history: id, focus: id, ...(analyticsTurn ? { turn: analyticsTurn } : {}), ...(typeof query.metric === "string" ? { metric: query.metric } : {}) })}#history`}
        >
          История позиции в рейтинге
        </Link>
        {module !== "settings" && (
          <ReportProgress reporting={reporting} reportPath={reportPath} />
        )}
        {!player && (
          <nav className="game-actions" aria-label="Разделы государства">
            {sections
              .filter(([key]) => key !== "settings" || editState)
              .map(([key, label]) => (
                <Link
                  key={key}
                  aria-current={module === key ? "page" : undefined}
                  href={
                    "/states/" +
                    id +
                    (key === "overview" ? "" : "?module=" + key)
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
        )}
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
                <p className="muted">
                  Население и казна из сохранения. Налоги и доход — прогноз по
                  параметрам
                  {modifiers ? " хода " + modifiers.turn : ""}.
                </p>
                <MetricStrip
                  className="game-facts"
                  label="Сохранённые показатели"
                >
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
                  <Metric
                    label="Текущая казна"
                    value={input?.treasury.opening}
                  />
                  <Metric
                    label="Расчётный экономический доход"
                    value={impact?.issues.length ? null : result.totals?.income}
                  />
                  <Metric
                    label="Налоги · прогноз"
                    value={
                      !impact?.issues.length &&
                      result.domain.result &&
                      result.vassals.result &&
                      result.totals
                        ? result.domain.result.tax + result.vassals.result.tax
                        : null
                    }
                  />
                </MetricStrip>
                <details className="player-more">
                  <summary>Параметры домена и общественные уклады</summary>
                  <dl className="game-facts">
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
                            ? SOCIAL_ORDERS[order.strategy][order.tier - 1]
                                .title +
                              " · " +
                              TIERS[order.tier - 1]
                            : "—"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
                {!!impact?.issues.length && (
                  <p role="alert">
                    Прогноз недоступен. Проверьте ограничения в экономике.
                  </p>
                )}
              </section>
            ) : (
              <p className="muted">
                Подробные экономические показатели доступны управляющим и
                уполномоченным пользователям.
              </p>
            )}
            {player && <PlayerBrief data={player} id={id} />}
            <WorldPosition
              actorId={account?.id ?? null}
              stateId={id}
              turn={analyticsTurn}
            />
          </>
        ) : module === "settings" ? (
          <>
            {editState && (
              <SectionPanel title="Редактировать сведения">
                {details}
              </SectionPanel>
            )}
            {management && (
              <SectionPanel title="Управляющие">
                <MembershipForm
                  id={id}
                  members={members}
                  actions={[
                    ...(allows(player.account, "state.members.manage")
                      ? (["grant", "revoke"] as const)
                      : []),
                    ...(allows(player.account, "state.transfer")
                      ? (["transfer"] as const)
                      : []),
                  ]}
                />
              </SectionPanel>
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
                actorId: player?.account.id,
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
        )}
      </section>
    </PlayerShell>
  );
}
