import {notify} from "./notifications";
import { reformCatalog, saveReformResult } from "./reforms";
import type { ReformResult } from "@/domain/reforms";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { allows, type Account, type Permission } from "@/domain/accounts";
import {
  orderCommand,
  orderFilters,
  type OrderStatus,
} from "@/domain/game-orders";
import { audit, loadAccount, requirePermission } from "./accounts";
import { containsFolded } from "./folded-search";
import { findState } from "./game-states";
import { now, rows, sql, transaction } from "./db";
import { RequestError } from "./http";

type Order = {
  id: string;
  state_id: string;
  turn_id: string;
  author_id: string;
  assignee_id: string | null;
  status: OrderStatus;
  visibility: "PRIVATE" | "PUBLIC";
  version: number;
  revision: number;
  submitted_at: string;
};
type Item = Order & {
  title: string;
  state: string;
  author: string;
  assignee: string | null;
  turn: number;
};
type Revision = {
  revision: number;
  title: string;
  body: string;
  created_at: string;
  author: string;
};
type Verdict = {
  reform_result: string | null;
  revision: number;
  order_revision: number;
  body: string;
  published_at: string;
  author: string;
};
const started = sql`status IN ('ACTIVE','COMPLETED')`;
const turnOptions = sql`SELECT id,number,status FROM game_turns WHERE ${started} ORDER BY number DESC LIMIT 100`;
type TurnOption = { id: string; number: number; status: string };
const readFields = sql`o.*,r.title,s.name AS state,u.name AS author,j.name AS assignee,t.number AS turn`;
const fullBody = sql`r.body || coalesce((SELECT continuation FROM game_order_continuations c WHERE c.order_id=r.order_id AND c.revision=r.revision),'') AS body`;
const joins = sql`FROM game_orders o JOIN game_order_revisions r ON r.order_id=o.id AND r.revision=o.revision
  JOIN game_states s ON s.id=o.state_id JOIN users u ON u.id=o.author_id
  LEFT JOIN users j ON j.id=o.assignee_id JOIN game_turns t ON t.id=o.turn_id`;
const identity = z.object({ stateId: z.uuid(), id: z.uuid() });

function deny(): never {
  throw new RequestError(403, "Доступ запрещён.");
}
function conflict(): never {
  throw new RequestError(409, "Документ изменился. Откройте последнюю версию.");
}
const owns = (
  account: Account | null,
  membership: unknown,
  permission: Permission,
) => Boolean(membership) && allows(account, permission);

export async function listOrders(
  actorId: string | null,
  stateId: string | null,
  input: unknown,
) {
  const filter = orderFilters.parse(input);
  return transaction(async (tx) => {
    const actor = actorId ? await loadAccount(actorId, tx) : null;
    const office = allows(actor, "orders.read.all");
    const state = stateId ? await findState(stateId, actor, tx) : null;
    if (stateId && !state) return null;
    const member = owns(actor, state?.membership, "orders.read.own");
    if (!state && !office) return null;
    if (state && !office && !member && state.status !== "ACTIVE") return null;
    const scope = state
      ? sql`o.state_id=${state.id} AND ${office || member ? sql`1` : sql`o.visibility='PUBLIC' AND o.status='RESOLVED'`}`
      : sql`1`;
    const match = sql`${scope}
      AND ${filter.turn ? sql`o.turn_id=${filter.turn}` : sql`1`}
      AND ${filter.status ? sql`o.status=${filter.status}` : sql`1`}
      AND ${containsFolded(sql`r.title`, filter.q ?? "")}
      AND ${filter.since ? sql`o.submitted_at>=${filter.since}` : sql`1`}
      AND ${filter.until ? sql`o.submitted_at<=${filter.until + "T23:59:59.999999Z"}` : sql`1`}
      AND ${!state && filter.state ? sql`o.state_id=${filter.state}` : sql`1`}
      AND ${!state && filter.author ? sql`(${containsFolded(sql`u.name`, filter.author)} OR u.login=${filter.author})` : sql`1`}
      AND ${!state && filter.assignee ? sql`(${containsFolded(sql`j.name`, filter.assignee)} OR j.login=${filter.assignee})` : sql`1`}
      AND ${!state && filter.mine ? sql`o.assignee_id=${actor?.id}` : sql`1`}`;
    const items = await rows<Item>(
      tx,
      sql`SELECT ${readFields} ${joins} WHERE ${match}
      ORDER BY o.submitted_at ${filter.sort ? sql`ASC` : sql`DESC`},o.id LIMIT 31 OFFSET ${(filter.page - 1) * 30}`,
    );
    const counts = state
      ? []
      : await rows<{ status: OrderStatus; count: number }>(
          tx,
          sql`SELECT o.status,count(*) AS count
      FROM game_orders o WHERE ${scope} GROUP BY o.status`,
        );
    return {
      items,
      counts,
      filter,
      state,
      turns: await rows<TurnOption>(tx, turnOptions),
      canCreate:
        state?.status !== "ARCHIVED" &&
        member &&
        allows(actor, "orders.create"),
      actorId: member ? (actor?.id ?? null) : null,
      states: state
        ? []
        : await rows<{ id: string; name: string }>(
            tx,
            sql`SELECT id,name FROM game_states ORDER BY name,id LIMIT 200`,
          ),
    };
  }, "read");
}

