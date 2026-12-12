import { RequestError } from "@/server/http";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { allows, type Account } from "@/domain/accounts";
import { modelVersion } from "@/domain/game-states";
import {
  previewReport,
  previewModifiedReport,
  reportInput,
  reportOutcome,
  withReportBaseline,
} from "@/domain/game-reports";
import {
  emptyModifiers,
  type ModifierContext,
} from "@/domain/economy/modifiers";
import { modifierContext, visibleModifiers } from "./economy-modifiers";
import type { StateEconomyInput } from "@/domain/economy/types";
import type { GameTurn } from "@/domain/game-turns";
import { audit, loadAccount, requirePermission } from "./accounts";
import { findState, type GameState, type SavedEconomy } from "./game-states";
import { rows, sql, now, transaction, type Executor } from "./db";

export type GameReport = {
  id: string;
  state_id: string;
  turn_id: string;
  author_id: string;
  status: "DRAFT" | "COMPLETED";
  version: number;
  economy_version: number;
  model_version: number;
  updated_at: string;
  submitted_at: string | null;
  report_baseline: StateEconomyInput;
  report_input: StateEconomyInput;
  modifier_revision: string | null;
  report_result:
    | (ReturnType<typeof previewReport> & {
        modifiers?: {
          context: ModifierContext;
          effective: Pick<StateEconomyInput, "domain" | "vassals">;
          baselineTotals: ReturnType<typeof previewReport>["totals"];
          changes: Omit<
            ReturnType<
              typeof previewModifiedReport
            >["impact"]["changes"][number],
            "effects"
          >[];
        };
      })
    | null;
  report_final: StateEconomyInput | null;
};

const expectedVersion = z.number().int().positive();
const revision = z
  .string()
  .regex(/^[a-f0-9]{64}$/)
  .nullable()
  .optional();
export const reportCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), turnId: z.uuid() }),
  z.strictObject({
    action: z.literal("save"),
    turnId: z.uuid(),
    version: expectedVersion,
    input: z.unknown(),
    modifierRevision: revision,
  }),
  z.strictObject({
    action: z.literal("submit"),
    turnId: z.uuid(),
    version: expectedVersion,
    input: z.unknown(),
    modifierRevision: revision,
    confirmed: z.literal(true),
  }),
  z.strictObject({ action: z.literal("enroll"), turnId: z.uuid() }),
]);

export function canReadReports(account: Account | null, state: GameState) {
  return (
    allows(account, "reports.read.all") ||
    Boolean(state.membership && allows(account, "reports.read.own"))
  );
}

function canWriteReport(account: Account | null, state: GameState) {
  return (
    state.status === "ACTIVE" &&
    Boolean(state.membership) &&
    allows(account, "reports.submit") &&
    canReadReports(account, state)
  );
}

export type Cycle = {
  first_number: number;
  next_number: number;
  active_number: number;
  next_id: string | null;
  next_status: GameTurn["status"] | null;
  draft_id: string | null;
  overdue: number;
};

export const cycleSelect = sql`
  SELECT e.state_id, f.number AS first_number, coalesce(p.number+1,f.number) AS next_number,
    a.number AS active_number, n.id AS next_id, n.status AS next_status,
    d.id AS draft_id, max(0,a.number-coalesce(p.number+1,f.number)) AS overdue
  FROM game_report_enrollment e JOIN game_turns f ON f.id=e.first_turn_id
  JOIN game_turns a ON a.status='ACTIVE'
  LEFT JOIN game_state_turn_progress g ON g.state_id=e.state_id
  LEFT JOIN game_turns p ON p.id=g.last_completed_turn_id
  LEFT JOIN game_turns n ON n.number=coalesce(p.number+1,f.number) AND n.status!='PLANNED'
  LEFT JOIN game_reports d ON d.state_id=e.state_id AND d.turn_id=n.id AND d.status='DRAFT'
`;

async function cycle(tx: Executor, stateId: string) {
  return (
    (
      await rows<Cycle>(tx, sql`${cycleSelect} WHERE e.state_id=${stateId}`)
    )[0] ?? null
  );
}

export async function readReportSummary(
  state: GameState,
  account: Account | null,
) {
  if (!canReadReports(account, state)) return null;
  if (!account) return null;
  return transaction(async (tx) => {
    const current = await loadAccount(account.id, tx);
    const fresh = await findState(state.id, current, tx);
    if (!fresh || !canReadReports(current, fresh)) return null;
    return {
      cycle: await cycle(tx, state.id),
      editable: canWriteReport(current, fresh),
    };
  }, "read");
}

