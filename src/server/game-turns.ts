import { RequestError } from "@/server/http";
import { randomUUID } from "node:crypto";
import {
  turnCommand,
  type GameTurn,
  type TurnCommand,
} from "../domain/game-turns";
import type { AuditAction } from "../domain/game-audit";
import { audit, loadAccount, requirePermission } from "./accounts";
import {
  db,
  rows,
  sql,
  transaction,
  type DatabaseEnv,
  type Executor,
} from "./db";

type Calendar = {
  years_per_turn: number;
  interval_hours: number;
  time_zone: string;
  paused_at: string | null;
  revision: number;
};

const iso = (ms: number) => new Date(ms).toISOString();
const shift = (date: string, ms: number) => iso(Date.parse(date) + ms);

async function calendar(tx: Executor) {
  return (
    await rows<Calendar>(tx, sql`SELECT * FROM game_calendar WHERE id=1`)
  )[0];
}

async function turn(tx: Executor, status: GameTurn["status"]) {
  return (
    await rows<GameTurn>(
      tx,
      sql`SELECT * FROM game_turns WHERE status=${status}`,
    )
  )[0];
}

export async function readTurnClock() {
  const [clock] = await rows<
    GameTurn & { timeZone: string; pausedAt: string | null }
  >(
    db,
    sql`SELECT t.*,c.time_zone AS timeZone,c.paused_at AS pausedAt
      FROM game_calendar c JOIN game_turns t ON t.status='ACTIVE' WHERE c.id=1`,
  );
  if (!clock) return null;
  const { timeZone, pausedAt, ...active } = clock;
  return { active, timeZone, pausedAt };
}

export async function readTurnOffice(actor: string, offset: number) {
  return transaction(async (tx) => {
    requirePermission(await loadAccount(actor, tx), "turns.manage");
    return {
      settings: await calendar(tx),
      active: await turn(tx, "ACTIVE"),
      planned: await turn(tx, "PLANNED"),
      history: await rows<GameTurn>(
        tx,
        sql`SELECT * FROM game_turns
        WHERE status='COMPLETED' ORDER BY number DESC LIMIT 41 OFFSET ${offset}`,
      ),
    };
  }, "read");
}

export async function readStateTurnProgress(tx: Executor, stateId: string) {
  return (
    (
      await rows<Pick<GameTurn, "id" | "number">>(
        tx,
        sql`
    SELECT t.id,t.number FROM game_state_turn_progress p
    JOIN game_turns t ON t.id=p.last_completed_turn_id WHERE p.state_id=${stateId}
  `,
      )
    )[0] ?? null
  );
}

async function log(
  tx: Executor,
  actor: string | null,
  action: AuditAction,
  id: string,
  changes: object,
) {
  if (actor) return audit(tx, actor, action, id, changes);
  await tx.execute(sql`INSERT INTO game_audit_system(id,action,object_id,changes)
    VALUES(${randomUUID()},${action},${id},${JSON.stringify(changes)})`);
}

async function plan(
  tx: Executor,
  active: GameTurn,
  settings: Calendar,
  actor: string | null,
) {
  const planned = await turn(tx, "PLANNED");
  const startsAt = active.ends_at;
  const endsAt = shift(startsAt, settings.interval_hours * 3_600_000);
  const endYear = active.end_year + settings.years_per_turn;
  if (planned) {
    await tx.execute(sql`UPDATE game_turns SET starts_at=${startsAt},ends_at=${endsAt},
      end_year=${endYear} WHERE id=${planned.id}`);
    return;
  }
  const id = randomUUID();
  await tx.execute(sql`INSERT INTO game_turns
    (id,number,start_year,end_year,starts_at,ends_at,status)
    VALUES (${id},${active.number + 1},${active.end_year},${endYear},
      ${startsAt},${endsAt},'PLANNED')`);
  await log(tx, actor, "turn.create", id, { number: active.number + 1 });
}

async function advance(
  tx: Executor,
  settings: Calendar,
  active: GameTurn,
  at: string,
  actor: string | null,
) {
  const planned = await turn(tx, "PLANNED");
  if (!planned || planned.number !== active.number + 1)
    throw new RequestError(400, "Нарушена последовательность ходов.");
  const startsAt = actor ? at : active.ends_at;
  const endsAt = shift(startsAt, settings.interval_hours * 3_600_000);

  await tx.execute(
    sql`UPDATE game_turns SET status='COMPLETED',completed_at=${at} WHERE id=${active.id}`,
  );
  await tx.execute(sql`UPDATE game_turns SET status='ACTIVE',starts_at=${startsAt},ends_at=${endsAt}
    WHERE id=${planned.id}`);
  await tx.execute(sql`UPDATE game_calendar SET revision=revision+1,
    paused_at=${settings.paused_at && at} WHERE id=1`);
  if (actor)
    await log(tx, actor, "turn.force_advance", active.id, {
      nextTurnId: planned.id,
    });
  await log(tx, actor, "turn.complete", active.id, { number: active.number });
  await log(tx, actor, "turn.start", planned.id, { number: planned.number });
  await plan(tx, { ...planned, ends_at: endsAt }, settings, actor);
}

function deadline(input: string, after: string) {
  const ms = Date.parse(input);
  if (!Number.isFinite(ms) || ms <= Date.parse(after)) {
    throw new RequestError(400, "Укажите более позднюю дату окончания.");
  }
  return iso(ms);
}

