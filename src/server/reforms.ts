import { allows, type Account } from "@/domain/accounts";
import {
  calculateEffect,
  categories,
  settingsCommand,
  systemBindings,
  type Criteria,
  type Criterion,
  type Evaluation,
  type Metric,
  type ReformResult,
} from "@/domain/reforms";
import { audit, loadAccount, requirePermission } from "./accounts";
import { now, rows, sql, transaction, type Executor } from "./db";
import { findState } from "./game-states";
import { RequestError } from "./http";

function stale(): never {
  throw new RequestError(
    409,
    "Настройки реформ изменились. Обновите страницу и подтвердите актуальный расчёт.",
  );
}
type MetricRow = Omit<Metric, "group" | "ranges" | "active"> & {
  category: string;
  active: number;
};

export async function publishedCriteria(
  tx: Executor,
  version?: number,
): Promise<Criteria | null> {
  const criteria = await rows<Criterion & { version: number }>(
    tx,
    sql`
    SELECT version,id,name,description,points,position FROM game_reform_criteria
    WHERE version=${version ?? sql`(SELECT max(version) FROM game_reform_criteria_versions)`} ORDER BY position,id`,
  );
  if (!criteria.length) return null;
  return {
    version: criteria[0].version,
    criteria: criteria.map(({ id, name, description, points, position }) => ({
      id,
      name,
      description,
      points,
      position,
      active: true,
    })),
  };
}

export async function reformCatalog(tx: Executor, administrative: boolean) {
  const indicators = await rows<MetricRow>(
    tx,
    sql`SELECT * FROM game_reform_metrics WHERE
    ${administrative ? sql`1` : sql`active=1`} ORDER BY position,name,id`,
  );
  const ranges = await rows<{
    metric_id: string;
    category: keyof Metric["ranges"];
    minimum: number;
    maximum: number;
    enabled: number;
  }>(
    tx,
    sql`SELECT r.* FROM game_reform_ranges r JOIN game_reform_metrics m ON m.id=r.metric_id
    WHERE ${administrative ? sql`1` : sql`m.active=1 AND r.enabled=1`}`,
  );
  const metrics = indicators.map(({ category, active, ...item }) => ({
    ...item,
    group: category,
    active: Boolean(active),
    ranges: { small: null, medium: null, large: null } as Metric["ranges"],
  }));
  const mapped = new Map(metrics.map((m) => [m.id, m]));
  for (const range of ranges) {
    const metric = mapped.get(range.metric_id);
    if (metric)
      metric.ranges[range.category] = {
        min: range.minimum,
        max: range.maximum,
        enabled: Boolean(range.enabled),
      };
  }
  return { metrics, criteria: await publishedCriteria(tx) };
}

export async function readReformGuide(
  actorId: string,
  administrative = false,
  historicalVersion?: number,
) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    if (
      !allows(actor, administrative ? "reforms.manage" : "reforms.read") &&
      (administrative || !allows(actor, "reforms.manage"))
    )
      return null;
    const catalog = await reformCatalog(tx, administrative);
    const [draft] = administrative
      ? await rows<{ version: number; content: string }>(
          tx,
          // "draft" is a JSON column in the shared DB adapter, so use a separate alias here.
          sql`SELECT version,draft AS content FROM game_reform_criteria_draft WHERE id=1`,
        )
      : [];
    const versions = administrative
      ? await rows<{ version: number; published_at: string }>(
          tx,
          sql`
      SELECT version,published_at FROM game_reform_criteria_versions ORDER BY version DESC LIMIT 50`,
        )
      : [];
    const historical =
      administrative && historicalVersion
        ? await publishedCriteria(tx, historicalVersion)
        : null;
    return {
      ...catalog,
      versions,
      historical,
      draft: draft
        ? {
            version: draft.version,
            criteria: JSON.parse(draft.content) as Criterion[],
          }
        : null,
    };
  }, "read");
}

