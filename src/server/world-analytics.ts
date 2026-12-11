import { RequestError } from "@/server/http";
import { z } from "zod";
import { allows, type Account } from "@/domain/accounts";
import {
  metricIds,
  metrics,
  defaultVisibility,
  summaryMetrics,
  comparisonMetrics,
  type MetricId,
  type Visibility,
} from "@/domain/world-analytics";
import { audit, loadAccount, requirePermission } from "./accounts";
import { rows, sql, transaction, type Executor } from "./db";

const pageSize = 25;
const historySize = 30;
const allowedSnapshotVersion = 2;

type Policy = { metric_id: MetricId; visibility: Visibility; revision: number };
type Turn = {
  id: string;
  number: number;
  name: string | null;
  start_year: number;
  end_year: number;
  status: "ACTIVE" | "COMPLETED";
};
type Option = { id: string; name: string; mine: number };
export type RankingRow = Option & {
  value: number | null;
  rank: number | null;
  delta: number | null;
  rank_delta: number | null;
};
export type WorldPoint = {
  id: string;
  turn: number;
  value: number;
  rank: number;
  sample: number;
};
export type ComparisonRow = Option & {
  values: Partial<Record<MetricId, number | null>>;
};

export const analyticsQuery = z.object({
  turn: z.uuid().optional(),
  metric: z.enum(metricIds).optional(),
  q: z.string().trim().max(120).optional(),
  order: z.enum(["high", "low"]).optional(),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  focus: z.uuid().optional(),
  history: z.uuid().optional(),
  compare: z.array(z.uuid()).max(4).optional(),
});

async function policies(tx: Executor) {
  const values = await rows<Policy>(
    tx,
    sql`SELECT metric_id,visibility,revision FROM game_metric_visibility`,
  );
  const assigned = new Map(values.map((item) => [item.metric_id, item]));
  return metricIds.map(
    (id) =>
      assigned.get(id) ?? {
        metric_id: id,
        visibility: defaultVisibility,
        revision: 0,
      },
  );
}

function permitted(actor: Account | null, policy: Policy) {
  switch (policy.visibility) {
    case "OFF":
      return false;
    case "PUBLIC":
      return true;
    case "PLAYER":
      return (
        actor !== null && !actor.suspended && actor.roles.includes("PLAYER")
      );
    case "ADMIN":
      return (
        allows(actor, metrics[policy.metric_id].permission) &&
        allows(actor, "reports.read.all") &&
        allows(actor, "economy.read.all")
      );
  }
}

async function visibleMetrics(tx: Executor, actor: Account | null) {
  const visible = new Set(
    (await policies(tx))
      .filter((policy) => permitted(actor, policy))
      .map((policy) => policy.metric_id),
  );
  // Prevention of exact recovery from the other two sides of an identity.
  const identities: readonly (readonly MetricId[])[] = [
    ["population", "domainPopulation", "vassalPopulation"],
    ["income", "expenses", "net"],
    ["population", "populationGrowth", "populationRate"],
  ];
  let changed: boolean;
  do {
    changed = false;
    for (const identity of identities) {
      const members = identity.filter((id) => visible.has(id));
      if (members.length === 2) {
        visible.delete(members[1]);
        changed = true;
      }
    }
  } while (changed);
  return [...visible];
}

function expression(id: MetricId) {
  const { formula } = metrics[id];
  function field(column: string, path: string) {
    return sql`json_extract(r.${sql.identifier(column)},${path})`;
  }
  if ("sum" in formula) {
    return sql.join(
      formula.sum.map(([column, path]) => field(column, path)),
      sql` + `,
    );
  }
  const starting = sql`(${field("report_input", "$.domain.population")} + ${field("report_input", "$.vassals.population")})`;
  const closing = sql`(${field("report_final", "$.domain.population")} + ${field("report_final", "$.vassals.population")})`;
  return formula.growth === "absolute"
    ? sql`(${closing} - ${starting})`
    : sql`((${closing} - ${starting}) * 1.0 / nullif(${starting},0))`;
}

