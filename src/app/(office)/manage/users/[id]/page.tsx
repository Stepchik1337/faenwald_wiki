import { registryReturn } from "@/domain/registry-navigation";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auditEventName } from "@/domain/game-audit";
import { z } from "zod";
import {
  allows,
  permissionCatalog,
  permissions,
  protectedPermission,
} from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";
import {
  accountDetails,
  canAssignRole,
  listRoles,
  recentAudit,
} from "@/server/game-admin";
import {
  AccountStatusForm,
  PermissionAssignment,
  RoleAssignment,
} from "@/components/RbacForms";

export default async function UserCard({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ registryFrom?: string }>;
}) {
  const actor = await requirePageAccount();
  const { id } = await params;
  if (
    (!allows(actor, "users.read") && !allows(actor, "users.manage")) ||
    !z.uuid().safeParse(id).success
  )
    notFound();
  const info = await accountDetails(actor, id);
  if (!info) notFound();
  const { account, sources } = info;
  const [roles, log] = await Promise.all([
    listRoles(actor),
    allows(actor, "audit.read") ? recentAudit(actor, 0, { user: id }) : [],
  ]);
  const ordinary = actor.roles.includes("SUPERADMIN");
  const direct = sources
    .filter((s) => s.role === null)
    .map((s) => s.permission);
  const canStatus =
    actor.id !== id &&
    (ordinary ||
      (actor.roles.includes("ADMIN") &&
        account.roles.every((r) =>
          ["PLAYER", "EDITOR", "JUDGE"].includes(r),
        ))) &&
    allows(actor, account.suspended ? "users.reactivate" : "users.suspend");
  const choices = (grant: boolean) =>
    roles.filter(
      (r) =>
        canAssignRole(actor, account, r.id, grant) &&
        account.roles.includes(r.id) !== grant &&
        (ordinary ||
          r.permissions.every(
            (p) => !protectedPermission(p) && allows(actor, p),
          )),
    );
  return (
    <section className="game-office">
      <Link
        href={
          registryReturn((await searchParams).registryFrom, "/manage/users") ??
          "/manage/users"
        }
      >
        ← Пользователи
      </Link>
      <h1>{account.handle}</h1>
      <dl className="game-facts">
        <div>
          <dt>ID</dt>
          <dd>{id}</dd>
        </div>
        <div>
          <dt>Регистрация</dt>
          <dd>
            {new Date(account.created_at).toLocaleDateString("ru-RU", {
              timeZone: "UTC",
            })}
          </dd>
        </div>
        <div>
          <dt>Статус</dt>
          <dd>{account.suspended ? "Приостановлен" : "Активный"}</dd>
        </div>
      </dl>
      <section className="game-panel">
        <h2>Назначенные роли</h2>
        <p>
          {account.roles.map((r) => account.role_labels[r]).join(", ") ||
            "Роли не назначены."}
        </p>
        <RoleAssignment userId={id} choices={choices(true)} grant />
        <RoleAssignment userId={id} choices={choices(false)} grant={false} />
      </section>
      <section className="game-panel">
        <h2>Индивидуальные разрешения</h2>
        <ul className="game-links">
          {direct.map((p) => (
            <li key={p}>{permissionCatalog[p].name}</li>
          ))}
        </ul>
        {!direct.length && <p>Индивидуальные разрешения отсутствуют.</p>}
        {ordinary &&
          actor.id !== id &&
          allows(actor, "permissions.grant") &&
          allows(actor, "permissions.revoke") && (
            <PermissionAssignment
              userId={id}
              choices={permissions.filter((p) => !protectedPermission(p))}
              assigned={direct}
            />
          )}
      </section>
      <section className="game-panel">
        <h2>Эффективные разрешения</h2>
        {!account.permissions.length && <p>Действующих разрешений нет.</p>}
        <dl className="game-facts">
          {account.permissions.map((p) => (
            <div key={p}>
              <dt>{permissionCatalog[p].name}</dt>
              <dd>
                {sources
                  .filter((s) => s.permission === p)
                  .map((s) =>
                    s.role ? account.role_labels[s.role] : "Индивидуальное",
                  )
                  .join(", ")}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {(canStatus || allows(actor, "audit.read")) && (
        <section className="game-panel">
          <h2>Административные действия</h2>
          {canStatus && (
            <AccountStatusForm userId={id} suspended={account.suspended} />
          )}
          {allows(actor, "audit.read") && (
            <>
              <h3>История действий</h3>
              {!log.length && <p>Событий нет.</p>}
              <ul className="game-links">
                {log.slice(0, 40).map((e) => (
                  <li key={e.id}>
                    {auditEventName(e.action)} ·{" "}
                    {e.actor ?? "Без игрового логина"} ·{" "}
                    {new Date(e.created_at).toLocaleString("ru-RU", {
                      timeZone: "UTC",
                    })}{" "}
                    UTC
                  </li>
                ))}
              </ul>
              <Link href={"/manage?user=" + encodeURIComponent(id) + "#audit"}>
                Открыть журнал
              </Link>
            </>
          )}
        </section>
      )}
    </section>
  );
}
