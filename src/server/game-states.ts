import { randomUUID } from "node:crypto";
import { allows, type Account } from "@/domain/accounts";
import { calculateState } from "@/domain/economy/calculate";
import type { StateEconomyInput } from "@/domain/economy/types";
import {
  modelVersion,
  newStateEconomy,
  stateDetails,
  stateEconomySchema,
  type StateStatus,
} from "@/domain/game-states";
import { audit, loadAccount, requirePermission } from "./accounts";
import { db, rows, sql, transaction, type Executor } from "./db";

export type GameState = {
  id: string;
  name: string;
  short_name: string;
  government: string;
  ruler: string;
  capital: string;
  description: string;
  status: StateStatus;
  created_at: Date;
  updated_at: Date;
  membership: "OWNER" | "MANAGER" | null;
};
type SavedEconomy = {
  version: number;
  model_version: number;
} & StateEconomyInput;

export const canReadState = (account: Account | null, state: GameState) =>
  state.status === "ACTIVE" ||
  allows(account, "state.read.all") ||
  Boolean(state.membership && allows(account, "state.read.own"));
export const canEditState = (account: Account | null, state: GameState) =>
  allows(account, "state.edit.all") ||
  (state.status !== "ARCHIVED" &&
    Boolean(state.membership && allows(account, "state.edit.own")));
export const canReadEconomy = (account: Account | null, state: GameState) =>
  allows(account, "economy.read.all") ||
  Boolean(state.membership && allows(account, "economy.read.own"));
export const canEditEconomy = (account: Account | null, state: GameState) =>
  canReadEconomy(account, state) &&
  (allows(account, "economy.edit.all") ||
    (state.status !== "ARCHIVED" &&
      Boolean(state.membership && allows(account, "economy.edit.own"))));

const stateColumns = sql`s.id,s.name,s.short_name,s.government,s.ruler,s.capital,s.description,s.status,s.created_at,s.updated_at,m.access AS membership`;
export async function listStates(
  account: Account | null,
  mine = false,
  offset = 0,
) {
  if (
    mine &&
    !allows(account, "state.read.own") &&
    !allows(account, "state.read.all")
  )
    return [];
  const where = mine
    ? sql`m.user_id IS NOT NULL`
    : allows(account, "state.read.all")
      ? sql`true`
      : allows(account, "state.read.own")
        ? sql`s.status='ACTIVE' OR m.user_id IS NOT NULL`
        : sql`s.status='ACTIVE'`;
  return rows<GameState>(
    db,
    sql`
    SELECT ${stateColumns} FROM game_states s LEFT JOIN game_state_members m ON m.state_id=s.id AND m.user_id=${account?.id ?? null}
    WHERE ${where} ORDER BY s.name,s.id LIMIT 41 OFFSET ${offset}`,
  );
}

async function findState(id: string, account: Account | null, ex: Executor) {
  const [state] = await rows<GameState>(
    ex,
    sql`
    SELECT ${stateColumns} FROM game_states s LEFT JOIN game_state_members m ON m.state_id=s.id AND m.user_id=${account?.id ?? null}
    WHERE s.id=${id}`,
  );
  return state ?? null;
}

export async function readState(id: string, account: Account | null) {
  return transaction(async (tx) => {
    const current = account ? await loadAccount(account.id, tx) : null;
    const state = await findState(id, current, tx);
    if (!state || !canReadState(current, state)) return null;
    const [economy] = canReadEconomy(current, state)
      ? await rows<SavedEconomy>(
          tx,
          sql`SELECT domain,vassals,treasury,version,model_version FROM game_state_economies WHERE state_id=${id}`,
        )
      : [];
    return {
      state,
      economy,
      editState: canEditState(current, state),
      editEconomy:
        canEditEconomy(current, state) &&
        economy?.model_version === modelVersion,
    };
  });
}

export async function createState(actor: string, raw: unknown) {
  const data = stateDetails.parse(raw);
  return transaction(async (tx) => {
    requirePermission(await loadAccount(actor, tx), "state.create");
    const id = randomUUID();
    await tx.execute(sql`INSERT INTO game_states(id,name,short_name,government,ruler,capital,description)
      VALUES(${id},${data.name},${data.shortName},${data.government},${data.ruler},${data.capital},${data.description})`);
    await tx.execute(
      sql`INSERT INTO game_state_members VALUES(${id},${actor},'OWNER')`,
    );
    const { domain, vassals, treasury } = newStateEconomy();
    await tx.execute(sql`INSERT INTO game_state_economies(state_id,model_version,domain,vassals,treasury)
      VALUES(${id},${modelVersion},${JSON.stringify(domain)}::jsonb,${JSON.stringify(vassals)}::jsonb,${JSON.stringify(treasury)}::jsonb)`);
    return id;
  });
}

async function lockState(tx: Executor, id: string) {
  const [row] = await rows(
    tx,
    sql`SELECT id FROM game_states WHERE id=${id} FOR UPDATE`,
  );
  if (!row) throw new Error("Доступ запрещён");
}

export async function editState(actor: string, id: string, raw: unknown) {
  const data = stateDetails.parse(raw);
  await transaction(async (tx) => {
    await lockState(tx, id);
    const account = await loadAccount(actor, tx);
    const state = await findState(id, account, tx);
    if (!state || !canEditState(account, state))
      throw new Error("Доступ запрещён");
    await tx.execute(sql`UPDATE game_states SET name=${data.name},short_name=${data.shortName},
      government=${data.government},ruler=${data.ruler},capital=${data.capital},description=${data.description},updated_at=now() WHERE id=${id}`);
    if (!state.membership)
      await audit(tx, actor, "state.edit", id, {
        before: {
          name: state.name,
          shortName: state.short_name,
          government: state.government,
          ruler: state.ruler,
          capital: state.capital,
          description: state.description,
        },
        after: data,
      });
  });
}

