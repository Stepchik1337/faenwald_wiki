import { GameTurnBanner } from "@/components/GameTurnBanner";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { allows, canManagePlatform } from "@/domain/accounts";
import {
  auditEventName,
  auditEvents,
  auditModes,
  type AuditMode,
} from "@/domain/game-audit";
import { AuditUserFilter } from "@/components/AuditUserFilter";
import { stateStatusNames } from "@/domain/game-states";
import { requirePageAccount } from "@/server/auth";
import { auditUsers, recentAudit } from "@/server/game-admin";
import { listStates, readState, stateMembers } from "@/server/game-states";
import { MembershipForm, StatusForm } from "@/components/GameAdminForms";
import {
  GameStateList,
  ListPages,
  pageNumber,
} from "@/components/GameStateList";

export default async function Manage({
  searchParams,
}: {
  searchParams: Promise<{
    user?: string;
    action?: string;
    mode?: string;
    date?: string;
    states?: string;
    audit?: string;
    source?: string;
    state?: string;
  }>;
}) {
  const user = await requirePageAccount();
  if (!canManagePlatform(user)) notFound();
  const query = await searchParams;
  const value = (raw?: string) =>
    typeof raw === "string" ? raw.trim().toLowerCase().slice(0, 100) : "";
  const day = value(query.date);
  const parsedDay = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
  const action = value(query.action);
  const source = value(query.source);
  const mode = value(query.mode);
  const filter = {
    user: z.uuid().safeParse(query.user).success
      ? query.user!.toLowerCase()
      : undefined,
    mode: Object.hasOwn(auditModes, mode)
      ? (mode as AuditMode)
      : ("all" as const),
    source:
      source === "system"
        ? ("system" as const)
        : source === "user"
          ? ("user" as const)
          : undefined,
    action: Object.hasOwn(auditEvents, action) ? action : undefined,
    date:
      Number.isFinite(parsedDay) &&
      new Date(parsedDay).toISOString().slice(0, 10) === day
        ? day
        : undefined,
  };
  const statePage = pageNumber(query.states);
  const auditPage = pageNumber(query.audit);
  const flags = {
    users: allows(user, "users.read") || allows(user, "users.manage"),
    audit: allows(user, "audit.read"),
    activate: allows(user, "state.activate"),
    archive: allows(user, "state.archive"),
    transfer: allows(user, "state.transfer"),
    members: allows(user, "state.members.manage"),
    policy: allows(user, "roles.read") || allows(user, "permissions.read"),
  };
  const stateControls =
    flags.activate || flags.archive || flags.transfer || flags.members;
  const [states, log, selected, auditChoices] = await Promise.all([
    stateControls ? listStates(user, false, (statePage - 1) * 40) : [],
    flags.audit ? recentAudit(user, (auditPage - 1) * 40, filter) : [],
    stateControls && z.uuid().safeParse(query.state).success
      ? readState(query.state!, user)
      : null,
    flags.audit ? auditUsers(user, "", filter.user) : [],
  ]);
  const members =
    selected && (flags.members || flags.transfer)
      ? await stateMembers(user, selected.state.id)
      : [];
  function href(key: string, value: number) {
    const current = new URLSearchParams(
      Object.entries(query).filter(
        (pair): pair is [string, string] => typeof pair[1] === "string",
      ),
    );
    current.set(key, String(value));
    return "/manage?" + current + "#" + key;
  }
  return (
    <section className="game-office">
      <h1>Управление</h1>
      <nav className="game-actions" aria-label="Инструменты управления">
        {flags.users && <Link href="/manage/users">Пользователи</Link>}
        {stateControls && <a href="#states">Государства</a>}
        {flags.policy && <Link href="/manage/roles">Роли и разрешения</Link>}
        {allows(user, "turns.manage") && (
          <Link href="/manage/turns">Игровое время</Link>
        )}
        {allows(user, "reports.read.all") && allows(user, "reports.review") && (
          <Link href="/manage/reports">Отчётность государств</Link>
        )}
        {flags.audit && <a href="#audit">Журнал действий</a>}
      </nav>
      {stateControls && (
        <section className="game-panel" id="states">
          <h2>Государства</h2>
          <GameStateList states={states.slice(0, 40)} manage />
          <ListPages
            page={statePage}
            hasNext={states.length > 40}
            href={(n) => href("states", n)}
          />
          {selected && (
            <div id="state-controls" className="game-panel">
              <h3>
                <Link href={"/states/" + selected.state.id}>
                  {selected.state.name}
                </Link>
              </h3>
              <p>{stateStatusNames[selected.state.status]}</p>
              <GameTurnBanner />
              {flags.activate && selected.state.status === "DRAFT" && (
                <StatusForm id={selected.state.id} status="ACTIVE" />
              )}
              {flags.archive && selected.state.status !== "ARCHIVED" && (
                <StatusForm id={selected.state.id} status="ARCHIVED" />
              )}
              {(flags.transfer || flags.members) && (
                <MembershipForm
                  id={selected.state.id}
                  members={members}
                  actions={[
                    ...(flags.members ? (["grant", "revoke"] as const) : []),
                    ...(flags.transfer ? (["transfer"] as const) : []),
                  ]}
                />
              )}
            </div>
          )}
        </section>
      )}
      {flags.audit && (
        <section className="game-panel" id="audit">
          <h2>Журнал действий</h2>
          <form action="/manage#audit" className="game-actions">
            {typeof query.states === "string" && (
              <input type="hidden" name="states" value={query.states} />
            )}
            {typeof query.state === "string" && (
              <input type="hidden" name="state" value={query.state} />
            )}
            <AuditUserFilter
              key={filter.user ?? ""}
              initial={auditChoices}
              selected={filter.user ?? ""}
            />
            <label>
              Связь с пользователем
              <select name="mode" defaultValue={filter.mode}>
                {Object.entries(auditModes).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Инициатор
              <select name="source" defaultValue={filter.source ?? ""}>
                <option value="">Все</option>
                <option value="user">Пользователь</option>
                <option value="system">Система</option>
              </select>
            </label>
            <label>
              Тип события
              <select name="action" defaultValue={filter.action ?? ""}>
                <option value="">Все события</option>
                {Object.entries(auditEvents).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Дата (UTC)
              <input type="date" name="date" defaultValue={filter.date} />
            </label>
            <button type="submit">Найти</button>
            <Link
              href={
                "/manage?" +
                new URLSearchParams([
                  ...(typeof query.states === "string"
                    ? [["states", query.states]]
                    : []),
                  ...(typeof query.state === "string"
                    ? [["state", query.state]]
                    : []),
                ]) +
                "#audit"
              }
            >
              Сбросить фильтры
            </Link>
          </form>
          {!log.length && <p>Действий пока нет.</p>}
          <ul className="game-role-list">
            {log.slice(0, 40).map((event) => (
              <li key={event.id}>
                <strong>
                  {auditEventName(event.action)} ·{" "}
                  {!event.actor_id ? (
                    "Система"
                  ) : flags.users ? (
                    <Link href={"/manage/users/" + event.actor_id}>
                      {event.actor ?? "Без игрового логина"}
                    </Link>
                  ) : (
                    (event.actor ?? "Без игрового логина")
                  )}
                </strong>
                <p>
                  {new Date(event.created_at).toLocaleString("ru-RU", {
                    timeZone: "UTC",
                  })}{" "}
                  UTC ·{" "}
                  {event.state_name ? (
                    <Link href={"/states/" + event.object_id}>
                      {event.state_name}
                    </Link>
                  ) : event.target_id ? (
                    flags.users ? (
                      <Link href={"/manage/users/" + event.target_id}>
                        {event.target_login ?? "Без игрового логина"}
                      </Link>
                    ) : (
                      (event.target_login ?? "Без игрового логина")
                    )
                  ) : (
                    event.object_id
                  )}
                </p>
                {event.report_turn_id && (
                  <Link
                    href={`/states/${event.object_id}/reports/${event.report_turn_id}`}
                  >
                    Отчёт за ход {event.report_turn}
                  </Link>
                )}
                <details>
                  <summary>Изменения</summary>
                  <p className="game-description">
                    {JSON.stringify(event.changes, null, 2)}
                  </p>
                </details>
              </li>
            ))}
          </ul>
          <ListPages
            page={auditPage}
            hasNext={log.length > 40}
            href={(n) => href("audit", n)}
          />
        </section>
      )}
    </section>
  );
}
