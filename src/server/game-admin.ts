import {
  allows,
  roles,
  type Account,
  type GameRole,
  type Permission,
} from "@/domain/accounts";
import { audit, loadAccount, requirePermission } from "./accounts";
import { db, rows, sql, transaction } from "./db";

export function canAssignRole(
  actor: Account,
  target: Pick<Account, "id" | "roles">,
  role: GameRole,
) {
  if (actor.id === target.id || !allows(actor, "roles.assign")) return false;
  if (actor.roles.includes("SUPERADMIN")) return true;
  const rank = Math.max(-1, ...actor.roles.map((item) => roles.indexOf(item)));
  return (
    roles.indexOf(role) < rank &&
    target.roles.every((item) => roles.indexOf(item) < rank)
  );
}

export async function listAccounts(
  actor: Account,
  filter: string,
  offset: number,
) {
  requirePermission(actor, "users.manage");
  return rows<Pick<Account, "id" | "handle" | "roles" | "created_at">>(
    db,
    sql`
    SELECT u.id,coalesce(u.login,u.email) AS handle,u.created_at,
      ARRAY(SELECT role_id FROM game_user_roles WHERE user_id=u.id ORDER BY role_id) AS roles
    FROM users u WHERE strpos(lower(coalesce(u.login,u.email)),${filter}) > 0 OR ${filter}=''
    ORDER BY handle,id LIMIT 41 OFFSET ${offset}`,
  );
}

export async function changeRole(
  actorId: string,
  userId: string,
  role: GameRole,
  grant: boolean,
) {
  await transaction(async (tx) => {
    await rows(
      tx,
      sql`SELECT id FROM users WHERE id IN (${actorId},${userId}) ORDER BY id FOR UPDATE`,
    );
    const actor = await loadAccount(actorId, tx);
    const target = await loadAccount(userId, tx);
    if (!actor || !target || !canAssignRole(actor, target, role))
      throw new Error("Доступ запрещён: назначение этой роли недоступно.");
    const result = await rows(
      tx,
      grant
        ? sql`INSERT INTO game_user_roles VALUES(${userId},${role}) ON CONFLICT DO NOTHING RETURNING role_id`
        : sql`DELETE FROM game_user_roles WHERE user_id=${userId} AND role_id=${role} RETURNING role_id`,
    );
    if (result.length) {
      // Mark the locked account row so stale concurrent transactions retry.
      await tx.execute(sql`UPDATE users SET name=name WHERE id=${userId}`);
      await audit(tx, actor.id, grant ? "role.grant" : "role.revoke", userId, {
        role,
      });
    }
  });
}

function requireRolePolicy(account: Account | null) {
  if (!account?.roles.includes("SUPERADMIN"))
    throw new Error("Доступ запрещён");
  requirePermission(account, "roles.manage");
}

export async function rolePolicies(actor: Account) {
  requireRolePolicy(actor);
  return rows<{ role_id: GameRole; permission_id: Permission }>(
    db,
    sql`SELECT role_id,permission_id FROM game_role_permissions ORDER BY role_id,permission_id`,
  );
}

export async function changeRolePolicy(
  actorId: string,
  role: GameRole,
  permission: Permission,
  grant: boolean,
) {
  if (role === "SUPERADMIN" || permission === "roles.manage")
    throw new Error("Доступ запрещён: полномочия ординария зарезервированы.");
  await transaction(async (tx) => {
    await rows(tx, sql`SELECT id FROM game_roles WHERE id=${role} FOR UPDATE`);
    const actor = await loadAccount(actorId, tx);
    requireRolePolicy(actor);
    const result = await rows(
      tx,
      grant
        ? sql`INSERT INTO game_role_permissions VALUES(${role},${permission}) ON CONFLICT DO NOTHING RETURNING permission_id`
        : sql`DELETE FROM game_role_permissions WHERE role_id=${role} AND permission_id=${permission} RETURNING permission_id`,
    );
    if (result.length)
      await audit(
        tx,
        actorId,
        grant ? "permission.grant" : "permission.revoke",
        role,
        { permission },
      );
  });
}

export async function recentAudit(actor: Account, offset: number) {
  requirePermission(actor, "audit.read");
  return rows<{
    id: string;
    actor: string;
    action: string;
    object_id: string;
    changes: object;
    created_at: Date;
  }>(
    db,
    sql`SELECT a.id,coalesce(u.login,u.email) AS actor,a.action,a.object_id,a.changes,a.created_at
      FROM game_audit a JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC,a.id LIMIT 41 OFFSET ${offset}`,
  );
}

export async function bootstrapOrdinary(handle: string) {
  await transaction(async (tx) => {
    // All bootstrap invocations contend on the same row. Its update invalidates stale snapshots.
    await tx.execute(
      sql`UPDATE game_roles SET rank=rank WHERE id='SUPERADMIN'`,
    );
    if (
      (
        await rows(
          tx,
          sql`SELECT 1 FROM game_user_roles WHERE role_id='SUPERADMIN' LIMIT 1`,
        )
      ).length
    )
      throw new Error("Ординарий уже назначен.");
    const [target] = await rows<{ id: string }>(
      tx,
      sql`SELECT id FROM users WHERE login=${handle} OR email=${handle}`,
    );
    if (!target) throw new Error("Аккаунт не найден.");
    await tx.execute(
      sql`INSERT INTO game_user_roles VALUES(${target.id},'SUPERADMIN')`,
    );
    await audit(tx, target.id, "role.bootstrap", target.id, {
      role: "SUPERADMIN",
      source: "operator CLI",
    });
  });
}