// Only public catalogue states are eligible, including for employees. The
// authorization of each metric happens before any ranking or projection.
function cohort(actor: Account | null) {
  return sql`SELECT s.id,s.name,
    EXISTS(SELECT 1 FROM game_state_members m WHERE m.state_id=s.id AND m.user_id=${actor?.id ?? null}) AS mine,
    first.number AS first_number
    FROM game_states s JOIN game_report_enrollment e ON e.state_id=s.id
    JOIN game_turns first ON first.id=e.first_turn_id WHERE s.status='ACTIVE'`;
}
const turnFields = sql`id,number,name,start_year,end_year,status`;
const started = sql`status IN ('ACTIVE','COMPLETED')`;

function ranked(
  actor: Account | null,
  id: MetricId,
  turns: ReturnType<typeof sql>,
) {
  return sql`
    WITH cohort AS (${cohort(actor)}),
    entries AS (
      SELECT c.id,c.name,c.mine,t.number AS turn,${expression(id)} AS value
      FROM game_turns t JOIN cohort c ON c.first_number<=t.number
      LEFT JOIN game_reports r ON r.state_id=c.id AND r.turn_id=t.id AND r.status='COMPLETED' AND r.model_version=${allowedSnapshotVersion}
      WHERE t.status IN ('ACTIVE','COMPLETED') AND ${turns}
    ), ranked AS (
      SELECT *, CASE WHEN value IS NOT NULL THEN rank() OVER(PARTITION BY turn ORDER BY value DESC NULLS LAST) END AS rank,
        count(value) OVER(PARTITION BY turn) AS sample
      FROM entries
    )
  `;
}

function matchName(q: string) {
  if (!q) return sql`1`;
  const upper = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ";
  return sql`instr((WITH RECURSIVE letters(position,label) AS (
    SELECT 1,lower(c.name) UNION ALL
    SELECT position+1,replace(label,substr(${upper},position,1),substr(${upper.toLowerCase()},position,1))
    FROM letters WHERE position<=${upper.length}
  ) SELECT label FROM letters WHERE position=${upper.length + 1}),${q.toLowerCase()})>0`;
}

