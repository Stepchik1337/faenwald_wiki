import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { DataTable, FilterBar, EmptyState } from "@/components/ui/Workspace";
import { type OfficeQuery } from "@/domain/administration";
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
import { auditUsers, auditStates, recentAudit } from "@/server/game-admin";
import { listStates, readState, stateMembers } from "@/server/game-states";
import { MembershipForm, StatusForm } from "@/components/GameAdminForms";
import {
  GameStateList,
  ListPages,
  pageNumber,
} from "@/components/GameStateList";

export async function LegacyOffice({
  query,
  auditOnly = false,
}: {
  query: OfficeQuery;
  auditOnly?: boolean;
}) {
  const user = await requirePageAccount();
  if (!canManagePlatform(user)) notFound();
  const value = (raw?: unknown) =>
    typeof raw === "string" ? raw.trim().toLowerCase().slice(0, 100) : "";
  function validDay(input: string) {
    return /^\d{4}-\d{2}-\d{2}$/.test(input) &&
      Number.isFinite(Date.parse(input)) &&
      new Date(input).toISOString().slice(0, 10) === input
      ? input
      : undefined;
  }
  const day = value(query.date);
  const parsedDay = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
  const action = value(query.action);
  const source = value(query.source);
  const mode = value(query.mode);
  const filter = {
    user: z.uuid().safeParse(query.user).success
      ? value(query.user)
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
    state: z.uuid().safeParse(query.stateFilter).success
      ? value(query.stateFilter)
      : undefined,
    turn:
      Number.isSafeInteger(Number(query.turn)) && Number(query.turn) > 0
        ? Number(query.turn)
        : undefined,
    until: validDay(value(query.until)),
    since: validDay(value(query.since)),
    date:
      Number.isFinite(parsedDay) &&
      new Date(parsedDay).toISOString().slice(0, 10) === day
        ? day
        : undefined,
  };
  const statePage = pageNumber(value(query.states));
  const auditPage = pageNumber(value(query.audit));
  const flags = {
    users: allows(user, "users.read") || allows(user, "users.manage"),
    audit: allows(user, "audit.read"),
    activate: allows(user, "state.activate"),
    archive: allows(user, "state.archive"),
    transfer: allows(user, "state.transfer"),
    members: allows(user, "state.members.manage"),
  };
  const stateControls =
    !auditOnly &&
    Boolean(query.state || query.states) &&
    (flags.activate || flags.archive || flags.transfer || flags.members);
  const base = auditOnly ? "/manage/audit" : "/manage";
  if (auditOnly && !flags.audit) notFound();
  const [states, log, selected, auditChoices, stateChoices] = await Promise.all(
    [
      stateControls ? listStates(user, false, (statePage - 1) * 40) : [],
      flags.audit ? recentAudit(user, (auditPage - 1) * 40, filter) : [],
      stateControls && z.uuid().safeParse(query.state).success
        ? readState(value(query.state), user)
        : null,
      flags.audit ? auditUsers(user, "", filter.user) : [],
      flags.audit ? auditStates(user, filter.state) : [],
    ],
  );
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
    return base + "?" + current + "#" + key;
  }
  return (
    <section className="game-office">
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
          <FilterBar
            action={base + "#audit"}
            account={user.id}
            key={href("audit", auditPage)}
            filters={{
              user: filter.user,
              mode: filter.user && filter.mode,
              source: filter.source,
              action: filter.action,
              stateFilter: filter.state,
              turn: filter.turn,
              date: filter.date,
              since: filter.since,
              until: filter.until,
            }}
            count={{ shown: Math.min(40, log.length), more: log.length > 40 }}
            extra={
              <>
                <label>
                  Инициатор
                  <select name="source" defaultValue={filter.source ?? ""}>
                    <option value="">Все</option>
                    <option value="user">Пользователь</option>
                    <option value="system">Система</option>
                  </select>
                </label>
                <label>
                  Государство
                  <select name="stateFilter" defaultValue={filter.state ?? ""}>
                    <option value="">Все государства</option>
                    {stateChoices.map((state) => (
                      <option key={state.id} value={state.id}>
                        {state.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Ход{" "}
                  <input
                    name="turn"
                    type="number"
                    min="1"
                    defaultValue={filter.turn}
                  />
                </label>
                <label>
                  Дата с{" "}
                  <input name="since" type="date" defaultValue={filter.since} />
                </label>
                <label>
                  Дата по{" "}
                  <input name="until" type="date" defaultValue={filter.until} />
                </label>
              </>
            }
          >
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
              Дата (UTC)
              <input type="date" name="date" defaultValue={filter.date} />
            </label>
            <div className="game-actions">
              <button type="submit">
                <ActionIcon name="search" />
                Найти
              </button>
              <Link
                href={
                  base +
                  "?" +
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
                <ActionIcon name="reset" />
                Сбросить фильтры
              </Link>
            </div>
          </FilterBar>
          {!log.length ? (
            <EmptyState>Действий пока нет.</EmptyState>
          ) : (
            <DataTable label="События журнала">
              <thead>
                <tr>
                  <th>Событие и инициатор</th>
                  <th>Время и объект</th>
                  <th>Сведения</th>
                </tr>
              </thead>
              <tbody>
                {log.slice(0, 40).map((event) => (
                  <tr key={event.id}>
                    <th scope="row">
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
                    </th>
                    <td>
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
                    </td>
                    <td>
                      {event.report_turn_id && (
                        <Link
                          href={
                            event.report_id
                              ? `/manage/review/${event.report_id}`
                              : `/states/${event.object_id}/reports/${event.report_turn_id}`
                          }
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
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