export async function saveEconomy(
  actor: string,
  id: string,
  version: number,
  raw: unknown,
) {
  const input = stateEconomySchema.parse(raw);
  return transaction(async (tx) => {
    await lockState(tx, id);
    const account = await loadAccount(actor, tx);
    const state = await findState(id, account, tx);
    if (!state || !canEditEconomy(account, state))
      throw new Error("Доступ запрещён");
    const calculated = calculateState(input);
    if (!calculated.totals)
      throw new Error(
        [
          ...calculated.domain.issues,
          ...calculated.vassals.issues,
          ...calculated.issues,
        ]
          .map((issue) => issue.message)
          .join(" ") || "Экономические параметры недопустимы.",
      );
    const [saved] = await rows<{ version: number }>(
      tx,
      sql`
      UPDATE game_state_economies SET domain=${JSON.stringify(input.domain)}::jsonb,
        vassals=${JSON.stringify(input.vassals)}::jsonb,treasury=${JSON.stringify(input.treasury)}::jsonb,
        version=version+1,updated_at=now()
      WHERE state_id=${id} AND version=${version} AND model_version=${modelVersion}
      RETURNING version`,
    );
    if (!saved)
      throw new Error("Конфликт версий. Загрузите последнее сохранение.");
    await tx.execute(
      sql`UPDATE game_states SET updated_at=now() WHERE id=${id}`,
    );
    if (!state.membership)
      await audit(tx, actor, "economy.edit", id, {
        fromVersion: version,
        toVersion: saved.version,
      });
    return { version: saved.version, input };
  });
}

export async function setStateStatus(
  actor: string,
  id: string,
  status: "ACTIVE" | "ARCHIVED",
) {
  await transaction(async (tx) => {
    await lockState(tx, id);
    const account = await loadAccount(actor, tx);
    requirePermission(
      account,
      status === "ACTIVE" ? "state.activate" : "state.archive",
    );
    const state = await findState(id, account, tx);
    if (!state) throw new Error("Государство не найдено");
    if (state.status === status) return;
    if (state.status === "ARCHIVED")
      throw new Error("Архивное государство нельзя активировать.");
    await tx.execute(
      sql`UPDATE game_states SET status=${status},updated_at=now() WHERE id=${id}`,
    );
    await audit(tx, actor, "state.status", id, {
      from: state.status,
      to: status,
    });
  });
}

export async function stateMembers(actor: Account, id: string) {
  if (
    !allows(actor, "state.members.manage") &&
    !allows(actor, "state.transfer")
  )
    throw new Error("Доступ запрещён");
  return rows<{ id: string; handle: string; access: "OWNER" | "MANAGER" }>(
    db,
    sql`
    SELECT u.id,coalesce(u.login,u.email) AS handle,m.access FROM game_state_members m JOIN users u ON u.id=m.user_id
    WHERE m.state_id=${id} ORDER BY m.access DESC,handle`,
  );
}

export async function manageMembership(
  actor: string,
  id: string,
  handle: string,
  action: "transfer" | "grant" | "revoke",
) {
  await transaction(async (tx) => {
    await lockState(tx, id);
    requirePermission(
      await loadAccount(actor, tx),
      action === "transfer" ? "state.transfer" : "state.members.manage",
    );
    const [target] = await rows<{ id: string }>(
      tx,
      sql`SELECT id FROM users WHERE login=${handle} OR email=${handle}`,
    );
    if (!target) throw new Error("Игрок не найден.");
    const [owner] = await rows<{ user_id: string }>(
      tx,
      sql`SELECT user_id FROM game_state_members WHERE state_id=${id} AND access='OWNER'`,
    );
    if (owner?.user_id === target.id) {
      if (action === "transfer") return;
      throw new Error("Для изменения доступа владельца передайте государство.");
    }
    const current = await loadAccount(target.id, tx);
    if (action !== "revoke" && !current?.roles.includes("PLAYER"))
      throw new Error("У пользователя должна быть роль игрока.");
    if (action === "transfer") {
      await tx.execute(
        sql`DELETE FROM game_state_members WHERE state_id=${id} AND access='OWNER'`,
      );
      await tx.execute(sql`INSERT INTO game_state_members VALUES(${id},${target.id},'OWNER')
        ON CONFLICT(state_id,user_id) DO UPDATE SET access='OWNER'`);
    } else if (action === "grant") {
      const inserted = await rows(
        tx,
        sql`INSERT INTO game_state_members VALUES(${id},${target.id},'MANAGER')
        ON CONFLICT DO NOTHING RETURNING user_id`,
      );
      if (!inserted.length) return;
    } else {
      const removed = await rows(
        tx,
        sql`DELETE FROM game_state_members WHERE state_id=${id} AND user_id=${target.id} AND access='MANAGER' RETURNING user_id`,
      );
      if (!removed.length) return;
    }
    await tx.execute(
      sql`UPDATE game_states SET updated_at=now() WHERE id=${id}`,
    );
    await audit(tx, actor, "state.member." + action, id, {
      userId: target.id,
      ...(action === "transfer" && { formerOwner: owner?.user_id }),
    });
  });
}
