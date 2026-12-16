import {notify} from "./notifications";
import { createHash } from "node:crypto";
import { z } from "zod";
import { allows, type Account } from "@/domain/accounts";
import {
  effectCommand,
  effectFilters,
  lastEffectTurn,
  statusAt,
  type EffectStatus,
  type EffectTiming,
  type ReformEffectOptions,
} from "@/domain/game-effects";
import type { Metric, ReformResult } from "@/domain/reforms";
import { audit, loadAccount, requirePermission } from "./accounts";
import { now, rows, sql, transaction, type Executor } from "./db";
import { containsFolded } from "./folded-search";
import { findState } from "./game-states";
import { RequestError } from "./http";

type Source = "REFORM" | "MANUAL";
type Revision = {
  effect_id: string;
  version: number;
  metric_id: string;
  metric_name: string;
  name: string;
  description: string;
  magnitude: number;
  units: Metric["units"];
  dimension: string;
  direction: Metric["direction"];
  start_turn: number | null;
  end_turn: number | null;
  revoked: number;
  recorded_turn: number;
  actor_id: string;
  verdict_id: string | null;
  verdict_revision: number | null;
  reason: string;
  created_at: string;
};
type Entry = Revision & {
  state_id: string;
  state_name: string;
  source: Source;
  received_turn: number;
  order_id: string | null;
  status: EffectStatus;
  overlap: number;
  connected: number;
};
type Change = Omit<
  Revision,
  | "version"
  | "recorded_turn"
  | "actor_id"
  | "reason"
  | "created_at"
  | "effect_id"
>;
type Header = {
  id: string;
  state_id: string;
  received_turn: number;
  source: Source;
  created_by: string;
  request_key: string | null;
};

async function currentTurn(tx: Executor) {
  const [row] = await rows<{ number: number | null }>(
    tx,
    sql`SELECT max(number) AS number FROM game_turns WHERE status IN ('ACTIVE','COMPLETED')`,
  );
  return row.number;
}
function conflict(): never {
  throw new RequestError(409, "Модификатор изменился. Обновите страницу.");
}
function requireTurn(turn: number | null): asserts turn is number {
  if (turn === null)
    throw new RequestError(400, "Игровой календарь ещё не запущен.");
}

function schedule(timing: EffectTiming, turn: number, current?: Revision) {
  const started =
    current && current.start_turn !== null && current.start_turn < turn;
  const end = lastEffectTurn(timing);
  if (
    (started ? timing.start !== current.start_turn : timing.start < turn) ||
    (end !== null && end < turn)
  )
    throw new RequestError(
      400,
      "Начало и окончание должны учитывать текущий ход. Начало действующего эффекта изменить нельзя.",
    );
  return { start_turn: timing.start, end_turn: end };
}

async function latest(tx: Executor, id: string) {
  return (
    await rows<Revision>(
      tx,
      sql`SELECT * FROM game_effect_revisions WHERE effect_id=${id} ORDER BY version DESC LIMIT 1`,
    )
  )[0];
}
async function record(
  tx: Executor,
  id: string,
  version: number,
  change: Change,
  metadata: { turn: number; actorId: string; reason: string },
) {
  await tx.execute(sql`INSERT INTO game_effect_revisions VALUES(
    ${id},${version},${change.metric_id},${change.metric_name},${change.name},${change.description},
    ${change.magnitude},${change.units},${change.dimension},${change.direction},${change.start_turn},${change.end_turn},
    ${change.revoked},${metadata.turn},${metadata.actorId},${change.verdict_id},${change.verdict_revision},${metadata.reason},${now})`);
}
async function insertEffect(
  tx: Executor,
  header: Header,
  verdictId: string | null,
) {
  await tx.execute(sql`INSERT INTO game_effects VALUES(${header.id},${header.state_id},${header.source},${verdictId},
    ${header.received_turn},${header.created_by},${now},${header.request_key})`);
}

