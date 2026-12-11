import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  allows,
  canManagePlatform,
  permissions,
  roles,
  roleNames,
} from "@/domain/accounts";
import { stateStatusNames } from "@/domain/game-states";
import { requirePageAccount } from "@/server/auth";
import {
  canAssignRole,
  listAccounts,
  recentAudit,
  rolePolicies,
} from "@/server/game-admin";
import { listStates, readState, stateMembers } from "@/server/game-states";
import {
  MembershipForm,
  PermissionForm,
  RoleForm,
  StatusForm,
} from "@/components/GameAdminForms";
import {
  GameStateList,
  ListPages,
  pageNumber,
} from "@/components/GameStateList";

export default async function Manage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    users?: string;
    states?: string;
    audit?: string;
    state?: string;
  }>;
}) {
  const user = await requirePageAccount();
  if (!canManagePlatform(user)) notFound();
  const query = await searchParams;
  const filter =
    typeof query.q === "string"
      ? query.q.trim().toLowerCase().slice(0, 254)
      : "";
  const userPage = pageNumber(query.users);
  const statePage = pageNumber(query.states);
  const auditPage = pageNumber(query.audit);
  const flags = {
    users: allows(user, "users.manage"),
    assign: allows(user, "roles.assign"),
    audit: allows(user, "audit.read"),
    activate: allows(user, "state.activate"),
    archive: allows(user, "state.archive"),
    transfer: allows(user, "state.transfer"),
    members: allows(user, "state.members.manage"),
    policy: user.roles.includes("SUPERADMIN") && allows(user, "roles.manage"),
  };
  const stateControls =
    flags.activate || flags.archive || flags.transfer || flags.members;
  const [accounts, states, log, policies, selected] = await Promise.all([
    flags.users ? listAccounts(user, filter, (userPage - 1) * 40) : [],
    stateControls ? listStates(user, false, (statePage - 1) * 40) : [],
    flags.audit ? recentAudit(user, (auditPage - 1) * 40) : [],
    flags.policy ? rolePolicies(user) : [],
    stateControls && z.uuid().safeParse(query.state).success
      ? readState(query.state!, user)
      : null,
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
        {flags.users && <a href="#users">Пользователи</a>}
        {stateControls && <a href="#states">Государства</a>}
        {flags.policy && <a href="#permissions">Разрешения</a>}
        {flags.audit && <a href="#audit">Журнал действий</a>}
      </nav>
      {flags.users && (
        <section className="game-panel" id="users">
          <h2>Пользователи</h2>
          <form className="game-form" action="/manage">
            <label>
              Поиск по логину
              <input name="q" defaultValue={filter} maxLength={254} />
            </label>
            <button type="submit">Найти</button>
          </form>
          {!accounts.length && <p>Пользователи не найдены.</p>}
          <ul className="game-role-list">
            {accounts.slice(0, 40).map((account) => (
              <li key={account.id}>
                <strong>{account.handle}</strong>
                <p>
                  {account.roles.map((role) => roleNames[role]).join(", ") ||
                    "Роли не назначены"}
                </p>
                {flags.assign && (
                  <RoleForm
                    userId={account.id}
                    assigned={account.roles}
                    choices={roles.filter((role) =>
                      canAssignRole(user, account, role),
                    )}
                  />
                )}
              </li>
            ))}
          </ul>
          <ListPages
            page={userPage}
            hasNext={accounts.length > 40}
            href={(n) => href("users", n)}
          />
        </section>
      )}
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
      {flags.policy && (
        <section className="game-panel" id="permissions">
          <h2>Разрешения ролей</h2>
          <ul className="game-role-list">
            {roles
              .filter((role) => role !== "SUPERADMIN")
              .map((role) => {
                const assigned = policies
                  .filter((row) => row.role_id === role)
                  .map((row) => row.permission_id);
                return (
                  <li key={role}>
                    <details>
                      <summary>{roleNames[role]}</summary>
                      <p>{assigned.join(" · ") || "Разрешения не назначены"}</p>
                      <PermissionForm
                        role={role}
                        assigned={assigned}
                        permissions={permissions.filter(
                          (permission) => permission !== "roles.manage",
                        )}
                      />
                    </details>
                  </li>
                );
              })}
          </ul>
        </section>
      )}
      {flags.audit && (
        <section className="game-panel" id="audit">
          <h2>Журнал действий</h2>
          {!log.length && <p>Действий пока нет.</p>}
          <ul className="game-role-list">
            {log.slice(0, 40).map((event) => (
              <li key={event.id}>
                <strong>
                  {event.action} · {event.actor}
                </strong>
                <p>
                  {new Date(event.created_at).toLocaleString("ru-RU", {
                    timeZone: "UTC",
                  })}{" "}
                  UTC · {event.object_id}
                </p>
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