function redactReport(
  report: GameReport,
  actor: Account | null,
  member: boolean,
): GameReport {
  const snapshot = report.report_result?.modifiers;
  if (!snapshot) return report;
  return {
    ...report,
    report_result: {
      ...report.report_result!,
      modifiers: {
        ...snapshot,
        context: visibleModifiers(snapshot.context, actor, member),
      },
    },
  };
}

export async function readReport(
  actorId: string,
  stateId: string,
  turnId: string,
) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    const state = await findState(stateId, actor, tx);
    if (!state || !canReadReports(actor, state)) return null;
    const [turn] = await rows<GameTurn>(
      tx,
      sql`SELECT * FROM game_turns WHERE id=${turnId} AND status!='PLANNED'`,
    );
    if (!turn) return null;
    const [report] = await rows<GameReport>(
      tx,
      sql`SELECT * FROM game_reports WHERE state_id=${stateId} AND turn_id=${turnId}`,
    );
    const status = await cycle(tx, stateId);
    const editable =
      status?.next_id === turnId &&
      canWriteReport(actor, state) &&
      (!report || report.model_version === modelVersion);
    if (!report && !editable) return null;
    const modifiers =
      report?.status === "COMPLETED"
        ? emptyModifiers
        : visibleModifiers(
            await modifierContext(tx, stateId, turn.number),
            actor,
            Boolean(state.membership),
          );
    return {
      state,
      turn,
      report: report && redactReport(report, actor, Boolean(state.membership)),
      editable,
      cycle: status,
      modifiers,
    };
  }, "read");
}