async function initialize(
  tx: Executor,
  actor: string,
  command: Extract<TurnCommand, { action: "initialize" }>,
  at: string,
) {
  const endsAt = deadline(command.endsAt, at);
  const settings: Calendar = {
    years_per_turn: command.years,
    interval_hours: command.hours,
    time_zone: command.timeZone,
    paused_at: null,
    revision: 1,
  };
  const id = randomUUID();
  const endYear = command.startYear + command.years;
  await tx.execute(sql`INSERT INTO game_calendar(id,years_per_turn,interval_hours,time_zone)
    VALUES (1,${command.years},${command.hours},${command.timeZone})`);
  await tx.execute(sql`INSERT INTO game_turns
    (id,number,name,start_year,end_year,starts_at,ends_at,status)
    VALUES (${id},1,${command.name ?? null},${command.startYear},${endYear},${at},${endsAt},'ACTIVE')`);
  await log(tx, actor, "turn.schedule.update", id, settings);
  await log(tx, actor, "turn.create", id, { number: 1 });
  await log(tx, actor, "turn.start", id, { number: 1 });
  await plan(
    tx,
    {
      id,
      number: 1,
      name: command.name ?? null,
      start_year: command.startYear,
      end_year: endYear,
      starts_at: at,
      ends_at: endsAt,
      status: "ACTIVE",
      completed_at: null,
    },
    settings,
    actor,
  );
}

export async function manageTurns(
  actor: string,
  input: unknown,
  clock: () => number = Date.now,
) {
  return transaction(async (tx) => {
    requirePermission(await loadAccount(actor, tx), "turns.manage");
    const command = turnCommand.parse(input);
    const settings = await calendar(tx);
    const at = iso(clock());

    if (command.action === "initialize") {
      if (settings)
        throw new RequestError(
          409,
          "Конфликт: игровой календарь уже настроен.",
        );
      await initialize(tx, actor, command, at);
      return;
    }
    const active = await turn(tx, "ACTIVE");
    if (
      !settings ||
      !active ||
      active.id !== command.turnId ||
      settings.revision !== command.revision
    ) {
      throw new RequestError(
        409,
        "Конфликт: календарь изменился. Обновите страницу.",
      );
    }
    if (command.action === "force")
      return advance(tx, settings, active, at, actor);

    await tx.execute(
      sql`UPDATE game_calendar SET revision=revision+1 WHERE id=1`,
    );
    switch (command.action) {
      case "pause":
        if (settings.paused_at)
          throw new RequestError(
            409,
            "Конфликт: смена ходов уже приостановлена.",
          );
        await tx.execute(
          sql`UPDATE game_calendar SET paused_at=${at} WHERE id=1`,
        );
        await log(tx, actor, "turn.pause", active.id, { pausedAt: at });
        break;
      case "resume": {
        if (!settings.paused_at)
          throw new RequestError(409, "Конфликт: смена ходов уже включена.");
        const endsAt = shift(
          active.ends_at,
          Math.max(0, Date.parse(at) - Date.parse(settings.paused_at)),
        );
        await tx.execute(
          sql`UPDATE game_calendar SET paused_at=NULL WHERE id=1`,
        );
        await updateDeadline(tx, settings, active, actor, endsAt);
        await log(tx, actor, "turn.resume", active.id, { endsAt });
        break;
      }
      case "extend": {
        const currentEndsAt = settings.paused_at
          ? shift(
              active.ends_at,
              Math.max(0, Date.parse(at) - Date.parse(settings.paused_at)),
            )
          : active.ends_at;
        const endsAt = deadline(
          command.endsAt,
          currentEndsAt > at ? currentEndsAt : at,
        );
        if (settings.paused_at) {
          await tx.execute(
            sql`UPDATE game_calendar SET paused_at=${at} WHERE id=1`,
          );
        }
        await updateDeadline(tx, settings, active, actor, endsAt);
        await log(tx, actor, "turn.extend", active.id, {
          previousEndsAt: active.ends_at,
          endsAt,
        });
        break;
      }
      case "schedule":
        await tx.execute(sql`UPDATE game_calendar SET years_per_turn=${command.years},
          interval_hours=${command.hours},time_zone=${command.timeZone} WHERE id=1`);
        await plan(
          tx,
          active,
          {
            ...settings,
            years_per_turn: command.years,
            interval_hours: command.hours,
          },
          actor,
        );
        await tx.execute(
          sql`UPDATE game_turns SET name=${command.name} WHERE status='PLANNED'`,
        );
        await log(tx, actor, "turn.schedule.update", active.id, {
          years: command.years,
          hours: command.hours,
          timeZone: command.timeZone,
          nextName: command.name,
        });
        break;
    }
  });
}

async function updateDeadline(
  tx: Executor,
  settings: Calendar,
  active: GameTurn,
  actor: string,
  endsAt: string,
) {
  await tx.execute(
    sql`UPDATE game_turns SET ends_at=${endsAt} WHERE id=${active.id}`,
  );
  await plan(tx, { ...active, ends_at: endsAt }, settings, actor);
}

export async function advanceDueTurns(time = Date.now(), env?: DatabaseEnv) {
  const at = iso(time);
  let count = 0;
  // Bound the work per invocation. Subsequent Cron ticks resume from the active turn.
  while (count < 12) {
    const advanced = await transaction(
      async (tx) => {
        const settings = await calendar(tx);
        if (!settings || settings.paused_at) return false;
        const active = await turn(tx, "ACTIVE");
        if (!active || active.ends_at > at) return false;
        await advance(tx, settings, active, at, null);
        return true;
      },
      "write",
      env,
    );
    if (!advanced) break;
    count += 1;
  }
  return count;
}
