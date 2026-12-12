import { RequestError } from "@/server/http";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  allows,
  protectedPermission,
  type Account,
  type GameRole,
  type Permission,
} from "@/domain/accounts";
import type { AuditMode } from "@/domain/game-audit";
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
function requireOrdinary(account: Account | null, permission: Permission) {
  if (!ordinary(account)) throw new RequestError(403, "Доступ запрещён");
  requirePermission(account, permission);
}
function requireUserRead(account: Account) {
  if (!allows(account, "users.manage") && !allows(account, "users.read"))
    throw new RequestError(403, "Доступ запрещён");
}

export function userRoleOptions(actor: Account) {
  requireUserRead(actor);
  return rows<{ id: string; label: string }>(
    db,
    sql`SELECT id,label FROM game_roles ORDER BY system DESC,rank,label,id`,
  );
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
      (SELECT json_group_array(role_id) FROM (SELECT role_id FROM game_user_roles WHERE user_id=u.id ORDER BY role_id)) AS roles,
      (SELECT json_group_object(gr.id,gr.label) FROM game_roles gr JOIN game_user_roles ur ON ur.role_id=gr.id WHERE ur.user_id=u.id) AS role_labels
    FROM users u WHERE (${filter}='' OR instr(lower(coalesce(u.login,u.email)),${filter}) > 0)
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
    const actor = await loadAccount(actorId, tx);
    const target = await loadAccount(userId, tx);
    if (!actor || !target || !canAssignRole(actor, target, role, grant))
      throw new RequestError(
        403,
        "Доступ запрещён: назначение этой роли недоступно.",
      );
    if (grant && target.suspended && role === "SUPERADMIN")
      throw new RequestError(400, "Сначала восстановите доступ к аккаунту.");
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
        throw new RequestError(
          403,
          "Доступ запрещён: роль содержит неделегируемые права.",
        );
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
    const actor = await loadAccount(actorId, tx);
    const target = await loadAccount(userId, tx);
    if (!actor || !target || !canManageTarget(actor, target))
      throw new RequestError(403, "Доступ запрещён");
    requirePermission(actor, suspended ? "users.suspend" : "users.reactivate");
    // A governing Ordinary can suspend only others, so at least that acting account remains active.
    if (target.suspended === suspended) return;
    await tx.execute(
      sql`UPDATE users SET suspended=${Number(suspended)},session_epoch=session_epoch+1 WHERE id=${userId}`,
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
    throw new RequestError(403, "Доступ запрещён");
  await transaction(async (tx) => {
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

function policyRevision(
  role: string,
  permissions: Permission[],
  members: string,
) {
  return createHash("sha256")
    .update(JSON.stringify([role, permissions, members]))
    .digest("hex");
}

const orderedMembers = sql`(SELECT json_group_array(user_id) FROM (
  SELECT user_id FROM game_user_roles WHERE role_id=r.id ORDER BY user_id
))`;
const orderedPermissions = sql`(SELECT json_group_array(permission_id) FROM (
  SELECT permission_id FROM game_role_permissions WHERE role_id=r.id ORDER BY permission_id
))`;

export async function listRoles(actor: Account, withRevision = false) {
  if (
    !allows(actor, "roles.read") &&
    !allows(actor, "users.read") &&
    !allows(actor, "users.manage") &&
    !allows(actor, "permissions.read")
  )
    throw new RequestError(403, "Доступ запрещён");
  const roles = await rows<{
    id: string;
    label: string;
    description: string;
    system: boolean;
    members: number;
    member_ids: string | null;
    permissions: Permission[];
  }>(
    db,
    sql`
    SELECT r.id,r.label,r.description,r.system,
      (SELECT count(*) FROM game_user_roles WHERE role_id=r.id) AS members,
      ${orderedPermissions} AS permissions,
      ${withRevision ? orderedMembers : sql`NULL`} AS member_ids
    FROM game_roles r ORDER BY r.system DESC,r.rank,r.label,r.id`,
  );
  return roles.map(({ member_ids, ...role }) => ({
    ...role,
    revision:
      member_ids === null
        ? null
        : policyRevision(role.id, role.permissions, member_ids),
  }));
}

export async function manageRole(
  actorId: string,
  action: "create" | "edit" | "delete",
  id: string | undefined,
  raw?: unknown,
) {
  const data = action === "delete" ? null : roleDetailsSchema.parse(raw);
  return transaction(async (tx) => {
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
        sql`INSERT INTO game_roles(id,label,rank,description,system) VALUES(${key},${data.label},(SELECT max(rank)+1 FROM game_roles),${data.description},0)`,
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
      throw new RequestError(403, "Доступ запрещён: системная роль защищена.");
    const { label, description } = existing;
    if (action === "edit" && data) {
      if (label === data.label && description === data.description) return;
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
        throw new RequestError(400, "Сначала отзовите роль у пользователей.");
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

async function updateRolePermissions(
  tx: Executor,
  actorId: string,
  role: GameRole,
  added: Permission[],
  removed: Permission[],
) {
  if (role === "SUPERADMIN" || [...added, ...removed].some(protectedPermission))
    throw new RequestError(
      403,
      "Доступ запрещён: полномочия ординария зарезервированы.",
    );
  const granted = added.length
    ? await rows<{ permission_id: Permission }>(
        tx,
        sql`INSERT INTO game_role_permissions
      SELECT ${role}, value FROM json_each(${JSON.stringify(added)})
      WHERE true ON CONFLICT DO NOTHING RETURNING permission_id`,
      )
    : [];
  const revoked = removed.length
    ? await rows<{ permission_id: Permission }>(
        tx,
        sql`DELETE FROM game_role_permissions WHERE role_id=${role}
      AND permission_id IN (SELECT value FROM json_each(${JSON.stringify(removed)}))
      RETURNING permission_id`,
      )
    : [];
  if (granted.length || revoked.length)
    await audit(tx, actorId, "permission.update", role, {
      added: granted.map(({ permission_id }) => permission_id),
      removed: revoked.map(({ permission_id }) => permission_id),
    });
}

export async function saveRolePolicy(
  actorId: string,
  role: GameRole,
  revision: string,
  desired: Permission[],
) {
  await transaction(async (tx) => {
    requireOrdinary(await loadAccount(actorId, tx), "roles.manage");
    const [current] = await rows<{
      permissions: Permission[];
      member_ids: string;
    }>(
      tx,
      sql`SELECT ${orderedPermissions} AS permissions, ${orderedMembers} AS member_ids
        FROM game_roles r WHERE r.id=${role}`,
    );
    if (
      !current ||
      revision !== policyRevision(role, current.permissions, current.member_ids)
    )
      throw new RequestError(
        409,
        "Конфликт: состав роли или разрешения изменились. Обновите страницу.",
      );
    const before = new Set(current.permissions);
    const after = new Set(desired);
    await updateRolePermissions(
      tx,
      actorId,
      role,
      [...after].filter((permission) => !before.has(permission)),
      [...before].filter((permission) => !after.has(permission)),
    );
  });
}

export async function changeRolePolicy(
  actorId: string,
  role: GameRole,
  permission: Permission,
  grant: boolean,
  expectedMembers?: number,
) {
  await transaction(async (tx) => {
    requireOrdinary(await loadAccount(actorId, tx), "roles.manage");
    const [row] = await rows<{ members: number }>(
      tx,
      sql`SELECT count(*) AS members FROM game_user_roles WHERE role_id=${role}`,
    );
    if (expectedMembers !== undefined && row.members !== expectedMembers)
      throw new RequestError(
        409,
        "Конфликт: число пользователей изменилось. Обновите страницу.",
      );
    await updateRolePermissions(
      tx,
      actorId,
      role,
      grant ? [permission] : [],
      grant ? [] : [permission],
    );
  });
}

export async function auditUsers(
  actor: Account,
  search = "",
  selected?: string,
) {
  requirePermission(actor, "audit.read");
  return rows<{ id: string; login: string | null }>(
    db,
    sql`SELECT id, login FROM users WHERE
      (login IS NOT NULL AND instr(login, ${search}) > 0) OR id=${selected ?? null}
      ORDER BY id=${selected ?? null} DESC, login COLLATE NOCASE,id LIMIT 51`,
  );
}

export async function auditStates(actor: Account, selected?: string) {
  requirePermission(actor, "audit.read");
  return rows<{ id: string; name: string }>(
    db,
    sql`SELECT id,name FROM game_states s
    WHERE (s.status='ACTIVE' OR ${Number(allows(actor, "state.read.all"))}=1
      OR (${Number(allows(actor, "state.read.own"))}=1 AND EXISTS(
        SELECT 1 FROM game_state_members m WHERE m.state_id=s.id AND m.user_id=${actor.id}
      ))) ORDER BY (s.id=${selected ?? null}) DESC,name,id LIMIT 101`,
  );
}

export async function recentAudit(
  actor: Account,
  offset: number,
  filter: {
    user?: string;
    mode?: AuditMode;
    source?: "system" | "user";
    action?: string;
    date?: string;
    since?: string;
    until?: string;
    turn?: number;
    state?: string;
  } = {},
  limit = 41,
) {
  requirePermission(actor, "audit.read");
  const user = filter.user;
  const actorMatch = sql`a.actor_id=${user}`;
  const effectEvent = sql`a.action LIKE 'effect.%'`;
  const effectAccess = Number(allows(actor, "effects.read.all"));
  const orderEvent = sql`a.action LIKE 'order.%'`;
  const orderAccess = Number(allows(actor, "orders.read.all"));
  const reviewEvent = sql`a.action IN ('report.review','report.review.update')`;
  const reportEvent = sql`a.action IN ('report.create','report.submit','report.review','report.review.update')`;
  const canReview = Number(
    allows(actor, "reports.read.all") && allows(actor, "reports.review"),
  );
  const directTarget = sql`a.action IN (
    'role.grant','role.revoke','role.bootstrap','account.suspend','account.reactivate',
    'user.permission.grant','user.permission.revoke'
  )`;
  const targetMatch = sql`(
    (a.object_id=${user} AND ${directTarget})
    OR json_extract(a.changes,'$.userId')=${user}
    OR json_extract(a.changes,'$.formerOwner')=${user}
    OR json_extract(a.changes,'$.ownerId')=${user}
  )`;
  const userMatch = !user
    ? sql`true`
    : filter.mode === "actor"
      ? actorMatch
      : filter.mode === "target"
        ? targetMatch
        : sql`(${actorMatch} OR ${targetMatch})`;
  const through = filter.until ?? filter.date;
  const nextDay = through
    ? new Date(Date.parse(through) + 86_400_000).toISOString().slice(0, 10)
    : undefined;
  const from = filter.since ?? filter.date;
  return rows<{
    id: string;
    actor: string | null;
    actor_id: string | null;
    action: string;
    object_id: string;
    state_name: string | null;
    target_id: string | null;
    target_login: string | null;
    report_turn_id: string | null;
    report_turn: number | null;
    report_id: string | null;
    order_id: string | null;
    changes: object;
    created_at: string;
  }>(
    db,
    sql`
    SELECT a.id,u.login AS actor,a.actor_id,a.action,a.object_id,a.changes,a.created_at,s.name AS state_name,
      target.id AS target_id,target.login AS target_login,
      CASE WHEN r.id IS NOT NULL THEN r.turn_id END AS report_turn_id,
      CASE WHEN r.id IS NOT NULL THEN rt.number END AS report_turn,
      CASE WHEN ${canReview}=1 THEN r.id END AS report_id,
      CASE WHEN ${orderEvent} AND ${orderAccess}=1 THEN o.id END AS order_id
    FROM game_audit_events a LEFT JOIN users u ON u.id=a.actor_id
    LEFT JOIN users target ON target.id=CASE WHEN ${directTarget} THEN a.object_id
      ELSE coalesce(json_extract(a.changes,'$.userId'), json_extract(a.changes,'$.ownerId'))
    END
    LEFT JOIN game_states s ON s.id=a.object_id
      AND (${orderEvent} OR ${effectEvent} OR a.action IN ('state.create','state.edit','state.status','state.member.grant','state.member.revoke','state.member.transfer','economy.edit','report.create','report.submit','report.review','report.review.update'))
      AND ((${orderEvent} AND ${orderAccess}=1) OR (${effectEvent} AND ${effectAccess}=1) OR s.status='ACTIVE' OR ${Number(allows(actor, "state.read.all"))}=1
        OR (${Number(allows(actor, "state.read.own"))}=1 AND EXISTS(
          SELECT 1 FROM game_state_members m WHERE m.state_id=s.id AND m.user_id=${actor.id}
        )))
    LEFT JOIN game_reports r ON r.id=json_extract(a.changes,'$.reportId')
      AND ${reportEvent} AND r.state_id=s.id
      AND (${Number(allows(actor, "reports.read.all"))}=1
        OR (${Number(allows(actor, "reports.read.own"))}=1 AND EXISTS(
          SELECT 1 FROM game_state_members m WHERE m.state_id=s.id AND m.user_id=${actor.id}
        )))
    LEFT JOIN game_turns rt ON rt.id=r.turn_id
    LEFT JOIN game_turns at ON a.action LIKE 'turn.%' AND at.id=a.object_id
    LEFT JOIN game_orders o ON ${orderEvent} AND ${orderAccess}=1 AND o.id=json_extract(a.changes,'$.orderId')
    LEFT JOIN game_turns ot ON ${orderEvent} AND ot.id=json_extract(a.changes,'$.turnId')
    WHERE ${userMatch}
      AND (NOT ${orderEvent} OR ${orderAccess}=1)
      AND (NOT ${effectEvent} OR ${effectAccess}=1)
      AND (NOT ${reportEvent} OR (r.id IS NOT NULL AND (NOT ${reviewEvent} OR ${canReview}=1)))
      AND ${filter.state ? sql`s.id=${filter.state}` : sql`1`}
      AND ${filter.turn ? sql`coalesce(rt.number,at.number,ot.number,CASE WHEN ${effectEvent} THEN json_extract(a.changes,'$.turn') END)=${filter.turn}` : sql`1`}
      AND ${filter.source === "system" ? sql`a.actor_id IS NULL` : filter.source === "user" ? sql`a.actor_id IS NOT NULL` : sql`true`}
      AND ${filter.action ? sql`a.action=${filter.action}` : sql`true`}
      AND ${from ? sql`a.created_at >= ${from}` : sql`1`}
      AND ${nextDay ? sql`a.created_at < ${nextDay}` : sql`1`}
    ORDER BY a.created_at DESC,a.id LIMIT ${limit} OFFSET ${offset}`,
  );
}

export async function bootstrapOrdinary(handle: string) {
  await transaction(async (tx) => {
    if (
      (
        await rows(
          tx,
          sql`SELECT 1 FROM game_user_roles WHERE role_id='SUPERADMIN' LIMIT 1`,
        )
      ).length
    )
      throw new RequestError(400, "Ординарий уже назначен.");
    const [target] = await rows<{ id: string }>(
      tx,
      sql`SELECT id FROM users WHERE NOT suspended AND (login=${handle} OR email=${handle})`,
    );
    if (!target) throw new RequestError(400, "Активный аккаунт не найден.");
    await tx.execute(
      sql`INSERT INTO game_user_roles VALUES(${target.id},'SUPERADMIN')`,
    );
    await audit(tx, target.id, "role.bootstrap", target.id, {
      role: "SUPERADMIN",
      source: "operator CLI",
    });
  });
}