export async function registerReformModifier(
  tx: Executor,
  actor: Account | null,
  context: {
    actorId: string;
    stateId: string;
    orderId: string;
    orderRevision: number;
    verdictId: string;
    verdictRevision: number;
  },
  result: ReformResult,
  options?: ReformEffectOptions,
  correctionReason?: string,
) {
  const {
    actorId,
    stateId,
    orderId,
    orderRevision,
    verdictId,
    verdictRevision,
  } = context;
  const [header] = await rows<Header>(
    tx,
    sql`SELECT * FROM game_effects WHERE verdict_id=${verdictId}`,
  );
  const previous = header ? await latest(tx, header.id) : undefined;
  if (options) requirePermission(actor, "effects.configure");
  if (result.outcome === "REJECTED" && !previous) {
    if (options)
      throw new RequestError(400, "Для отклонённой реформы срок не задаётся.");
    return;
  }
  const grant = result.outcome === "GRANTED" ? result : null;
  const changed = Boolean(
    previous &&
    (grant
      ? previous.metric_id !== grant.metricId ||
        previous.magnitude !== Math.abs(grant.effect) ||
        previous.units !== grant.units ||
        previous.direction !== grant.direction ||
        previous.dimension !== grant.dimension
      : !previous.revoked),
  );
  if (changed || (verdictRevision > 1 && !previous && grant)) {
    requirePermission(actor, "effects.correct");
    if (!correctionReason)
      throw new RequestError(
        400,
        "Укажите основание исправления модификатора.",
      );
  }
  if (previous && !changed && !options) return;
  const turn = await currentTurn(tx);
  requireTurn(turn);
  const id = header?.id ?? verdictId;
  const version = (previous?.version ?? 0) + 1;
  const [order] = !previous
    ? await rows<{ title: string }>(
        tx,
        sql`
    SELECT title FROM game_order_revisions WHERE order_id=${orderId} AND revision=${orderRevision}`,
      )
    : [];
  let change: Change;
  if (grant) {
    if (
      options &&
      previous &&
      ["REVOKED", "EXPIRED"].includes(statusAt(previous, turn))
    )
      throw new RequestError(
        400,
        "Действие завершённого модификатора не возобновляется.",
      );
    change = {
      metric_id: grant.metricId,
      metric_name: grant.metricName,
      name: options?.name ?? previous?.name ?? order.title,
      description: options?.description ?? previous?.description ?? "",
      magnitude: Math.abs(grant.effect),
      units: grant.units,
      dimension: grant.dimension,
      direction: grant.direction,
      ...(options
        ? schedule(options.timing, turn, previous)
        : {
            start_turn: previous?.start_turn ?? null,
            end_turn: previous?.end_turn ?? null,
          }),
      revoked: previous?.revoked ?? 0,
      verdict_id: verdictId,
      verdict_revision: verdictRevision,
    };
  } else {
    if (!previous || options)
      throw new RequestError(400, "Для отклонённой реформы срок не задаётся.");
    change = {
      ...previous,
      revoked: 1,
      verdict_id: verdictId,
      verdict_revision: verdictRevision,
    };
  }
  if (!header)
    await insertEffect(
      tx,
      {
        id,
        state_id: stateId,
        source: "REFORM",
        received_turn: turn,
        created_by: actorId,
        request_key: null,
      },
      verdictId,
    );
  await record(tx, id, version, change, {
    turn,
    actorId,
    reason:
      correctionReason ??
      (options
        ? "Условия опубликованного вердикта"
        : "Результат опубликованной реформы"),
  });
  await notify(tx,!previous?"grant":!grant?"revoke":"effect",stateId,id,version);
  await audit(
    tx,
    actorId,
    !previous
      ? "effect.grant"
      : !grant
        ? "effect.revoke"
        : changed
          ? "effect.correct"
          : "effect.configure",
    stateId,
    { effectId: id, version, orderId, verdictId, turn },
  );
}

