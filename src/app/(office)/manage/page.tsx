import { MetricStrip } from "@/components/ui/Workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { allows, canManagePlatform } from "@/domain/accounts";
import { reportLabels, type OfficeQuery } from "@/domain/administration";
import { requirePageAccount } from "@/server/auth";
import { readOfficeOverview } from "@/server/administration";
import { LegacyOffice } from "@/components/administration/LegacyOffice";
import { LegacyAuditLink } from "@/components/administration/LegacyAuditLink";
import { auditEventName } from "@/domain/game-audit";
import { recentAudit } from "@/server/game-admin";
import { OfficeCountdown } from "@/components/administration/OfficeCountdown";
import { WorkQueue } from "@/components/administration/WorkQueue";
import "@/components/administration/dashboard.css";

const buckets = ["complete", "draft", "new", "overdue", "outside"] as const;
const formatTime = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function ManagePage({
  searchParams,
}: {
  searchParams: Promise<OfficeQuery>;
}) {
  const actor = await requirePageAccount();
  if (!canManagePlatform(actor)) notFound();
  const query = await searchParams;
  const audit = allows(actor, "audit.read");
  const [office, recent] = await Promise.all([
    readOfficeOverview(actor.id, query),
    audit ? recentAudit(actor, 0, {}, 5) : [],
  ]);
  if (!office?.queue) notFound();
  const { states, playerCount, reporting, turn, unread, queue } = office;
  const total = buckets.reduce((sum, key) => sum + (reporting?.[key] ?? 0), 0);
  const canOrders = queue.sections.includes("order");
  const canReports = queue.sections.includes("report");
  const submittedOrders = queue.counts.SUBMITTED ?? 0;
  const reviewedOrders = queue.counts.REVIEW ?? 0;
  const minutesToEnd = turn
    ? (Date.parse(turn.ends_at) - Date.now()) / 60_000
    : Infinity;
  const due = turn && !turn.paused_at && minutesToEnd < 1440;
  const alerts = [
    {
      label: "Приказы ждут рассмотрения",
      count: submittedOrders,
      href: "/manage?queueType=order&queueStatus=SUBMITTED#queue",
    },
    {
      label: "Приказы на рассмотрении",
      count: reviewedOrders,
      href: "/manage?queueType=order&queueStatus=REVIEW#queue",
    },
    {
      label: "Отчёты ожидают ознакомления",
      count: unread ?? 0,
      href: "/manage/reports?status=unreviewed&turn=all",
    },
    {
      label: "Отчёты с отметкой «Требует внимания»",
      count: queue.counts.attention ?? 0,
      href: "/manage?queueType=report&queueStatus=attention#queue",
    },
    {
      label: "Государства с задолженностью",
      count: reporting?.overdue ?? 0,
      href: "/manage/reports?status=overdue",
    },
    {
      label: "Ожидают активации",
      count: states?.pending ?? 0,
      href: "/manage/states?status=DRAFT",
    },
  ].filter(({ count }) => count > 0);
  return (
    <section className="admin-dashboard">
      {audit && <LegacyAuditLink />}
      <div className="admin-work">
        <h1>Административный центр</h1>
        <MetricStrip className="admin-campaign" label="Состояние кампании">
          <div>
            <dt>
              {allows(actor, "turns.manage") ? (
                <Link href="/manage/turns">Текущий игровой ход</Link>
              ) : (
                "Текущий игровой ход"
              )}
            </dt>
            <dd>{turn ? "Ход " + turn.number : "Нет активного хода"}</dd>
            {turn && (
              <OfficeCountdown
                end={turn.ends_at}
                paused={Boolean(turn.paused_at)}
              />
            )}
          </div>
          {states && (
            <div>
              <dt>
                <Link href="/manage/states?status=ACTIVE">
                  Действующие государства
                </Link>
              </dt>
              <dd>{states.active}</dd>
            </div>
          )}
          {canOrders && (
            <div>
              <dt>
                <Link href="/manage?queueType=order&queueStatus=SUBMITTED#queue">
                  Приказы ждут рассмотрения
                </Link>
              </dt>
              <dd>{submittedOrders}</dd>
              {reviewedOrders > 0 && (
                <span>На рассмотрении · {reviewedOrders}</span>
              )}
            </div>
          )}
          {reporting && (
            <>
              <div>
                <dt>
                  <Link href="/manage/reports?status=complete">
                    Сдали ход без задолженности
                  </Link>
                </dt>
                <dd>{reporting.complete}</dd>
              </div>
              <div>
                <dt>
                  <Link href="/manage/reports?status=overdue">
                    Государства с задолженностью
                  </Link>
                </dt>
                <dd>{reporting.overdue}</dd>
              </div>
            </>
          )}
        </MetricStrip>
        <WorkQueue queue={queue} />
        {playerCount !== null && (
          <p className="admin-secondary">
            <Link href="/manage/users?role=PLAYER">
              Зарегистрированные игроки
            </Link>{" "}
            · {playerCount}
          </p>
        )}
      </div>
      <aside className="admin-context" aria-label="Сводки и события">
        <section className="admin-panel">
          <h2>Требует внимания</h2>
          {alerts.length || due ? (
            <ul className="admin-alerts">
              {alerts.map(({ label, count, href }) => (
                <li key={href}>
                  <Link href={href}>{label}</Link>
                  <strong>{count}</strong>
                </li>
              ))}
              {due && (
                <li>
                  <Link
                    href={
                      allows(actor, "turns.manage")
                        ? "/manage/turns"
                        : "/states"
                    }
                  >
                    {minutesToEnd <= 0
                      ? "Ход ожидает смены"
                      : "Приближается окончание хода"}
                  </Link>
                </li>
              )}
            </ul>
          ) : (
            <p className="admin-empty">Открытых ситуаций нет.</p>
          )}
        </section>
        {audit && (
          <section className="admin-panel">
            <div className="admin-panel-title">
              <h2>Последние события</h2>
              <Link href="/manage/audit">Весь журнал →</Link>
            </div>
            {recent.length ? (
              <ol className="admin-recent">
                {recent.map((event) => (
                  <li key={event.id}>
                    <time
                      dateTime={event.created_at}
                      title={
                        formatTime.format(new Date(event.created_at)) + " UTC"
                      }
                    >
                      {formatTime.format(new Date(event.created_at))} UTC
                    </time>
                    <div>
                      <Link
                        href={
                          event.report_id
                            ? "/manage/review/" + event.report_id
                            : event.order_id
                              ? "/manage/orders/" + event.order_id
                              : "/manage/audit?action=" +
                                encodeURIComponent(event.action)
                        }
                      >
                        {auditEventName(event.action)}
                      </Link>
                      {event.state_name && (
                        <small>
                          {event.state_name}
                          {event.report_turn && " · Ход " + event.report_turn}
                        </small>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="admin-empty">Событий пока нет.</p>
            )}
          </section>
        )}
        {canReports && (
          <section className="admin-panel admin-reporting">
            <h2>Отчётность{turn ? " · Ход " + turn.number : ""}</h2>
            {!reporting ? (
              <p className="admin-empty">Нет активного хода.</p>
            ) : (
              <>
                {total > 0 ? (
                  <div aria-hidden="true" className="admin-report-bar">
                    {buckets
                      .filter((key) => reporting[key] > 0)
                      .map((key) => (
                        <span
                          key={key}
                          className={"office-color-" + key}
                          style={{ flexGrow: reporting[key] }}
                        />
                      ))}
                  </div>
                ) : (
                  <p className="admin-empty">
                    Действующих государств пока нет.
                  </p>
                )}
                <ul aria-label="Состояние отчётности действующих государств">
                  {buckets.map((key) => (
                    <li key={key}>
                      <Link href={"/manage/reports?status=" + key}>
                        <i
                          aria-hidden="true"
                          className={"office-color-" + key}
                        />
                        {reportLabels[key]}
                      </Link>
                      <b>{reporting[key]}</b>
                    </li>
                  ))}
                </ul>
                <p className="admin-report-note">
                  Распределение действующих государств. При наличии долга
                  государство учтено в категории задолженности.
                </p>
              </>
            )}
          </section>
        )}
      </aside>
      {(query.state || query.states) && (
        <div className="admin-legacy">
          <LegacyOffice query={query} />
        </div>
      )}
    </section>
  );
}