export async function readOrder(
  actorId: string | null,
  id: string,
  stateId?: string,
  administrative = false,
) {
  return transaction(async (tx) => {
    const actor = actorId ? await loadAccount(actorId, tx) : null;
    const [order] = await rows<Item & { state_status: string; body: string }>(
      tx,
      sql`SELECT ${readFields},s.status AS state_status,${fullBody}
      ${joins} WHERE o.id=${id}`,
    );
    if (!order || (stateId && stateId !== order.state_id)) return null;
    const office = allows(actor, "orders.read.all");
    const state = await findState(order.state_id, actor, tx);
    const member = owns(actor, state?.membership, "orders.read.own");
    const full = office || member;
    if (administrative && !office) return null;
    if (
      !full &&
      !(
        order.visibility === "PUBLIC" &&
        order.status === "RESOLVED" &&
        order.state_status === "ACTIVE"
      )
    )
      return null;
    const revisions = full
      ? await rows<Revision>(
          tx,
          sql`SELECT r.revision,r.title,${fullBody},r.created_at,u.name AS author
      FROM game_order_revisions r JOIN users u ON u.id=r.author_id WHERE r.order_id=${id}
      ORDER BY r.revision DESC`,
        )
      : [];
    const history = full
      ? await rows<{
          version: number;
          status: OrderStatus;
          reason: string | null;
          created_at: string;
        }>(
          tx,
          sql`SELECT version,status,reason,created_at FROM game_order_history WHERE order_id=${id} ORDER BY version DESC`,
        )
      : [];
    const verdicts = await rows<Verdict>(
      tx,
      sql`SELECT r.revision,r.order_revision,r.body,r.published_at,u.name AS author,f.result AS reform_result
      FROM game_verdicts v JOIN game_verdict_revisions r ON r.verdict_id=v.id JOIN users u ON u.id=r.author_id
      LEFT JOIN game_reform_results f ON f.verdict_id=v.id AND f.verdict_revision=r.revision
      WHERE v.order_id=${id} ${full ? sql`` : sql`AND r.revision=v.revision`} ORDER BY r.revision DESC`,
    );
    const draft =
      administrative && allows(actor, "verdicts.draft")
        ? ((
            await rows<{ draft_body: string }>(
              tx,
              sql`SELECT draft_body FROM game_verdicts WHERE order_id=${id}`,
            )
          )[0]?.draft_body ?? "")
        : "";
    const candidates =
      administrative && allows(actor, "orders.assign")
        ? await rows<{ id: string; name: string }>(
            tx,
            sql`WITH grants AS (
        SELECT ur.user_id,rp.permission_id FROM game_user_roles ur JOIN game_role_permissions rp ON rp.role_id=ur.role_id
        WHERE rp.permission_id IN ('orders.read.all','orders.review')
        UNION SELECT user_id,permission_id FROM game_user_permissions WHERE scope='GLOBAL'
          AND permission_id IN ('orders.read.all','orders.review')
      ) SELECT u.id,u.name FROM users u JOIN grants g ON g.user_id=u.id WHERE u.suspended=0
        GROUP BY u.id HAVING count(*)=2 ORDER BY u.name LIMIT 100`,
          )
        : [];
    const next = administrative
      ? ((
          await rows<{ id: string }>(
            tx,
            sql`SELECT id FROM game_orders
      WHERE status IN ('SUBMITTED','REVIEW') AND id<>${id}
      ORDER BY CASE status WHEN 'SUBMITTED' THEN 0 ELSE 1 END,submitted_at,id LIMIT 1`,
          )
        )[0]?.id ?? null)
      : null;
    const linkedEffect =
      !administrative &&
      full &&
      verdicts.length &&
      allows(actor, "effects.history.read") &&
      (allows(actor, "effects.read.all") ||
        owns(actor, state?.membership, "effects.read.own"))
        ? (
            await rows<{ id: string }>(
              tx,
              sql`SELECT e.id FROM game_effects e JOIN game_verdicts v ON v.id=e.verdict_id WHERE v.order_id=${order.id} AND e.state_id=${order.state_id}`,
            )
          )[0]?.id
        : undefined;
    return {
      linkedEffect,
      order,
      revisions,
      history,
      verdicts: verdicts.map(({ reform_result, ...verdict }) => ({
        ...verdict,
        reform: reform_result
          ? (JSON.parse(reform_result) as ReformResult)
          : null,
      })),
      reformSetup:
        administrative &&
        allows(actor, "reforms.evaluate") &&
        allows(actor, "orders.review") &&
        (order.status === "REVIEW" || order.status === "RESOLVED")
          ? await reformCatalog(tx, false)
          : null,
      canConfigureModifier:
        administrative && allows(actor, "effects.configure"),
      canCorrectModifier: administrative && allows(actor, "effects.correct"),
      draft,
      candidates,
      next,
      actorId: member ? (actor?.id ?? null) : null,
      canRevise:
        state?.status !== "ARCHIVED" &&
        owns(actor, state?.membership, "orders.revise"),
      canWithdraw:
        ["SUBMITTED", "REVIEW"].includes(order.status) &&
        state?.status !== "ARCHIVED" &&
        owns(actor, state?.membership, "orders.withdraw"),
      canReview: office && allows(actor, "orders.review"),
      canAssign: office && allows(actor, "orders.assign"),
      canDraft: office && allows(actor, "verdicts.draft"),
      canPublish: office && allows(actor, "verdicts.publish"),
      canCorrect: office && allows(actor, "verdicts.correct"),
      canVisibility: office && allows(actor, "orders.visibility.manage"),
    };
  }, "read");
}