export async function changeReformSettings(actorId: string, raw: unknown) {
  const cmd = settingsCommand.parse(raw);
  return transaction(async (tx) => {
    requirePermission(await loadAccount(actorId, tx), "reforms.manage");
    if (cmd.action === "metric") {
      const current = (await reformCatalog(tx, true)).metrics.find(
        (metric) => metric.id === cmd.id,
      );
      if ((current?.version ?? 0) !== cmd.version) stale();
      if (current && current.binding !== cmd.binding)
        throw new RequestError(
          400,
          "Привязка существующего показателя не меняется. Создайте новый показатель.",
        );
      if (cmd.binding) {
        const [other] = await rows(
          tx,
          sql`SELECT id FROM game_reform_metrics WHERE binding=${cmd.binding} AND id<>${cmd.id}`,
        );
        if (other)
          throw new RequestError(
            409,
            "Этот системный показатель уже добавлен.",
          );
        if (cmd.units === "POINTS" && systemBindings[cmd.binding].unit !== "%")
          throw new RequestError(
            400,
            "Процентные пункты доступны для системных показателей, выраженных в процентах.",
          );
      }
      const version = cmd.version + 1;
      await tx.execute(sql`
        INSERT INTO game_reform_metrics VALUES(${cmd.id},${cmd.name},${cmd.description},${cmd.group},
          ${cmd.units},${cmd.dimension},${cmd.direction},${cmd.binding},${Number(cmd.active)},${cmd.position},${version})
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,category=excluded.category,
          units=excluded.units,dimension=excluded.dimension,direction=excluded.direction,
          active=excluded.active,position=excluded.position,version=excluded.version`);
      await audit(
        tx,
        actorId,
        current ? "reform.metric.update" : "reform.metric.create",
        cmd.id,
        {
          version,
          name: cmd.name,
          active: cmd.active,
          binding: cmd.binding,
          units: cmd.units,
          direction: cmd.direction,
          before: current
            ? {
                name: current.name,
                description: current.description,
                group: current.group,
                units: current.units,
                direction: current.direction,
                dimension: current.dimension,
                position: current.position,
                active: current.active,
              }
            : null,
          after: {
            description: cmd.description,
            group: cmd.group,
            dimension: cmd.dimension,
            position: cmd.position,
          },
        },
      );
      for (const category of categories) {
        const range = cmd.ranges[category];
        const previous = current?.ranges[category] ?? null;
        if (
          range &&
          previous &&
          range.min === previous.min &&
          range.max === previous.max &&
          range.enabled === previous.enabled
        )
          continue;
        if (!range && !previous) continue;
        if (range)
          await tx.execute(sql`INSERT INTO game_reform_ranges VALUES(${cmd.id},${category},${range.min},${range.max},${Number(range.enabled)})
          ON CONFLICT(metric_id,category) DO UPDATE SET minimum=excluded.minimum,maximum=excluded.maximum,enabled=excluded.enabled`);
        else
          await tx.execute(
            sql`DELETE FROM game_reform_ranges WHERE metric_id=${cmd.id} AND category=${category}`,
          );
        await audit(tx, actorId, "reform.range.update", cmd.id, {
          category,
          version,
          before: previous,
          after: range,
        });
      }
      return { id: cmd.id, version };
    }
    const version = cmd.version + 1;
    const [saved] = await rows(
      tx,
      sql`UPDATE game_reform_criteria_draft SET version=${version},draft=${JSON.stringify(cmd.criteria)}
      WHERE id=1 AND version=${cmd.version} RETURNING version`,
    );
    if (!saved) stale();
    if (cmd.action === "publishCriteria") {
      const enabled = cmd.criteria.filter((item) => item.active);
      if (enabled.reduce((sum, item) => sum + item.points, 0) !== 100)
        throw new RequestError(
          400,
          "Сумма баллов активных критериев должна составлять 100.",
        );
      await tx.execute(
        sql`INSERT INTO game_reform_criteria_versions VALUES(${version},${actorId},${now})`,
      );
      for (const criterion of enabled)
        await tx.execute(sql`INSERT INTO game_reform_criteria
        VALUES(${version},${criterion.id},${criterion.name},${criterion.description},${criterion.points},${criterion.position})`);
      await audit(tx, actorId, "reform.criteria.publish", "reform-criteria", {
        version,
        count: enabled.length,
      });
    }
    return { version };
  });
}