export async function changeEffect(actorId: string, raw: unknown) {
  const cmd = effectCommand.parse(raw);
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    requirePermission(actor, "effects.read.all");
    if (cmd.action === "grant") {
      requirePermission(actor, "effects.grant");
      const [existing] = await rows<Header>(
        tx,
        sql`SELECT * FROM game_effects WHERE id=${cmd.id}`,
      );
      const key = createHash("sha256")
        .update(JSON.stringify(cmd))
        .digest("hex");
      if (existing) {
        if (existing.created_by !== actorId || existing.request_key !== key)
          conflict();
        return { id: existing.id, version: 1 };
      }
      const state = await findState(cmd.stateId, actor, tx);
      if (!state || state.status === "ARCHIVED")
        throw new RequestError(400, "Выберите доступное государство.");
      const [metric] = await rows<{
        name: string;
        units: Metric["units"];
        dimension: string;
      }>(
        tx,
        sql`
        SELECT name,units,dimension FROM game_reform_metrics WHERE id=${cmd.metricId} AND active=1`,
      );
      if (!metric) throw new RequestError(400, "Показатель недоступен.");
      const turn = await currentTurn(tx);
      requireTurn(turn);
      await insertEffect(
        tx,
        {
          id: cmd.id,
          state_id: cmd.stateId,
          source: "MANUAL",
          received_turn: turn,
          created_by: actorId,
          request_key: key,
        },
        null,
      );
      await record(
        tx,
        cmd.id,
        1,
        {
          metric_id: cmd.metricId,
          metric_name: metric.name,
          name: cmd.name,
          description: cmd.description,
          magnitude: cmd.magnitude,
          units: metric.units,
          dimension: metric.dimension,
          direction: cmd.direction,
          ...schedule(cmd.timing, turn),
          revoked: 0,
          verdict_id: null,
          verdict_revision: null,
        },
        { turn, actorId, reason: cmd.reason },
      );
      await notify(tx,"grant",cmd.stateId,cmd.id,1);
      await audit(tx, actorId, "effect.grant", cmd.stateId, {
        effectId: cmd.id,
        version: 1,
        turn,
      });
      return { id: cmd.id, version: 1 };
    }
    const permission = {
      configure: "effects.configure",
      correct: "effects.correct",
      revoke: "effects.revoke",
    } as const;
    requirePermission(actor, permission[cmd.action]);
    const [header] = await rows<Header>(
      tx,
      sql`SELECT * FROM game_effects WHERE id=${cmd.id}`,
    );
    const previous = header && (await latest(tx, header.id));
    if (!header || !previous || previous.version !== cmd.version) conflict();
    const turn = await currentTurn(tx);
    requireTurn(turn);
    const status = statusAt(previous, turn);
    if (
      status === "REVOKED" ||
      (status === "EXPIRED" && cmd.action !== "correct")
    )
      conflict();
    let change: Change = previous;
    if (cmd.action === "configure") {
      change = {
        ...previous,
        name: cmd.name,
        description: cmd.description,
        ...schedule(cmd.timing, turn, previous),
      };
    } else if (cmd.action === "correct") {
      if (header.source === "REFORM")
        throw new RequestError(
          400,
          "Величина реформы исправляется в её вердикте.",
        );
      const [metric] = await rows<{
        name: string;
        units: Metric["units"];
        dimension: string;
      }>(
        tx,
        sql`
        SELECT name,units,dimension FROM game_reform_metrics WHERE id=${cmd.metricId} AND (active=1 OR id=${previous.metric_id})`,
      );
      if (!metric) throw new RequestError(400, "Показатель недоступен.");
      change = {
        ...previous,
        metric_id: cmd.metricId,
        metric_name: metric.name,
        name: cmd.name,
        description: cmd.description,
        units: metric.units,
        dimension: metric.dimension,
        magnitude: cmd.magnitude,
        direction: cmd.direction,
      };
    } else change = { ...previous, revoked: 1 };
    const version = previous.version + 1;
    await record(tx, header.id, version, change, {
      turn,
      actorId,
      reason: cmd.reason,
    });
    await notify(tx,cmd.action==="revoke"?"revoke":"effect",header.state_id,header.id,version);
    await audit(
      tx,
      actorId,
      cmd.action === "configure" && previous.start_turn !== null
        ? "effect.extend"
        : `effect.${cmd.action}`,
      header.state_id,
      { effectId: header.id, version, turn },
    );
    return { id: header.id, version };
  });
}

export function selectedRevisions(
  turn: number,
  filter: ReturnType<typeof sql>,
) {
  return sql`
    SELECT r.*,e.state_id,e.source,e.received_turn FROM game_effects e
    JOIN game_effect_revisions r ON r.effect_id=e.id AND r.version=(
      SELECT rev.version FROM game_effect_revisions rev WHERE rev.effect_id=e.id AND rev.recorded_turn<=${turn}
      ORDER BY rev.recorded_turn DESC,rev.version DESC LIMIT 1)
    WHERE ${filter}`;
}
export function statusSql(turn: number) {
  return sql`CASE WHEN revoked=1 THEN 'REVOKED' WHEN start_turn IS NULL THEN 'PENDING'
    WHEN start_turn>${turn} THEN 'PLANNED' WHEN end_turn<${turn} THEN 'EXPIRED' ELSE 'ACTIVE' END`;
}

/** Individual modifiers effective in a requested turn, with no combination or economic write. */
export async function modifiersForTurn(
  tx: Executor,
  input: {
    stateId: string;
    turn: number;
    metricId?: string;
    source?: Source;
    status?: EffectStatus;
  },
) {
  const { turn, stateId, metricId, source, status = "ACTIVE" } = input;
  return rows<
    Revision & { state_id: string; source: Source; received_turn: number }
  >(
    tx,
    sql`
    SELECT * FROM (${selectedRevisions(turn, sql`e.state_id=${stateId}`)})
    WHERE ${statusSql(turn)}=${status} AND ${metricId ? sql`metric_id=${metricId}` : sql`1`}
    AND ${source ? sql`source=${source}` : sql`1`} ORDER BY metric_id,effect_id`,
  );
}

