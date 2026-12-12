import { queueReturn } from "@/domain/office-queue";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { allows } from "@/domain/accounts";
import {
  officeHref,
  reportLabels,
  reviewLabels,
  value,
  type OfficeQuery,
} from "@/domain/administration";
import { stateStatusNames } from "@/domain/game-states";
import { auditEventName } from "@/domain/game-audit";
import { number } from "@/domain/economy/format";
import { calculateEconomy } from "@/domain/economy/calculate";
import { SOCIAL_ORDERS } from "@/domain/economy/constants";
import type { StateEconomyInput } from "@/domain/economy/types";
import { requirePageAccount } from "@/server/auth";
import { readOfficeRegistry, readStateOffice } from "@/server/administration";
import { recentAudit } from "@/server/game-admin";
import { MembershipForm, StatusForm } from "@/components/GameAdminForms";
import { ListPages, pageNumber } from "@/components/GameStateList";

const when = (date: string) =>
  new Date(date).toLocaleString("ru-RU", { timeZone: "UTC" }) + " UTC";
export default async function StateOfficePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<OfficeQuery>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const session = await requirePageAccount();
  const query = await searchParams;
  const back = queueReturn(query.officeFrom);
  const hp = pageNumber(value(query.historyPage));
  const tab = value(query.section) || "overview";
  const data = await readStateOffice(
    session.id,
    id,
    tab === "reports" ? (hp - 1) * 20 : 0,
    tab,
  );
  if (!data) notFound();
  const {
    actor,
    state,
    members,
    history,
    economy,
    reporting,
    current,
    showReports,
    showEconomy,
  } = data;
  const actions = [
    ...(allows(actor, "state.members.manage")
      ? (["grant", "revoke"] as const)
      : []),
    ...(allows(actor, "state.transfer") ? (["transfer"] as const) : []),
  ];
  const canActivate =
    state.status === "DRAFT" && allows(actor, "state.activate");
  const canArchive =
    state.status !== "ARCHIVED" && allows(actor, "state.archive");
  const audit = allows(actor, "audit.read");
  const selected = Number(value(query.pos));
  const position =
    value(query.pos) && Number.isSafeInteger(selected) && selected >= 0
      ? selected
      : null;
  const [context, log] = await Promise.all([
    position === null
      ? null
      : readOfficeRegistry(actor.id, query, Math.max(0, position - 1)),
    audit && tab === "audit" ? recentAudit(actor, 0, { state: id }) : [],
  ]);
  const currentIndex = context?.list.findIndex((row) => row.id === id) ?? -1;
  const next = currentIndex >= 0 ? context?.list[currentIndex + 1] : undefined;
  const previous =
    currentIndex > 0 ? context?.list[currentIndex - 1] : undefined;
  const base = `/manage/states/${id}`;
  const tabHref = (section: string) =>
    officeHref(base, query, { section, historyPage: undefined });
  const areas = [
    ["overview", "Обзор", true],
    ["economy", "Экономика", showEconomy],
    ["reports", "Отчётность", showReports],
    ["audit", "История действий", audit],
    [
      "controls",
      "Управление",
      Boolean(actions.length || canActivate || canArchive),
    ],
  ] as const;
  if (!areas.some(([key, , visible]) => key === tab && visible)) notFound();
  const owner = members.find((member) => member.access === "OWNER");
  const helpers = members.filter((member) => member.access === "MANAGER");
  const domain = economy
    ? (JSON.parse(economy.domain_data) as StateEconomyInput["domain"])
    : null;
  const vassals = economy
    ? (JSON.parse(economy.vassal_data) as StateEconomyInput["vassals"])
    : null;
  return (
    <section className="game-office office-page">
      <div className="game-actions">
        <Link
          href={
            back ??
            officeHref("/manage/states", query, {
              section: undefined,
              pos: undefined,
              historyPage: undefined,
            })
          }
        >
          {back ? "← К рабочей очереди" : "← К реестру"}
        </Link>
        {previous && (
          <Link
            href={officeHref(`/manage/states/${previous.id}`, query, {
              pos: position! - 1,
            })}
          >
            Предыдущее государство
          </Link>
        )}
        {next && (
          <Link
            href={officeHref(`/manage/states/${next.id}`, query, {
              pos: position! + 1,
            })}
          >
            Следующее государство
          </Link>
        )}
        <Link href={`/states/${id}`}>Карточка игрока</Link>
      </div>
      <header className="office-masthead">
        <div>
          <p className="office-kicker">
            Государство · {stateStatusNames[state.status]}
          </p>
          <h1>{state.name}</h1>
        </div>
        {current && (
          <div className="office-clock">
            <strong>Ход {current.number}</strong>
            <span>Глобальный календарь</span>
          </div>
        )}
      </header>
      <nav className="office-tabs" aria-label="Административная карточка">
        {areas
          .filter((area) => area[2])
          .map(([key, title]) => (
            <Link
              key={key}
              href={tabHref(key)}
              aria-current={tab === key ? "page" : undefined}
            >
              {title}
            </Link>
          ))}
      </nav>
      {tab === "overview" && (
        <dl className="office-facts">
          <div>
            <dt>Владелец</dt>
            <dd>{owner?.handle ?? "—"}</dd>
          </div>
          <div>
            <dt>Управляющие</dt>
            <dd>{helpers.map((member) => member.handle).join(", ") || "—"}</dd>
          </div>
          <div>
            <dt>Создано</dt>
            <dd>{when(state.created_at)}</dd>
          </div>
          <div>
            <dt>Последняя активность</dt>
            <dd>{when(state.updated_at)}</dd>
          </div>
          {reporting && (
            <>
              <div>
                <dt>Последний завершённый ход</dt>
                <dd>{reporting.latest_number ?? "—"}</dd>
              </div>
              <div>
                <dt>Отчётность</dt>
                <dd>
                  {
                    reportLabels[
                      reporting.report_status as keyof typeof reportLabels
                    ]
                  }{" "}
                  · долг {reporting.overdue}
                </dd>
              </div>
            </>
          )}
        </dl>
      )}
      {tab === "economy" && economy && domain && vassals && (
        <>
          <dl className="office-facts">
            {(
              [
                ["Казна", economy.treasury],
                ["Население", economy.population],
                ["Налоги последнего отчёта", economy.taxes],
                ["Доходы последнего отчёта", economy.income],
                ["Расходы последнего отчёта", economy.expenses],
              ] as const
            ).map(([name, item]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{number(item)}</dd>
              </div>
            ))}
          </dl>
          {(
            [
              ["Домен", domain],
              ["Вассалы", vassals],
            ] as const
          ).map(([title, input]) => {
            const order = calculateEconomy(
              input,
              title === "Домен" ? 1 : vassals.share,
            ).result?.order;
            return (
              <details className="office-details" key={title} open>
                <summary>{title}</summary>
                <dl className="office-facts">
                  <div>
                    <dt>Население</dt>
                    <dd>{number(input.population)}</dd>
                  </div>
                  <div>
                    <dt>Производительность / предел</dt>
                    <dd>
                      {number(input.productivity * 100)}% /{" "}
                      {number(input.productivityLimit * 100)}%
                    </dd>
                  </div>
                  <div>
                    <dt>Эксплуатация / предел</dt>
                    <dd>
                      {number(input.exploitation * 100)}% /{" "}
                      {number(input.exploitationLimit * 100)}%
                    </dd>
                  </div>
                  <div>
                    <dt>Технологическое развитие</dt>
                    <dd>{number(input.technology)}</dd>
                  </div>
                  <div>
                    <dt>Общественный уклад</dt>
                    <dd>
                      {order
                        ? SOCIAL_ORDERS[order.strategy][order.tier - 1].title
                        : "—"}
                    </dd>
                  </div>
                </dl>
              </details>
            );
          })}
        </>
      )}
      {tab === "reports" && history && (
        <>
          <p>
            {reporting?.next_number
              ? `Следующий отчёт · ход ${reporting.next_number}`
              : "Открытых ходов нет."}
            {Boolean(reporting?.overdue) &&
              ` · задолженность ${reporting?.overdue}`}
          </p>
          {reporting?.next_report && (
            <Link href={`/manage/review/${reporting.next_report}`}>
              Открыть доступный отчёт
            </Link>
          )}
          {history.length ? (
            <ol className="office-alerts">
              {history.slice(0, 20).map((item) => (
                <li key={item.id}>
                  <Link href={`/manage/review/${item.id}`}>
                    Ход {item.number} ·{" "}
                    {item.status === "COMPLETED" ? "Сдан" : "Черновик"}
                  </Link>
                  {item.status === "COMPLETED" && (
                    <span>
                      {item.review_status
                        ? reviewLabels[item.review_status]
                        : "Не просмотрен"}{" "}
                      · {item.submitted_at && when(item.submitted_at)}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="office-empty">История отчётов пуста.</p>
          )}
          <ListPages
            page={hp}
            hasNext={history.length > 20}
            href={(n) => officeHref(base, query, { historyPage: n })}
          />
        </>
      )}
      {tab === "audit" && (
        <>
          {log.length ? (
            <ul className="office-alerts">
              {log.map((event) => (
                <li key={event.id}>
                  <strong>
                    {auditEventName(event.action)} ·{" "}
                    {event.actor_id
                      ? (event.actor ?? "Без игрового логина")
                      : "Система"}
                  </strong>
                  <small>{when(event.created_at)}</small>
                  {event.report_id && (
                    <Link href={`/manage/review/${event.report_id}`}>
                      Отчёт за ход {event.report_turn}
                    </Link>
                  )}
                  <details>
                    <summary>Подробности</summary>
                    <p className="office-comment">
                      {JSON.stringify(event.changes, null, 2)}
                    </p>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <p className="office-empty">Действий по государству пока нет.</p>
          )}
          <Link href={`/manage/audit?stateFilter=${id}`}>
            Полный журнал государства
          </Link>
        </>
      )}
      {tab === "controls" && (
        <section className="office-review">
          {canActivate && <StatusForm id={id} status="ACTIVE" />}
          {canArchive && <StatusForm id={id} status="ARCHIVED" />}
          {actions.length > 0 && (
            <MembershipForm id={id} actions={actions} members={members} />
          )}
        </section>
      )}
    </section>
  );
}