export async function changeOrder(
  actorId: string,
  stateId: string,
  id: string,
  raw: unknown,
) {
  identity.parse({ stateId, id });
  const cmd = orderCommand.parse(raw);
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    const state = await findState(stateId, actor, tx);
    if (!state) deny();
    const [order] = await rows<Order>(
      tx,
      sql`SELECT * FROM game_orders WHERE id=${id} AND state_id=${stateId}`,
    );
    const playerPermissions = {
      submit: "orders.create",
      revise: "orders.revise",
      withdraw: "orders.withdraw",
    } as const;
    if (
      cmd.action === "submit" ||
      cmd.action === "revise" ||
      cmd.action === "withdraw"
    ) {
      if (
        state.status === "ARCHIVED" ||
        !owns(actor, state.membership, playerPermissions[cmd.action])
      )
        deny();
    } else {
      requirePermission(actor, "orders.read.all");
    }
    async function appendRevision(
      revision: number,
      title: string,
      body: string,
    ) {
      // Preserve the original CHECK and never split a UTF-16 surrogate pair.
      const cut = /[\uD800-\uDBFF]/.test(body.charAt(23999)) ? 23999 : 24000;
      await tx.execute(
        sql`INSERT INTO game_order_revisions VALUES(${id},${revision},${actorId},${title},${body.slice(0, cut)},${now})`,
      );
      if (body.length > cut)
        await tx.execute(
          sql`INSERT INTO game_order_continuations VALUES(${id},${revision},${body.slice(cut)})`,
        );
    }
    if (cmd.action === "submit") {
      if (order) {
        const [first] = await rows<{ title: string; body: string }>(
          tx,
          sql`SELECT title,${fullBody} FROM game_order_revisions r WHERE order_id=${id} AND revision=1`,
        );
        if (
          order.author_id !== actorId ||
          order.turn_id !== cmd.turn ||
          first?.title !== cmd.title ||
          first?.body !== cmd.body
        )
          conflict();
        return { id, version: order.version };
      }
      if (
        !(
          await rows(
            tx,
            sql`SELECT id FROM game_turns WHERE id=${cmd.turn} AND ${started}`,
          )
        ).length
      )
        throw new RequestError(400, "Выберите начавшийся игровой ход.");
      await tx.execute(sql`INSERT INTO game_orders(id,state_id,turn_id,author_id,status,created_at,submitted_at)
        VALUES(${id},${stateId},${cmd.turn},${actorId},'SUBMITTED',${now},${now})`);
      await appendRevision(1, cmd.title, cmd.body);
      await tx.execute(
        sql`INSERT INTO game_order_history VALUES(${id},1,${actorId},'SUBMITTED',NULL,${now})`,
      );
      await audit(tx, actorId, "order.submit", stateId, {
        orderId: id,
        turnId: cmd.turn,
        revision: 1,
      });
      return { id, version: 1 };
    }
    if (!order) throw new RequestError(404, "Приказ недоступен.");
    if (cmd.version !== order.version) conflict();
    let status = order.status;
    let revision = order.revision;
    let assignee = order.assignee_id;
    let visibility = order.visibility;
    let reason: string | null = null;
    switch (cmd.action) {
      case "revise":
        if (status !== "RETURNED") conflict();
        status = "SUBMITTED";
        revision += 1;
        await appendRevision(revision, cmd.title, cmd.body);
        await tx.execute(
          sql`UPDATE game_verdicts SET draft_body='' WHERE order_id=${id} AND revision=0`,
        );
        break;
      case "withdraw":
        if (status !== "SUBMITTED" && status !== "REVIEW") conflict();
        status = "WITHDRAWN";
        break;
      case "review":
        requirePermission(actor, "orders.review");
        if (status !== "SUBMITTED") conflict();
        status = "REVIEW";
        assignee ??= actorId;
        break;
      case "assign": {
        requirePermission(actor, "orders.assign");
        if (status !== "SUBMITTED" && status !== "REVIEW") conflict();
        const target = await loadAccount(cmd.assignee, tx);
        if (
          !allows(target, "orders.read.all") ||
          !allows(target, "orders.review")
        )
          throw new RequestError(
            400,
            "У сотрудника нет доступа к рассмотрению.",
          );
        if(assignee===cmd.assignee)return {id,version:order.version};
        assignee = cmd.assignee;
        break;
      }
      case "return":
        requirePermission(actor, "orders.review");
        if (status !== "REVIEW") conflict();
        status = "RETURNED";
        reason = cmd.reason;
        break;
      case "draft":
      case "publish":
      case "correct": {
        const perm = {
          draft: "verdicts.draft",
          publish: "verdicts.publish",
          correct: "verdicts.correct",
        } as const;
        requirePermission(actor, perm[cmd.action]);
        if (
          cmd.action === "correct" ? status !== "RESOLVED" : status !== "REVIEW"
        )
          conflict();
        const [verdict] = await rows<{ id: string; revision: number }>(
          tx,
          sql`SELECT id,revision FROM game_verdicts WHERE order_id=${id}`,
        );
        const verdictId = verdict?.id ?? randomUUID();
        if (!verdict)
          await tx.execute(
            sql`INSERT INTO game_verdicts(id,order_id,draft_body,created_at) VALUES(${verdictId},${id},'',${now})`,
          );
        if (cmd.action === "draft") {
          await tx.execute(
            sql`UPDATE game_verdicts SET draft_body=${cmd.body} WHERE id=${verdictId}`,
          );
        } else {
          status = "RESOLVED";
          const next = (verdict?.revision ?? 0) + 1;
          await tx.execute(
            sql`INSERT INTO game_verdict_revisions VALUES(${verdictId},${next},${id},${revision},${actorId},${cmd.body},${now})`,
          );
          await saveReformResult(
            tx,
            actor,
            {
              stateId,
              orderId: id,
              orderRevision: revision,
              turnId: order.turn_id,
              verdictId,
              verdictRevision: next,
              actorId,
            },
            cmd.evaluation,
            cmd.modifier,
            cmd.effectCorrectionReason,
          );
          await tx.execute(
            sql`UPDATE game_verdicts SET draft_body='',revision=${next} WHERE id=${verdictId}`,
          );
        }
        break;
      }
      case "visibility":
        requirePermission(actor, "orders.visibility.manage");
        if (status !== "RESOLVED") conflict();
        if (cmd.visibility === "PUBLIC" && state.status !== "ACTIVE")
          throw new RequestError(
            400,
            "Публичная публикация доступна для действующего государства.",
          );
        visibility = cmd.visibility;
        if (visibility === order.visibility)
          return { id, version: order.version };
        break;
    }
    const [updated] = await rows<{ version: number }>(
      tx,
      sql`UPDATE game_orders SET status=${status},assignee_id=${assignee},
      visibility=${visibility},revision=${revision},version=version+1,
      submitted_at=${cmd.action === "revise" ? now : sql`submitted_at`}
      WHERE id=${id} AND version=${cmd.version} RETURNING version`,
    );
    if (!updated) conflict();
    if(cmd.action!=="draft"&&cmd.action!=="visibility")await notify(tx,cmd.action,stateId,id,updated.version,assignee);
    if (status !== order.status)
      await tx.execute(sql`INSERT INTO game_order_history
      VALUES(${id},${updated.version},${actorId},${status},${reason},${now})`);
    if (cmd.action !== "draft")
      await audit(tx, actorId, `order.${cmd.action}`, stateId, {
        orderId: id,
        turnId: order.turn_id,
        revision,
        ...(cmd.action === "assign" ? { userId: assignee } : {}),
        ...(cmd.action === "visibility" ? { visibility } : {}),
      });
    return { id, version: updated.version };
  });
}
