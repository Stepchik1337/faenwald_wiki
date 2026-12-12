import { createHash } from "node:crypto";
import { allows, type Account } from "@/domain/accounts";
import {
  compatibleOperations,
  configuredBounds,
  ruleInput,
  type ModifierContext,
  type Rule,
} from "@/domain/economy/modifiers";
import type { Metric } from "@/domain/reforms";
import { audit, loadAccount } from "./accounts";
import { rows, sql, transaction, type Executor } from "./db";
import { canReadEconomy, findState } from "./game-states";
import { modifiersForTurn } from "./game-effects";
import { RequestError } from "./http";

function canSetRules(actor: Account | null) {
  return (
    actor?.roles.includes("SUPERADMIN") && allows(actor, "effects.read.all")
  );
}

type RuleRow = Omit<Rule, "metricId" | "enabled"> & {
  metric_id: string;
  enabled: number;
};
function ruleFromRow({ metric_id, enabled, ...rule }: RuleRow): Rule {
  return { ...rule, metricId: metric_id, enabled: Boolean(enabled) };
}

function selectedRules(turn: number) {
  return sql`SELECT r.* FROM game_economy_modifier_rules r WHERE r.version=(
    SELECT rev.version FROM game_economy_modifier_rules rev WHERE rev.metric_id=r.metric_id AND rev.turn<=${turn}
    ORDER BY rev.turn DESC,rev.version DESC LIMIT 1
  )`;
}

export async function modifierContext(
  tx: Executor,
  stateId: string,
  turn: number,
): Promise<ModifierContext> {
  const effects = await modifiersForTurn(tx, { stateId, turn });
  if (!effects.length) return { turn, revision: null, effects: [] };
  const keys = JSON.stringify([
    ...new Set(effects.map((effect) => effect.metric_id)),
  ]);
  const configured = await rows<RuleRow>(
    tx,
    sql`${selectedRules(turn)} AND r.metric_id IN (SELECT value FROM json_each(${keys}))`,
  );
  const rules = new Map(
    configured.map((rule) => [rule.metric_id, ruleFromRow(rule)]),
  );
  const revision = createHash("sha256")
    .update(
      JSON.stringify([
        turn,
        effects.map((effect) => [
          effect.effect_id,
          effect.version,
          rules.get(effect.metric_id)?.version ?? 0,
        ]),
      ]),
    )
    .digest("hex");
  return {
    turn,
    revision,
    effects: effects.map((effect) => ({
      id: effect.effect_id,
      version: effect.version,
      metricId: effect.metric_id,
      metric: effect.metric_name,
      units: effect.units,
      dimension: effect.dimension,
      signed:
        effect.direction === "DECREASE" ? -effect.magnitude : effect.magnitude,
      name: effect.name,
      source: effect.source,
      verdictId: effect.verdict_id,
      verdictRevision: effect.verdict_revision,
      rule: rules.get(effect.metric_id) ?? null,
    })),
  };
}

export function visibleModifiers(
  context: ModifierContext,
  actor: Account | null,
  member: boolean,
): ModifierContext {
  const effects =
    allows(actor, "effects.read.all") ||
    (member && allows(actor, "effects.read.own"));
  const orders =
    allows(actor, "orders.read.all") ||
    (member && allows(actor, "orders.read.own"));
  return {
    ...context,
    effects: context.effects.map((effect) =>
      effects && (effect.source !== "REFORM" || orders)
        ? effect
        : {
            ...effect,
            name: null,
            source: null,
            verdictId: null,
            verdictRevision: null,
          },
    ),
  };
}

export async function readCalculatorModifiers(
  actorId: string,
  stateId: string,
) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    const state = await findState(stateId, actor, tx);
    if (!state || !canReadEconomy(actor, state)) return undefined;
    const [active] = await rows<{ number: number }>(
      tx,
      sql`SELECT number FROM game_turns WHERE status='ACTIVE'`,
    );
    if (!active) return undefined;
    return visibleModifiers(
      await modifierContext(tx, stateId, active.number),
      actor,
      Boolean(state.membership),
    );
  }, "read");
}

export async function readModifierRules(actorId: string) {
  return transaction(async (tx) => {
    if (!canSetRules(await loadAccount(actorId, tx))) return null;
    const [active] = await rows<{ number: number }>(
      tx,
      sql`SELECT number FROM game_turns WHERE status='ACTIVE'`,
    );
    const metrics = await rows<
      Pick<Metric, "id" | "name" | "units" | "dimension">
    >(
      tx,
      sql`
      SELECT id,name,units,dimension FROM game_reform_metrics WHERE active=1
      OR EXISTS(SELECT 1 FROM game_economy_modifier_rules WHERE metric_id=id)
      ORDER BY name,id`,
    );
    const rules = await rows<RuleRow>(tx, selectedRules(active?.number ?? 0));
    return {
      turn: active?.number ?? null,
      metrics,
      rules: rules.map(ruleFromRow),
    };
  }, "read");
}

export async function saveModifierRule(actorId: string, raw: unknown) {
  const { expectedVersion, ...data } = ruleInput.parse(raw);
  return transaction(async (tx) => {
    if (!canSetRules(await loadAccount(actorId, tx)))
      throw new RequestError(403, "Настройки доступны ординарию.");
    const [active] = await rows<{ number: number }>(
      tx,
      sql`SELECT number FROM game_turns WHERE status='ACTIVE'`,
    );
    if (!active)
      throw new RequestError(400, "Сначала запустите игровой календарь.");
    const [metric] = await rows<Pick<Metric, "units" | "dimension">>(
      tx,
      sql`SELECT units,dimension FROM game_reform_metrics WHERE id=${data.metricId}`,
    );
    const [previous] = await rows<RuleRow>(
      tx,
      sql`SELECT * FROM game_economy_modifier_rules WHERE metric_id=${data.metricId} ORDER BY version DESC LIMIT 1`,
    );
    if (!metric) throw new RequestError(400, "Показатель недоступен.");
    if ((previous?.version ?? 0) !== expectedVersion)
      throw new RequestError(409, "Правило изменилось. Обновите страницу.");
    if (
      data.enabled &&
      (!compatibleOperations(data.field, metric.units).includes(
        data.operation,
      ) ||
        !configuredBounds(data.field, data.min, data.max).valid)
    )
      throw new RequestError(
        400,
        "Операция или пределы несовместимы с выбранной привязкой.",
      );
    const version = expectedVersion + 1;
    await tx.execute(sql`INSERT INTO game_economy_modifier_rules
      (metric_id,version,turn,enabled,target,field,operation,min,max,units,dimension)
      VALUES(${data.metricId},${version},${active.number},${Number(data.enabled)},${data.target},${data.field},
      ${data.operation},${data.min},${data.max},${metric.units},${metric.dimension})`);
    await audit(tx, actorId, "effect.economy.rule", data.metricId, {
      version,
      turn: active.number,
      enabled: data.enabled,
    });
    return { version };
  });
}
