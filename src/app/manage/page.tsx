import Link from "next/link";
import { notFound } from "next/navigation";
import { allows, canManagePlatform } from "@/domain/accounts";
import { reportLabels, type OfficeQuery } from "@/domain/administration";
import { requirePageAccount } from "@/server/auth";
import { readOfficeOverview } from "@/server/administration";
import { LegacyOffice } from "@/components/administration/LegacyOffice";
import { auditEventName } from "@/domain/game-audit";
import { recentAudit } from "@/server/game-admin";
import { OfficeCountdown } from "@/components/administration/OfficeCountdown";

export default async function ManagePage({
  searchParams,
}: {
  searchParams: Promise<OfficeQuery>;
}) {
  const actor = await requirePageAccount();
  if (!canManagePlatform(actor)) notFound();
  const query = await searchParams;
  const [office, recent] = await Promise.all([
    readOfficeOverview(actor.id),
    allows(actor, "audit.read") ? recentAudit(actor, 0, {}, 5) : [],
  ]);
  if (!office) notFound();
  const { states, playerCount, reporting, turn, unread, openDrafts } = office;
  const buckets = reporting
    ? (["complete", "draft", "new", "overdue", "outside"] as const)
    : [];
  const total = buckets.reduce((sum, key) => sum + (reporting?.[key] ?? 0), 0);
  const end = turn ? Date.parse(turn.ends_at) : 0;
  const due = turn && !turn.paused_at && end - Date.now() < 86400000;
  return (
    <section className="game-office office-page">
      <header className="office-masthead">
        <div>
          <p className="office-kicker">FAENWALD · Управление</p>
          <h1>Административный центр</h1>
        </div>
        {turn ? (
          <div className="office-clock">
            <strong>Ход {turn.number}</strong>
            <OfficeCountdown
              end={turn.ends_at}
              paused={Boolean(turn.paused_at)}
            />
            {allows(actor, "turns.manage") && (
              <Link href="/manage/turns">Календарь</Link>
            )}
          </div>
        ) : (
          <p>Кампания ещё не началась.</p>
        )}
      </header>
      <Link href="/states/analytics">Мировая статистика</Link>
      <div className="office-ledgers">
        <section>
          <h2>Состояние мира</h2>
          <dl className="office-tallies">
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
            {states?.pending !== null && states?.pending !== undefined && (
              <div>
                <dt>
                  <Link href="/manage/states?status=DRAFT">
                    Ожидают активации
                  </Link>
                </dt>
                <dd>{states.pending}</dd>
              </div>
            )}
            {playerCount !== null && (
              <div>
                <dt>
                  <Link href="/manage/users?role=PLAYER">
                    Зарегистрированные игроки
                  </Link>
                </dt>
                <dd>{playerCount}</dd>
              </div>
            )}
            {openDrafts !== null && (
              <div>
                <dt>
                  <Link href="/manage/reports?status=draft&turn=all">
                    Незавершённые отчёты
                  </Link>
                </dt>
                <dd>{openDrafts}</dd>
              </div>
            )}
            {reporting && (
              <>
                <div>
                  <dt>
                    <Link href="/manage/reports?status=complete">
                      Отчётность текущего хода сдана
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
          </dl>
          {reporting && (
            <section
              className="office-distribution"
              aria-label="Состояние отчётности действующих государств"
            >
              <h3>Отчётность действующих государств</h3>
              {total > 0 ? (
                <div aria-hidden="true" className="office-bar">
                  {buckets
                    .filter((key) => reporting[key] > 0)
                    .map((key) => (
                      <span
                        key={key}
                        className={`office-color-${key}`}
                        style={{ flexGrow: reporting[key] }}
                      />
                    ))}
                </div>
              ) : (
                <p>Действующих государств пока нет.</p>
              )}
              <ul>
                {buckets.map((key) => (
                  <li key={key}>
                    <Link href={`/manage/reports?status=${key}`}>
                      <i className={`office-color-${key}`} />
                      {reportLabels[key]} <b>{reporting[key]}</b>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
        <section>
          <h2>Требует внимания</h2>
          <ul className="office-alerts">
            {Boolean(states?.pending) && (
              <li>
                <Link href="/manage/states?status=DRAFT">
                  Государства ожидают активации · {states?.pending}
                </Link>
              </li>
            )}
            {Boolean(reporting?.overdue) && (
              <li>
                <Link href="/manage/reports?status=overdue">
                  Просроченная отчётность · {reporting?.overdue}
                </Link>
              </li>
            )}
            {Boolean(unread) && (
              <li>
                <Link href="/manage/reports?status=unreviewed&turn=all">
                  Отчёты ожидают ознакомления · {unread}
                </Link>
              </li>
            )}
            {due && (
              <li>
                <Link
                  href={
                    allows(actor, "turns.manage") ? "/manage/turns" : "/states"
                  }
                >
                  Приближается окончание хода
                </Link>
              </li>
            )}
            {recent.map((event) => (
              <li key={event.id}>
                <Link
                  href={
                    event.report_id
                      ? `/manage/review/${event.report_id}`
                      : "/manage/audit"
                  }
                >
                  {auditEventName(event.action)}
                  {event.state_name && ` · ${event.state_name}`}
                </Link>
                <small>
                  {new Date(event.created_at).toLocaleString("ru-RU", {
                    timeZone: "UTC",
                  })}{" "}
                  UTC
                </small>
              </li>
            ))}
          </ul>
          {!states?.pending &&
            !reporting?.overdue &&
            !unread &&
            !due &&
            !recent.length && <p className="muted">Открытых ситуаций нет.</p>}
        </section>
      </div>
      {(allows(actor, "audit.read") || query.state || query.states) && (
        <LegacyOffice query={query} />
      )}
    </section>
  );
}
