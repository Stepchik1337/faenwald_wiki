import { sql, rows, transaction, now, type Executor } from "./db";
import { allows } from "@/domain/accounts";
import { loadAccount } from "./accounts";
import { RequestError } from "./http";
import type { Notice } from "@/domain/notifications";

export async function notify(
  tx: Executor,
  kind: Notice,
  state: string,
  source: string,
  version: number,
  judge?: string | null,
) {
  const office = ["assign", "withdraw", "revise"].includes(kind);
  if (office && !judge) return;
  const effect = ["grant", "effect", "revoke"].includes(kind);
  const permission = office
    ? "orders.read.all"
    : effect
      ? "effects.read.own"
      : "orders.read.own";
  await tx.execute(sql`WITH rights AS (
 SELECT user_id,permission_id FROM game_user_permissions WHERE scope='GLOBAL' AND scope_id=''
 UNION ALL SELECT ur.user_id,p.permission_id FROM game_user_roles ur JOIN game_role_permissions p ON p.role_id=ur.role_id
 )
 INSERT INTO game_notifications(recipient,kind,source,state_id,version)
 SELECT u.id,${kind},${source},${state},${version} FROM users u
 WHERE u.suspended=0 AND ${office ? sql`u.id=${judge} AND u.id IN(SELECT user_id FROM rights WHERE permission_id='orders.review')` : sql`u.id IN(SELECT user_id FROM game_state_members WHERE state_id=${state})`}
 AND u.id IN(SELECT user_id FROM rights WHERE permission_id=${permission})
 ON CONFLICT(recipient,kind,source,version) DO NOTHING`);
}

export async function inbox(
  id: string,
  filter: {
    kind?: string;
    state?: string;
    unread?: boolean;
    page?: number;
    quick?: boolean;
  } = {},
  mark?: number | "all",
) {
  return transaction(
    async (tx) => {
      const actor = await loadAccount(id, tx);
      if (!actor || actor.suspended)
        throw new RequestError(403, "Доступ закрыт");
      const office =
        allows(actor, "orders.read.all") && allows(actor, "orders.review");
      const visible = sql`n.recipient=${id} AND CASE
 WHEN n.kind IN ('assign','withdraw','revise') THEN ${Number(office)} AND EXISTS(SELECT 1 FROM game_orders o WHERE o.id=n.source AND o.assignee_id=n.recipient)
 ELSE EXISTS(SELECT 1 FROM game_state_members m WHERE m.user_id=n.recipient AND m.state_id=n.state_id)
 AND CASE WHEN n.kind IN ('grant','effect','revoke') THEN ${Number(allows(actor, "effects.read.own"))} ELSE ${Number(allows(actor, "orders.read.own"))} END END`;
      if (mark)
        await tx.execute(
          sql`UPDATE game_notifications AS n SET read_at=${now} WHERE ${visible} AND read_at IS NULL ${mark === "all" ? sql`` : sql`AND n.id=${mark}`}`,
        );
      const [{ count }] = await rows<{ count: number }>(
        tx,
        sql`SELECT count(*) count FROM game_notifications n WHERE ${visible} AND read_at IS NULL`,
      );
      const limit = filter.quick ? 5 : 20;
      const items = await rows<{
        id: number;
        kind: Notice;
        source: string;
        state_id: string;
        name: string;
        created_at: string;
        read_at: string | null;
      }>(
        tx,
        sql`SELECT n.id,n.kind,n.source,n.state_id,s.short_name name,n.created_at,n.read_at FROM game_notifications n JOIN game_states s ON s.id=n.state_id WHERE ${visible}
 ${filter.kind ? sql`AND n.kind=${filter.kind}` : sql``}
 ${filter.state ? sql`AND n.state_id=${filter.state}` : sql``}
 ${filter.unread ? sql`AND n.read_at IS NULL` : sql``}
 ORDER BY n.created_at DESC,n.id DESC LIMIT ${limit + 1} OFFSET ${((filter.page || 1) - 1) * limit}`,
      );
      const states = filter.quick
        ? []
        : await rows<{ id: string; name: string }>(
            tx,
            sql`SELECT DISTINCT s.id,s.short_name name FROM game_notifications n JOIN game_states s ON s.id=n.state_id WHERE ${visible} ORDER BY name,s.id`,
          );
      return {
        count,
        states,
        more: items.length > limit,
        items: items
          .slice(0, limit)
          .map(({ source, state_id, ...item }) => ({
            ...item,
            href: ["assign", "withdraw", "revise"].includes(item.kind)
              ? "/manage/orders/" + source
              : "/states/" +
                state_id +
                (["grant", "effect", "revoke"].includes(item.kind)
                  ? "/effects"
                  : "/orders/" + source),
          })),
      };
    },
    mark ? "write" : "read",
  );
}
