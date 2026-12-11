import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  allows,
  protectedPermission,
  type Account,
  type GameRole,
  type Permission,
} from "@/domain/accounts";
import { audit, loadAccount, requirePermission } from "./accounts";
import { db, rows, sql, transaction, type Executor } from "./db";

const delegatedRoles = ["PLAYER", "EDITOR", "JUDGE"];
const ordinary = (account: Account | null) =>
  Boolean(
    account && !account.suspended && account.roles.includes("SUPERADMIN"),
  );

function canManageTarget(
  actor: Account,
  target: Pick<Account, "id" | "roles">,
) {
  return (
    actor.id !== target.id &&
    (ordinary(actor) ||
      (actor.roles.includes("ADMIN") &&
        target.roles.every((role) => delegatedRoles.includes(role))))
  );
}
export function canAssignRole(
  actor: Account,
  target: Pick<Account, "id" | "roles">,
  role: GameRole,
  grant = true,
) {
  return (
    allows(actor, grant ? "roles.assign" : "roles.revoke") &&
    canManageTarget(actor, target) &&
    (ordinary(actor) || delegatedRoles.includes(role))
  );
}

// Serialize RBAC writes, including bootstrap and changes to other Ordinaries.
async function governanceLock(tx: Executor) {
  await tx.execute(sql`UPDATE game_roles SET rank=rank WHERE id='SUPERADMIN'`);
}
function requireOrdinary(account: Account | null, permission: Permission) {
  if (!ordinary(account)) throw new Error("Доступ запрещён");
  requirePermission(account, permission);
}
function requireUserRead(account: Account) {
  if (!allows(account, "users.manage") && !allows(account, "users.read"))
    throw new Error("Доступ запрещён");
}

export async function listAccounts(
  actor: Account,
  filter: string,
  offset: number,
  options: { role?: string; status?: string; sort?: string } = {},
) {
  requireUserRead(actor);
  const order =
    options.sort === "newest" ? sql`u.created_at DESC,u.id` : sql`handle,u.id`;
  return rows<
    Pick<
      Account,
      "id" | "handle" | "roles" | "role_labels" | "created_at" | "suspended"
    >
  >(
    db,
    sql`
    SELECT u.id,coalesce(u.login,u.email) AS handle,u.created_at,u.suspended,
      ARRAY(SELECT role_id FROM game_user_roles WHERE user_id=u.id ORDER BY role_id) AS roles,
      COALESCE((SELECT jsonb_object_agg(gr.id,gr.label) FROM game_roles gr JOIN game_user_roles ur ON ur.role_id=gr.id WHERE ur.user_id=u.id),'{}'::jsonb) AS role_labels
    FROM users u WHERE (${filter}='' OR strpos(lower(coalesce(u.login,u.email)),${filter}) > 0)
      AND ${options.status === "active" ? sql`NOT u.suspended` : options.status === "suspended" ? sql`u.suspended` : sql`true`}
      AND ${options.role ? sql`EXISTS(SELECT 1 FROM game_user_roles WHERE user_id=u.id AND role_id=${options.role})` : sql`true`}
    ORDER BY ${order} LIMIT 41 OFFSET ${offset}`,
  );
}

export async function accountDetails(actor: Account, id: string) {
  requireUserRead(actor);
  const account = await loadAccount(id);
  if (!account) return null;
  const sources = await rows<{ permission: Permission; role: string | null }>(
    db,
    sql`
    SELECT rp.permission_id AS permission, ur.role_id AS role FROM game_user_roles ur
    JOIN game_role_permissions rp ON rp.role_id=ur.role_id WHERE ur.user_id=${id}
    UNION SELECT permission_id,NULL FROM game_user_permissions WHERE user_id=${id} AND scope='GLOBAL' AND scope_id=''
    ORDER BY permission,role`,
  );
  return { account, sources };
}

