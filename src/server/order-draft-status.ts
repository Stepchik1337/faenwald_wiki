"use server";
import { z } from "zod";
import { requireAccount } from "@/server/auth";
import { loadAccount } from "@/server/accounts";
import { findState } from "@/server/game-states";
import { allows } from "@/domain/accounts";
import { rows, sql, transaction } from "@/server/db";

export async function draftStatus(stateId: string, ids: string[]) {
  z.uuid().parse(stateId);
  z.array(z.uuid()).min(1).max(64).parse(ids);
  const user = await requireAccount();
  return transaction(async (tx) => {
    const actor = await loadAccount(user.id, tx);
    const state = await findState(stateId, actor, tx);
    if (!state?.membership || !allows(actor, "orders.read.own")) return [];
    return rows<{ id: string; version: number; status: string }>(
      tx,
      sql`SELECT id,version,status FROM game_orders WHERE state_id=${stateId} AND id IN (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`,`,
      )})`,
    );
  }, "read");
}
