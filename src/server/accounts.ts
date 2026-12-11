import { RequestError } from "@/server/http";
import { randomUUID } from "node:crypto";
import { hash, compare } from "bcryptjs";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  allows,
  registrationSchema,
  type Account,
  type Permission,
} from "@/domain/accounts";
import type { AuditAction } from "@/domain/game-audit";
import { db, rows, sql, now, transaction, type Executor } from "./db";

// Constant comparison work for unknown logins. This is a hash of a fixed dummy string.
const dummyHash =
  "$2b$12$bz4RNulHwYEmc5QjMP4Bzeg3tqLM9QdCs.7YWLiEdPMOeeHTIZ7rK";

export function requestAddress(headers: { get(name: string): string | null }) {
  // The direct Cloudflare edge supplies this header. Local fixtures share one bucket.
  try {
    if (getCloudflareContext()) {
      const ip = headers.get("cf-connecting-ip");
      if (ip && /^[0-9a-f:.]{2,45}$/i.test(ip)) return ip;
    }
  } catch {
    // No Worker context.
  }
  return "local";
}

async function consume(key: string, limit: number) {
  const [attempt] = await rows<{ count: number }>(
    db,
    sql`
    INSERT INTO login_attempts(key,count,expires_at) VALUES(${key},1,(strftime('%Y-%m-%dT%H:%M:%f','now','+15 minutes') || '000Z'))
    ON CONFLICT(key) DO UPDATE SET
      count=CASE WHEN login_attempts.expires_at<=${now} THEN 1 ELSE min(login_attempts.count+1, 1000000) END,
      expires_at=CASE WHEN login_attempts.expires_at<=${now} THEN (strftime('%Y-%m-%dT%H:%M:%f','now','+15 minutes') || '000Z') ELSE login_attempts.expires_at END
    RETURNING count`,
  );
  if (attempt.count === 1) {
    await db.execute(sql`DELETE FROM login_attempts WHERE key IN
      (SELECT key FROM login_attempts WHERE expires_at < ${now} ORDER BY expires_at LIMIT 50)`);
  }
  return attempt.count <= limit;
}

export async function registerAccount(raw: unknown, address: string) {
  if (!(await consume("register:" + address, 12)))
    throw new RequestError(429, "Слишком много попыток. Повторите позже.");
  const { login, password } = registrationSchema.parse(raw);
  if ((await rows(db, sql`SELECT 1 FROM users WHERE login=${login}`)).length)
    throw new RequestError(409, "Логин уже занят.");
  const digest = await hash(password, 12);
  return transaction(async (tx) => {
    const id = randomUUID();
    const [inserted] = await rows<{ id: string }>(
      tx,
      sql`
      INSERT INTO users(id,login,name,password_hash) VALUES(${id},${login},${login},${digest})
      ON CONFLICT DO NOTHING RETURNING id`,
    );
    if (!inserted) throw new RequestError(409, "Логин уже занят.");
    await tx.execute(sql`INSERT INTO game_user_roles VALUES(${id},'PLAYER')`);
    return id;
  });
}

export async function verifyCredentials(
  identifier: string,
  password: string,
  address: string,
) {
  const login = identifier.trim().toLowerCase();
  if (!login || login.length > 254 || !password || password.length > 200)
    return null;
  if (!(await consume("login-ip:" + address, 60))) return null;
  if (!(await consume("login-id:" + login, 10))) return null;
  const [user] = await rows<{
    id: string;
    email: string | null;
    name: string;
    password_hash: string;
    suspended: boolean;
    session_epoch: number;
  }>(
    db,
    login.includes("@")
      ? sql`SELECT id,email,name,password_hash,suspended,session_epoch FROM users WHERE email=${login}`
      : sql`SELECT id,email,name,password_hash,suspended,session_epoch FROM users WHERE login=${login}`,
  );
  const valid = await compare(password, user?.password_hash ?? dummyHash);
  if (!user || !valid || user.suspended) return null;
  await db.execute(
    sql`DELETE FROM login_attempts WHERE key=${"login-id:" + login}`,
  );
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    sessionEpoch: user.session_epoch,
  };
}

export async function loadAccount(
  id: string,
  ex: Executor = db,
): Promise<Account | null> {
  const [account] = await rows<Account>(
    ex,
    sql`
    SELECT u.id,coalesce(u.login,u.email) AS handle,u.name,u.created_at,u.suspended,u.session_epoch,
      (SELECT json_group_array(role_id) FROM (
        SELECT role_id FROM game_user_roles WHERE user_id=u.id ORDER BY role_id
      )) AS roles,
      (SELECT json_group_object(gr.id,gr.label) FROM game_roles gr JOIN game_user_roles ur ON ur.role_id=gr.id WHERE ur.user_id=u.id) AS role_labels,
      (SELECT json_group_array(permission_id) FROM (
        SELECT rp.permission_id FROM game_user_roles ur JOIN game_role_permissions rp
          ON rp.role_id=ur.role_id WHERE ur.user_id=u.id
        UNION SELECT permission_id FROM game_user_permissions WHERE user_id=u.id AND scope='GLOBAL' AND scope_id=''
        ORDER BY permission_id
      )) AS permissions
    FROM users u WHERE u.id=${id}`,
  );
  return account
    ? {
        ...account,
        suspended: Boolean(account.suspended),
        permissions: account.suspended ? [] : account.permissions,
      }
    : null;
}

export function requirePermission(
  account: Account | null,
  permission: Permission,
) {
  if (!allows(account, permission))
    throw new RequestError(403, "Доступ запрещён");
}

export async function audit(
  tx: Executor,
  actor: string,
  action: AuditAction,
  object: string,
  changes: object,
) {
  await tx.execute(sql`INSERT INTO game_audit(id,actor_id,action,object_id,changes)
    VALUES(${randomUUID()},${actor},${action},${object},${JSON.stringify(changes)})`);
}