export async function changeRole(
  actorId: string,
  userId: string,
  role: GameRole,
  grant: boolean,
) {
  await transaction(async (tx) => {
    await governanceLock(tx);
    const actor = await loadAccount(actorId, tx);
    const target = await loadAccount(userId, tx);
    if (!actor || !target || !canAssignRole(actor, target, role, grant))
      throw new Error("Доступ запрещён: назначение этой роли недоступно.");
    if (grant && target.suspended && role === "SUPERADMIN")
      throw new Error("Сначала восстановите доступ к аккаунту.");
    if (!ordinary(actor)) {
      const grants = await rows<{ permission_id: Permission }>(
        tx,
        sql`SELECT permission_id FROM game_role_permissions WHERE role_id=${role}`,
      );
      if (
        grants.some(
          ({ permission_id }) =>
            protectedPermission(permission_id) || !allows(actor, permission_id),
        )
      )
        throw new Error("Доступ запрещён: роль содержит неделегируемые права.");
    }
    const result = await rows(
      tx,
      grant
        ? sql`INSERT INTO game_user_roles VALUES(${userId},${role}) ON CONFLICT DO NOTHING RETURNING role_id`
        : sql`DELETE FROM game_user_roles WHERE user_id=${userId} AND role_id=${role} RETURNING role_id`,
    );
    if (result.length)
      await audit(tx, actorId, grant ? "role.grant" : "role.revoke", userId, {
        role,
        before: !grant,
        after: grant,
      });
  });
}

export async function setSuspended(
  actorId: string,
  userId: string,
  suspended: boolean,
) {
  await transaction(async (tx) => {
    await governanceLock(tx);
    const actor = await loadAccount(actorId, tx);
    const target = await loadAccount(userId, tx);
    if (!actor || !target || !canManageTarget(actor, target))
      throw new Error("Доступ запрещён");
    requirePermission(actor, suspended ? "users.suspend" : "users.reactivate");
    // A governing Ordinary can suspend only others, so at least that acting account remains active.
    if (target.suspended === suspended) return;
    await tx.execute(
      sql`UPDATE users SET suspended=${suspended},session_epoch=session_epoch+1 WHERE id=${userId}`,
    );
    await audit(
      tx,
      actorId,
      suspended ? "account.suspend" : "account.reactivate",
      userId,
      { before: target.suspended, after: suspended },
    );
  });
}

export async function changeUserPermission(
  actorId: string,
  userId: string,
  permission: Permission,
  grant: boolean,
) {
  if (protectedPermission(permission) || actorId === userId)
    throw new Error("Доступ запрещён");
  await transaction(async (tx) => {
    await governanceLock(tx);
    requireOrdinary(
      await loadAccount(actorId, tx),
      grant ? "permissions.grant" : "permissions.revoke",
    );
    const result = await rows(
      tx,
      grant
        ? sql`INSERT INTO game_user_permissions(user_id,permission_id) VALUES(${userId},${permission}) ON CONFLICT DO NOTHING RETURNING permission_id`
        : sql`DELETE FROM game_user_permissions WHERE user_id=${userId} AND permission_id=${permission} AND scope='GLOBAL' AND scope_id='' RETURNING permission_id`,
    );
    if (result.length)
      await audit(
        tx,
        actorId,
        grant ? "user.permission.grant" : "user.permission.revoke",
        userId,
        { permission, before: !grant, after: grant },
      );
  });
}

export const roleDetailsSchema = z.strictObject({
  label: z.string().trim().min(2).max(64),
  description: z.string().trim().max(400),
});

export async function listRoles(actor: Account) {
  if (
    !allows(actor, "roles.read") &&
    !allows(actor, "users.read") &&
    !allows(actor, "users.manage") &&
    !allows(actor, "permissions.read")
  )
    throw new Error("Доступ запрещён");
  return rows<{
    id: string;
    label: string;
    description: string;
    system: boolean;
    members: number;
    permissions: Permission[];
  }>(
    db,
    sql`
    SELECT r.id,r.label,r.description,r.system,
      (SELECT count(*)::int FROM game_user_roles WHERE role_id=r.id) AS members,
      ARRAY(SELECT permission_id FROM game_role_permissions WHERE role_id=r.id ORDER BY permission_id) AS permissions
    FROM game_roles r ORDER BY r.system DESC,r.rank,r.label,r.id`,
  );
}