export async function listEffects(
  actorId: string,
  stateId: string | null,
  raw: unknown,
) {
  const filter = effectFilters.parse(raw);
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    const office = allows(actor, "effects.read.all");
    const state = stateId ? await findState(stateId, actor, tx) : null;
    if (
      stateId
        ? !state ||
          (!office && !(state.membership && allows(actor, "effects.read.own")))
        : !office
    )
      return null;
    const turn = await currentTurn(tx);
    const canHistory = allows(actor, "effects.history.read");
    if (!canHistory && filter.turn && turn && filter.turn < turn) return null;
    const at = filter.turn ?? turn ?? 0;
    const scoped = stateId || filter.state;
    const status = filter.status;
    const stateFilter = scoped ? sql`e.state_id=${scoped}` : sql`1`;
    const entries = await rows<Entry>(
      tx,
      sql`
      WITH revisions AS (${selectedRevisions(at, stateFilter)}),
      states AS (SELECT revisions.*,${statusSql(at)} AS status FROM revisions),
      counted AS (SELECT states.*,sum(status='ACTIVE') OVER(PARTITION BY state_id,metric_id) AS overlap FROM states)
      SELECT counted.*,s.name AS state_name,
        coalesce((SELECT b.enabled FROM game_economy_modifier_rules b WHERE b.metric_id=counted.metric_id AND b.turn<=${at} ORDER BY b.turn DESC,b.version DESC LIMIT 1),0) AS connected,
        CASE WHEN ${Number(allows(actor, "orders.read.all"))}=1
          OR (${Number(allows(actor, "orders.read.own"))}=1 AND EXISTS(
            SELECT 1 FROM game_state_members m WHERE m.state_id=s.id AND m.user_id=${actorId}))
          OR (o.visibility='PUBLIC' AND o.status='RESOLVED' AND s.status='ACTIVE') THEN o.id END AS order_id
      FROM counted JOIN game_states s ON s.id=counted.state_id
      LEFT JOIN game_verdicts v ON v.id=counted.verdict_id LEFT JOIN game_orders o ON o.id=v.order_id
      WHERE ${containsFolded(sql`counted.name`, filter.q ?? "")}
      AND ${filter.metric ? sql`metric_id=${filter.metric}` : sql`1`}
      AND ${canHistory ? sql`1` : sql`counted.status NOT IN ('EXPIRED','REVOKED')`}
      AND ${filter.source ? sql`source=${filter.source}` : sql`1`}
      AND ${status === "HISTORY" ? sql`counted.status IN ('EXPIRED','REVOKED')` : status ? sql`counted.status=${status}` : sql`1`}
      ORDER BY metric_name,metric_id,state_name,effect_id LIMIT 31 OFFSET ${(filter.page - 1) * 30}`,
    );
    return {
      state,
      turn,
      at,
      entries,
      filter,
      office,
      canGrant: office && allows(actor, "effects.grant"),
      canConfigure: office && allows(actor, "effects.configure"),
      canCorrect: office && allows(actor, "effects.correct"),
      canRevoke: office && allows(actor, "effects.revoke"),
      canHistory,
      states: office
        ? await rows<{ id: string; name: string; status: string }>(
            tx,
            sql`SELECT id,name,status FROM game_states ORDER BY name,id`,
          )
        : [],
      metrics: office
        ? await rows<{
            id: string;
            name: string;
            active: number;
            units: Metric["units"];
            dimension: string;
          }>(
            tx,
            sql`
        SELECT id,name,active,units,dimension FROM game_reform_metrics ORDER BY position,name,id`,
          )
        : [],
    };
  }, "read");
}

export async function readEffectHistory(actorId: string, id: string) {
  z.uuid().parse(id);
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    if (!allows(actor, "effects.history.read")) return null;
    const [header] = await rows<Header>(
      tx,
      sql`SELECT * FROM game_effects WHERE id=${id}`,
    );
    if (!header) return null;
    const state = await findState(header.state_id, actor, tx);
    if (
      !state ||
      !(
        allows(actor, "effects.read.all") ||
        (state.membership && allows(actor, "effects.read.own"))
      )
    )
      return null;
    return rows<Revision & { state_id: string }>(
      tx,
      sql`SELECT *,${header.state_id} AS state_id FROM game_effect_revisions WHERE effect_id=${id} ORDER BY version DESC`,
    );
  }, "read");
}