export async function readWorldAnalytics(actorId: string | null, raw: unknown) {
  const query = analyticsQuery.parse(raw);
  return transaction(async (tx) => {
    const actor = actorId ? await loadAccount(actorId, tx) : null;
    const visible = await visibleMetrics(tx, actor);
    const turns = await rows<Turn>(
      tx,
      sql`SELECT ${turnFields} FROM game_turns WHERE ${started} ORDER BY number DESC LIMIT 100`,
    );
    const selected = query.turn
      ? (turns.find((t) => t.id === query.turn) ??
        (
          await rows<Turn>(
            tx,
            sql`SELECT ${turnFields} FROM game_turns WHERE id=${query.turn} AND ${started}`,
          )
        )[0] ??
        null)
      : (turns[0] ?? null);
    // Explicit inaccessible metrics return a neutral selection, never a hidden row.
    const id = query.metric
      ? visible.includes(query.metric)
        ? query.metric
        : null
      : (visible[0] ?? null);
    const page = query.page ?? 1;
    const empty = {
      visible,
      turns,
      selected,
      metric: id,
      page,
      list: [] as RankingRow[],
      eligible: null as number | null,
      sample: null as number | null,
      fresh: null as string | null,
      totals: {} as Partial<Record<MetricId, number | null>>,
      states: [] as Option[],
      mine: [] as Option[],
      history: [] as WorldPoint[],
      comparison: [] as ComparisonRow[],
      trends: [] as WorldPoint[],
      world: [] as WorldPoint[],
      focus: null as string | null,
      historyState: null as Option | null,
    };
    if (!selected || !visible.length) return empty;
    const period = selected.number;
    const allowedSummary = summaryMetrics.filter((id) => visible.includes(id));
    const [totals] = await rows<
      Partial<Record<MetricId, number | null>> & {
        eligible: number;
        fresh: string | null;
      }
    >(
      tx,
      sql`
      WITH cohort AS (${cohort(actor)})
      SELECT count(*) AS eligible,max(r.submitted_at) AS fresh
        ${
          allowedSummary.length
            ? sql`,${sql.join(
                allowedSummary.map(
                  (id) => sql`sum(${expression(id)}) AS ${sql.identifier(id)}`,
                ),
                sql`,`,
              )}`
            : sql``
        }
      FROM cohort c LEFT JOIN game_reports r ON r.state_id=c.id AND r.turn_id=${selected.id}
        AND r.status='COMPLETED' AND r.model_version=${allowedSnapshotVersion}
      WHERE c.first_number<=${period}
    `,
    );
    const selectors = await rows<Option>(
      tx,
      sql`SELECT id,name,mine FROM (${cohort(actor)}) WHERE first_number<=${period}
      ORDER BY mine DESC,name,id LIMIT 200`,
    );
    const chosen = [...new Set(query.compare ?? [])];
    const visibleComparison = comparisonMetrics.filter((id) =>
      visible.includes(id),
    );
    const availableComparison =
      chosen.length >= 2 && visibleComparison.length
        ? (
            await rows<Option & Record<string, number | string | null>>(
              tx,
              sql`
        SELECT c.id,c.name,c.mine,${sql.join(
          visibleComparison.map(
            (id) => sql`${expression(id)} AS ${sql.identifier(id)}`,
          ),
          sql`,`,
        )}
        FROM (${cohort(actor)}) c LEFT JOIN game_reports r ON r.state_id=c.id AND r.turn_id=${selected.id}
          AND r.status='COMPLETED' AND r.model_version=${allowedSnapshotVersion}
        WHERE c.first_number<=${period} AND c.id IN (${sql.join(
          chosen.map((state) => sql`${state}`),
          sql`,`,
        )})
      `,
            )
          ).map(({ id, name, mine, ...values }) => ({
            id,
            name,
            mine,
            values: values as ComparisonRow["values"],
          }))
        : [];
    const comparison =
      availableComparison.length >= 2 ? availableComparison : [];
    const selectorIds = new Set(selectors.map((state) => state.id));
    const options = [
      ...selectors,
      ...comparison
        .filter((state) => !selectorIds.has(state.id))
        .map(({ id, name, mine }) => ({ id, name, mine })),
    ];
    const output = {
      ...empty,
      eligible: totals.eligible,
      fresh: totals.fresh,
      totals: Object.fromEntries(allowedSummary.map((id) => [id, totals[id]])),
      states: options,
      mine: selectors.filter((state) => state.mine),
      comparison,
    };
    if (!id) return output;
    const base = ranked(actor, id, sql`t.number IN (${period},${period - 1})`);
    const sort =
      query.order === "low"
        ? sql`c.value ASC NULLS LAST`
        : sql`c.value DESC NULLS LAST`;
    const filter = matchName(query.q ?? "");
    const [meta] = await rows<{
      sample: number;
      position: number | null;
      focus: string | null;
    }>(
      tx,
      sql`
      ${base}, filtered AS (
        SELECT id,row_number() OVER(ORDER BY ${sort},c.name,c.id) AS position
        FROM ranked c WHERE c.turn=${period} AND ${filter}
      )
      SELECT coalesce((SELECT max(sample) FROM ranked WHERE turn=${period}),0) AS sample,
        (SELECT position FROM filtered WHERE id=${query.focus ?? null}) AS position,
        (SELECT id FROM filtered WHERE id=${query.focus ?? null}) AS focus
    `,
    );
    const currentPage = meta.position
      ? Math.ceil(meta.position / pageSize)
      : page;
    const list = await rows<RankingRow>(
      tx,
      sql`
      ${base} SELECT c.id,c.name,c.mine,c.value,c.rank,c.value-p.value AS delta,p.rank-c.rank AS rank_delta
      FROM ranked c LEFT JOIN ranked p ON p.turn=${period - 1} AND p.id=c.id
      WHERE c.turn=${period} AND ${filter} ORDER BY ${sort},c.name,c.id LIMIT ${pageSize + 1} OFFSET ${(currentPage - 1) * pageSize}
    `,
    );
    const historyState = query.history
      ? ((
          await rows<Option>(
            tx,
            sql`SELECT id,name,mine FROM (${cohort(actor)}) WHERE id=${query.history} AND first_number<=${period}`,
          )
        )[0] ?? null)
      : (output.mine[0] ?? null);
    const chartIds = [
      ...new Set([
        ...(historyState ? [historyState.id] : []),
        ...comparison.map((state) => state.id),
      ]),
    ];
    const worldSeries = allowedSummary.includes(id);
    const points =
      chartIds.length || worldSeries
        ? await rows<WorldPoint>(
            tx,
            sql`
      ${ranked(actor, id, sql`t.number BETWEEN ${Math.max(1, period - historySize + 1)} AND ${period}`)}
      SELECT id,turn,value,rank,sample FROM ranked WHERE value IS NOT NULL AND
        ${
          chartIds.length
            ? sql`id IN (${sql.join(
                chartIds.map((state) => sql`${state}`),
                sql`,`,
              )})`
            : sql`0`
        }
      ${
        worldSeries
          ? sql`UNION ALL SELECT 'world',turn,sum(value),0,max(sample)
        FROM ranked WHERE value IS NOT NULL GROUP BY turn`
          : sql``
      }
      ORDER BY turn,id
    `,
          )
        : [];
    return {
      ...output,
      page: currentPage,
      list,
      sample: meta.sample,
      focus: meta.focus,
      historyState,
      world: points.filter((point) => point.id === "world"),
      history: points.filter((point) => point.id === historyState?.id),
      trends: points.filter((point) =>
        comparison.some((state) => state.id === point.id),
      ),
    };
  }, "read");
}