export async function changeReport(
  actorId: string,
  stateId: string,
  raw: unknown,
) {
  const cmd = reportCommand.parse(raw);
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    const state = await findState(stateId, actor, tx);
    if (!state || !canReadReports(actor, state))
      throw new RequestError(403, "Доступ запрещён");
    if (cmd.action === "enroll") {
      requirePermission(actor, "reports.read.all");
      requirePermission(actor, "reports.correct");
      const [turn] = await rows<GameTurn>(
        tx,
        sql`SELECT * FROM game_turns WHERE id=${cmd.turnId} AND status!='PLANNED'`,
      );
      const [started] = await rows(
        tx,
        sql`SELECT 1 FROM game_reports WHERE state_id=${stateId}
        UNION ALL SELECT 1 FROM game_state_turn_progress WHERE state_id=${stateId} LIMIT 1`,
      );
      if (!turn || started || state.status !== "ACTIVE")
        throw new RequestError(
          400,
          "Исходный ход можно выбрать до создания первого отчёта.",
        );
      await tx.execute(sql`INSERT INTO game_report_enrollment(state_id,first_turn_id) VALUES(${stateId},${turn.id})
        ON CONFLICT(state_id) DO UPDATE SET first_turn_id=excluded.first_turn_id`);
      return { enrolled: true };
    }
    if (!canWriteReport(actor, state))
      throw new RequestError(403, "Доступ запрещён");

    const [existing] = await rows<GameReport>(
      tx,
      sql`SELECT * FROM game_reports WHERE state_id=${stateId} AND turn_id=${cmd.turnId}`,
    );
    if (existing?.status === "COMPLETED") {
      if (
        cmd.action === "submit" &&
        cmd.version === existing.version - 1 &&
        JSON.stringify(
          withReportBaseline(
            reportInput.parse(cmd.input),
            existing.report_baseline,
          ),
        ) === JSON.stringify(existing.report_input)
      )
        return redactReport(existing, actor, Boolean(state.membership));
      throw new RequestError(409, "Конфликт: отчёт уже завершён.");
    }
    const progress = await cycle(tx, stateId);
    if (cmd.turnId !== progress?.next_id)
      throw new RequestError(
        409,
        "Конфликт: сначала завершите предыдущий доступный ход.",
      );
    const [economy] = await rows<SavedEconomy>(
      tx,
      sql`SELECT domain,vassals,treasury,version,model_version FROM game_state_economies WHERE state_id=${stateId}`,
    );
    if (!economy || economy.model_version !== modelVersion)
      throw new RequestError(400, "Версия экономики требует обновления.");

    const modifiers = await modifierContext(tx, stateId, progress.next_number);
    if (cmd.action === "create") {
      if (existing) return existing;
      const id = randomUUID();
      const baseline = JSON.stringify({
        domain: economy.domain,
        vassals: economy.vassals,
        treasury: economy.treasury,
      });
      const [created] = await rows<GameReport>(
        tx,
        sql`
        INSERT INTO game_reports(id,state_id,turn_id,author_id,economy_version,model_version,report_baseline,report_input,modifier_revision)
        VALUES(${id},${stateId},${cmd.turnId},${actorId},${economy.version},${modelVersion},${baseline},${baseline},${modifiers.revision}) RETURNING *
      `,
      );
      await audit(tx, actorId, "report.create", stateId, {
        reportId: id,
        turnId: cmd.turnId,
        turn: progress.next_number,
      });
      return created;
    }

    if (
      !existing ||
      existing.version !== cmd.version ||
      existing.economy_version !== economy.version ||
      existing.model_version !== modelVersion
    )
      throw new RequestError(
        409,
        "Конфликт версий. Загрузите последнее сохранение.",
      );
    if ((cmd.modifierRevision ?? null) !== modifiers.revision)
      throw new RequestError(
        409,
        "Игровые модификаторы или правила изменились. Проверьте обновлённый расчёт.",
      );
    const input = withReportBaseline(
      reportInput.parse(cmd.input),
      existing.report_baseline,
    );
    const serialized = JSON.stringify(input);
    if (cmd.action === "save") {
      if (
        serialized === JSON.stringify(existing.report_input) &&
        existing.modifier_revision === modifiers.revision
      )
        return existing;
      const [saved] = await rows<GameReport>(
        tx,
        sql`UPDATE game_reports SET report_input=${serialized},modifier_revision=${modifiers.revision},
        version=version+1,updated_at=${now} WHERE id=${existing.id} RETURNING *`,
      );
      return saved;
    }

    const { result, impact, baselineTotals } = previewModifiedReport(
      input,
      modifiers,
    );
    const final = reportOutcome(input, result);
    if (!final)
      throw new RequestError(
        400,
        [...result.domain.issues, ...result.vassals.issues, ...result.issues]
          .map((issue) => issue.message)
          .join(" ") || "Отчёт не прошёл проверку.",
      );
    const [savedEconomy] = await rows<{ version: number }>(
      tx,
      sql`UPDATE game_state_economies SET domain=${JSON.stringify(final.domain)},
      vassals=${JSON.stringify(final.vassals)},treasury=${JSON.stringify(final.treasury)},
      version=version+1,updated_at=${now} WHERE state_id=${stateId} AND version=${economy.version} RETURNING version`,
    );
    if (!savedEconomy)
      throw new RequestError(
        409,
        "Конфликт версий. Загрузите последнее сохранение.",
      );
    await tx.execute(
      sql`UPDATE game_states SET updated_at=${now} WHERE id=${stateId}`,
    );
    await tx.execute(sql`INSERT INTO game_state_turn_progress(state_id,last_completed_turn_id) VALUES(${stateId},${cmd.turnId})
      ON CONFLICT(state_id) DO UPDATE SET last_completed_turn_id=excluded.last_completed_turn_id`);
    const reportResult = {
      ...result,
      modifiers: {
        context: modifiers,
        baselineTotals,
        effective: {
          domain: impact.effective.domain,
          vassals: impact.effective.vassals,
        },
        changes: impact.changes.map(
          ({ effects: _effects, ...change }) => change,
        ),
      },
    };
    const [submitted] = await rows<GameReport>(
      tx,
      sql`UPDATE game_reports SET report_input=${serialized},
      report_result=${JSON.stringify(reportResult)},modifier_revision=${modifiers.revision},report_final=${JSON.stringify(final)},status='COMPLETED',
      version=version+1,updated_at=${now},submitted_at=${now}
      WHERE id=${existing.id} RETURNING *`,
    );
    await audit(tx, actorId, "report.submit", stateId, {
      reportId: existing.id,
      turnId: cmd.turnId,
      turn: progress.next_number,
    });
    return redactReport(submitted, actor, Boolean(state.membership));
  });
}

export type HistoryEntry = {
  id: string;
  turn_id: string;
  number: number;
  start_year: number;
  end_year: number;
  ends_at: string;
  completed_at: string | null;
  submitted_at: string;
  population: number;
  treasury: number;
  taxes: number;
  expenses: number;
  productivity: number;
  exploitation: number;
  technology: number;
  net: number;
};