export async function manageRole(
  actorId: string,
  action: "create" | "edit" | "delete",
  id: string | undefined,
  raw?: unknown,
) {
  const data = action === "delete" ? null : roleDetailsSchema.parse(raw);
  return transaction(async (tx) => {
    await governanceLock(tx);
    requireOrdinary(
      await loadAccount(actorId, tx),
      action === "create"
        ? "roles.create"
        : action === "edit"
          ? "roles.edit"
          : "roles.delete",
    );
    if (action === "create" && data) {
      const key = "CUSTOM_" + randomUUID().replaceAll("-", "");
      await tx.execute(
        sql`INSERT INTO game_roles(id,label,rank,description,system) VALUES(${key},${data.label},0,${data.description},false)`,
      );
      await audit(tx, actorId, "role.create", key, { after: data });
      return key;
    }
    const [existing] = await rows<{
      label: string;
      description: string;
      system: boolean;
    }>(tx, sql`SELECT label,description,system FROM game_roles WHERE id=${id}`);
    if (!existing || existing.system)
      throw new Error("Доступ запрещён: системная роль защищена.");
    const { label, description } = existing;
    if (action === "edit" && data) {
      await tx.execute(
        sql`UPDATE game_roles SET label=${data.label},description=${data.description} WHERE id=${id}`,
      );
      await audit(tx, actorId, "role.edit", id!, {
        before: { label, description },
        after: data,
      });
    } else {
      if (
        (
          await rows(
            tx,
            sql`SELECT 1 FROM game_user_roles WHERE role_id=${id} LIMIT 1`,
          )
        ).length
      )
        throw new Error("Сначала отзовите роль у пользователей.");
      await tx.execute(sql`DELETE FROM game_roles WHERE id=${id}`);
      await audit(tx, actorId, "role.delete", id!, {
        before: { label, description },
      });
    }
  });
}

export async function rolePolicies(actor: Account) {
  requireOrdinary(actor, "roles.manage");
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
  expectedMembers?: number,
) {
  if (role === "SUPERADMIN" || protectedPermission(permission))
    throw new Error("Доступ запрещён: полномочия ординария зарезервированы.");
  await transaction(async (tx) => {
    await governanceLock(tx);
    requireOrdinary(await loadAccount(actorId, tx), "roles.manage");
    const [row] = await rows<{ members: number }>(
      tx,
      sql`SELECT count(*)::int AS members FROM game_user_roles WHERE role_id=${role}`,
    );
    if (expectedMembers !== undefined && row.members !== expectedMembers)
      throw new Error(
        "Конфликт: число пользователей изменилось. Обновите страницу.",
      );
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
        { permission, before: !grant, after: grant },
      );
  });
}

export async function recentAudit(
  actor: Account,
  offset: number,
  filter: {
    user?: string;
    action?: string;
    date?: string;
    object?: string;
  } = {},
) {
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
    sql`
    SELECT a.id,coalesce(u.login,u.email) AS actor,a.action,a.object_id,a.changes,a.created_at
    FROM game_audit a JOIN users u ON u.id=a.actor_id WHERE
      ${
        filter.user
          ? sql`(strpos(lower(coalesce(u.login,u.email)),${filter.user})>0
        OR EXISTS(SELECT 1 FROM users target WHERE target.id::text=a.object_id AND strpos(lower(coalesce(target.login,target.email)),${filter.user})>0))`
          : sql`true`
      }
      AND ${filter.action ? sql`strpos(lower(a.action),${filter.action})>0` : sql`true`}
      AND ${filter.date ? sql`(a.created_at AT TIME ZONE 'UTC')::date=${filter.date}::date` : sql`true`}
      AND ${filter.object ? sql`(a.object_id=${filter.object} OR a.actor_id::text=${filter.object})` : sql`true`}
    ORDER BY a.created_at DESC,a.id LIMIT 41 OFFSET ${offset}`,
  );
}

export async function bootstrapOrdinary(handle: string) {
  await transaction(async (tx) => {
    await governanceLock(tx);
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
      sql`SELECT id FROM users WHERE NOT suspended AND (login=${handle} OR email=${handle})`,
    );
    if (!target) throw new Error("Активный аккаунт не найден.");
    await tx.execute(
      sql`INSERT INTO game_user_roles VALUES(${target.id},'SUPERADMIN')`,
    );
    await audit(tx, target.id, "role.bootstrap", target.id, {
      role: "SUPERADMIN",
      source: "operator CLI",
    });
  });
}