export async function readAnalyticsSettings(actorId: string) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    if (!allows(actor, "analytics.settings")) return null;
    return policies(tx);
  }, "read");
}

const visibilityChange = z.strictObject({
  metric: z.enum(metricIds),
  visibility: z.enum(["OFF", "PUBLIC", "PLAYER", "ADMIN"]),
  revision: z.number().int().min(0),
  confirmed: z.boolean(),
});

export async function updateMetricVisibility(actorId: string, raw: unknown) {
  const change = visibilityChange.parse(raw);
  return transaction(async (tx) => {
    requirePermission(await loadAccount(actorId, tx), "analytics.settings");
    const [before] = await rows<Policy>(
      tx,
      sql`SELECT metric_id,visibility,revision FROM game_metric_visibility WHERE metric_id=${change.metric}`,
    );
    const previous = before?.visibility ?? defaultVisibility;
    if ((before?.revision ?? 0) !== change.revision)
      throw new RequestError(409, "Конфликт настроек. Обновите страницу.");
    if (previous === change.visibility) return { revision: change.revision };
    if (
      (change.visibility === "PUBLIC" || change.visibility === "PLAYER") &&
      !change.confirmed
    )
      throw new RequestError(400, "Подтвердите раскрытие показателя.");
    await tx.execute(sql`
      INSERT INTO game_metric_visibility(metric_id,visibility,revision) VALUES(${change.metric},${change.visibility},1)
      ON CONFLICT(metric_id) DO UPDATE SET visibility=excluded.visibility,revision=game_metric_visibility.revision+1
    `);
    await audit(tx, actorId, "analytics.visibility", change.metric, {
      from: previous,
      to: change.visibility,
    });
    return { revision: change.revision + 1 };
  });
}

export async function readWorldPositions(
  actorId: string | null,
  stateId: string,
  turnId?: string,
) {
  return transaction(async (tx) => {
    const actor = actorId ? await loadAccount(actorId, tx) : null;
    const positionMetrics: MetricId[] = [
      "population",
      "treasury",
      "taxes",
      "technology",
    ];
    const ids = (await visibleMetrics(tx, actor)).filter((metric) =>
      positionMetrics.includes(metric),
    );
    if (!ids.length) return null;
    const [selected] = await rows<Turn>(
      tx,
      sql`SELECT ${turnFields} FROM game_turns WHERE ${started}
      AND ${turnId ? sql`id=${turnId}` : sql`1`} ORDER BY number DESC LIMIT 1`,
    );
    if (!selected) return null;
    const values = await rows<{
      metric: MetricId;
      rank: number;
      rank_delta: number | null;
      sample: number;
    }>(
      tx,
      sql.join(
        ids.map(
          (metric) => sql`
      SELECT * FROM (
        ${ranked(actor, metric, sql`t.number IN (${selected.number},${selected.number - 1})`)}
        SELECT ${metric} AS metric,c.rank,c.sample,p.rank-c.rank AS rank_delta
        FROM ranked c LEFT JOIN ranked p ON p.turn=${selected.number - 1} AND p.id=c.id
        WHERE c.id=${stateId} AND c.turn=${selected.number} AND c.rank IS NOT NULL
      )
    `,
        ),
        sql` UNION ALL `,
      ),
    );
    return { selected, values };
  }, "read");
}