export async function readReportHistory(
  actorId: string,
  stateId: string,
  offset: number,
  comparison: number[],
) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    const state = await findState(stateId, actor, tx);
    if (!state || !canReadReports(actor, state)) return null;
    const metrics = sql`SELECT r.id,t.id AS turn_id,t.number,t.start_year,t.end_year,t.ends_at,t.completed_at,r.submitted_at,
      json_extract(r.report_final,'$.domain.population')+json_extract(r.report_final,'$.vassals.population') AS population,
      json_extract(r.report_final,'$.treasury.opening') AS treasury,
      json_extract(r.report_result,'$.domain.result.tax')+json_extract(r.report_result,'$.vassals.result.tax') AS taxes,
      json_extract(r.report_result,'$.totals.expenses') AS expenses,
      coalesce(json_extract(r.report_result,'$.modifiers.effective.domain.productivity'),json_extract(r.report_final,'$.domain.productivity')) AS productivity,
      coalesce(json_extract(r.report_result,'$.modifiers.effective.domain.exploitation'),json_extract(r.report_final,'$.domain.exploitation')) AS exploitation,
      coalesce(json_extract(r.report_result,'$.modifiers.effective.domain.technology'),json_extract(r.report_final,'$.domain.technology')) AS technology,
      json_extract(r.report_result,'$.totals.net') AS net
      FROM game_reports r JOIN game_turns t ON t.id=r.turn_id WHERE r.state_id=${stateId} AND r.status='COMPLETED'`;
    return {
      state,
      cycle: await cycle(tx, stateId),
      editable: canWriteReport(actor, state),
      history: await rows<HistoryEntry>(
        tx,
        sql`${metrics} ORDER BY t.number DESC LIMIT 21 OFFSET ${offset}`,
      ),
      series: await rows<HistoryEntry>(
        tx,
        sql`${metrics} ORDER BY t.number DESC LIMIT 50`,
      ),
      compared: await rows<HistoryEntry>(
        tx,
        sql`${metrics} AND t.number IN (${comparison[0] ?? 0},${comparison[1] ?? 0}) ORDER BY t.number`,
      ),
    };
  }, "read");
}

export async function readReportingOffice(
  actorId: string,
  filter: string,
  offset: number,
) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    requirePermission(actor, "reports.read.all");
    requirePermission(actor, "reports.review");
    const result = await rows<{
      state_id: string;
      name: string;
      latest: number | null;
      next_id: string | null;
      latest_id: string | null;
      draft_id: string | null;
      overdue: number;
      status: string;
      activity: string | null;
      first_number: number | null;
      active_number: number | null;
    }>(
      tx,
      sql`
      WITH items AS (
        SELECT s.id AS state_id,s.name,p.number AS latest,p.id AS latest_id,n.id AS next_id,d.id AS draft_id,
          max(0,coalesce(a.number-coalesce(p.number+1,f.number),0)) AS overdue,
          f.number AS first_number,a.number AS active_number,
          (SELECT max(updated_at) FROM game_reports WHERE state_id=s.id) AS activity,
          CASE WHEN a.id IS NULL OR f.id IS NULL THEN 'none'
            WHEN n.id IS NULL THEN 'complete'
            WHEN d.id IS NOT NULL THEN 'draft'
            ELSE 'new' END AS status
        FROM game_states s
        LEFT JOIN game_report_enrollment e ON e.state_id=s.id
        LEFT JOIN game_turns f ON f.id=e.first_turn_id
        LEFT JOIN game_turns a ON a.status='ACTIVE'
        LEFT JOIN game_state_turn_progress g ON g.state_id=s.id
        LEFT JOIN game_turns p ON p.id=g.last_completed_turn_id
        LEFT JOIN game_turns n ON n.number=coalesce(p.number+1,f.number) AND n.status!='PLANNED'
        LEFT JOIN game_reports d ON d.state_id=s.id AND d.turn_id=n.id AND d.status='DRAFT'
        WHERE s.status='ACTIVE'
      )
      SELECT * FROM items WHERE ${filter === "overdue" ? sql`overdue>0` : filter ? sql`status=${filter}` : sql`1`}
      ORDER BY name,state_id LIMIT 41 OFFSET ${offset}`,
    );
    const canEnroll = allows(actor, "reports.correct");
    const turns = canEnroll
      ? await rows<Pick<GameTurn, "id" | "number">>(
          tx,
          sql`SELECT id,number FROM game_turns WHERE status!='PLANNED' ORDER BY number DESC LIMIT 100`,
        )
      : [];
    return { result, canEnroll, turns };
  }, "read");
}