export async function saveReformResult(
  tx: Executor,
  actor: Account | null,
  context: {
    stateId: string;
    orderId: string;
    orderRevision: number;
    turnId: string;
    verdictId: string;
    verdictRevision: number;
    actorId: string;
  },
  evaluation?: Evaluation,
) {
  const {
    stateId,
    orderId,
    orderRevision,
    turnId,
    verdictId,
    verdictRevision,
    actorId,
  } = context;
  const [previous] =
    verdictRevision > 1
      ? await rows<{ result: string; evaluator_id: string }>(
          tx,
          sql`
    SELECT result,evaluator_id FROM game_reform_results WHERE verdict_id=${verdictId} AND verdict_revision=${verdictRevision - 1}`,
        )
      : [];
  if (!evaluation && !previous) return;
  let result: ReformResult;
  if (!evaluation) {
    result = JSON.parse(previous.result);
  } else {
    requirePermission(actor, "reforms.evaluate");
    requirePermission(actor, "orders.review");
    if (evaluation.outcome === "REJECTED") result = evaluation;
    else {
      const { category, score } = evaluation;
      const criteria = await publishedCriteria(tx);
      const [metric] = await rows<
        MetricRow & { minimum: number; maximum: number }
      >(
        tx,
        sql`
        SELECT m.*,r.minimum,r.maximum FROM game_reform_metrics m JOIN game_reform_ranges r ON r.metric_id=m.id
        WHERE m.id=${evaluation.metricId} AND m.active=1 AND r.category=${category} AND r.enabled=1`,
      );
      if (
        !criteria ||
        criteria.version !== evaluation.criteriaVersion ||
        !metric ||
        metric.version !== evaluation.metricVersion
      )
        stale();
      result = {
        outcome: "GRANTED",
        category,
        score,
        maxScore: 100,
        metricId: metric.id,
        metricName: metric.name,
        metricVersion: metric.version,
        binding: metric.binding,
        units: metric.units,
        dimension: metric.dimension,
        direction: metric.direction,
        min: metric.minimum,
        max: metric.maximum,
        effect: calculateEffect(
          score,
          metric.minimum,
          metric.maximum,
          metric.direction,
        ),
        criteriaVersion: criteria.version,
        criteria: criteria.criteria,
      };
    }
  }
  const grant = result.outcome === "GRANTED" ? result : null;
  await tx.execute(sql`INSERT INTO game_reform_results VALUES(${verdictId},${verdictRevision},${orderId},
    ${orderRevision},${stateId},${turnId},${evaluation ? actorId : previous.evaluator_id},${grant?.metricId ?? null},
    ${grant?.criteriaVersion ?? null},${result.outcome},${JSON.stringify(result)},${now})`);
  if (evaluation) {
    const metadata = {
      orderId,
      turnId,
      orderRevision,
      verdictId,
      verdictRevision,
      category: result.category,
      outcome: result.outcome,
      score: grant?.score,
      metricId: grant?.metricId,
      effect: grant?.effect,
    };
    await audit(
      tx,
      actorId,
      verdictRevision > 1 ? "order.reform.correct" : "order.reform.publish",
      stateId,
      metadata,
    );
    if (grant && verdictRevision === 1)
      await audit(tx, actorId, "order.reform.grant", stateId, metadata);
  }
}

export async function stateReformEffects(
  actorId: string,
  stateId: string,
  page: number,
) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    const state = await findState(stateId, actor, tx);
    if (
      !state ||
      !(
        allows(actor, "orders.read.all") ||
        (state.membership &&
          allows(actor, "reforms.read") &&
          allows(actor, "orders.read.own"))
      )
    )
      return null;
    const effects = await rows<{
      result: string;
      title: string;
      order_id: string;
      turn: number;
      published_at: string;
    }>(
      tx,
      sql`
      SELECT r.result,r.order_id,r.published_at,t.number AS turn,o.title
      FROM game_reform_results r JOIN game_verdicts v ON v.id=r.verdict_id AND v.revision=r.verdict_revision
      JOIN game_turns t ON t.id=r.turn_id JOIN game_order_revisions o ON o.order_id=r.order_id AND o.revision=r.order_revision
      WHERE r.state_id=${stateId} AND r.outcome='GRANTED' ORDER BY r.published_at DESC,r.verdict_id
      LIMIT 31 OFFSET ${(page - 1) * 30}`,
    );
    return {
      state,
      effects: effects.map((entry) => ({
        ...entry,
        result: JSON.parse(entry.result) as Extract<
          ReformResult,
          { outcome: "GRANTED" }
        >,
      })),
    };
  }, "read");
}
