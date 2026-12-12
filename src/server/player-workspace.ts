import { cache } from "react";
import { allows, type Account } from "@/domain/accounts";
import { type StateStatus } from "@/domain/game-states";
import { type OrderStatus } from "@/domain/game-orders";
import { rows, sql, transaction } from "./db";
import { loadAccount } from "./accounts";
import { cycleSelect, type Cycle } from "./game-reports";
import { selectedRevisions, statusSql } from "./game-effects";

type Choice = {
  id: string;
  name: string;
  status: StateStatus;
  membership: "OWNER" | "MANAGER";
};
export function playerAccess(account: Account) {
  return {
    states:
      allows(account, "state.read.own") || allows(account, "state.read.all"),
    orders:
      allows(account, "orders.read.own") || allows(account, "orders.read.all"),
    effects:
      allows(account, "effects.read.own") ||
      allows(account, "effects.read.all"),
    reports:
      allows(account, "reports.read.own") ||
      allows(account, "reports.read.all"),
    economy:
      allows(account, "economy.read.own") ||
      allows(account, "economy.read.all"),
    members:
      allows(account, "state.members.manage") ||
      allows(account, "state.transfer"),
  };
}

// Request-scoped. The switcher needs names and membership only, never full state records.
export const readPlayer = cache(
  async (actorId: string, id: string | null, overview: boolean) =>
    transaction(async (tx) => {
      const account = await loadAccount(actorId, tx);
      if (!account || account.suspended) return null;
      const access = playerAccess(account);
      const choices = access.states
        ? await rows<Choice>(
            tx,
            sql`SELECT s.id,s.name,s.status,m.access AS membership FROM game_state_members m JOIN game_states s ON s.id=m.state_id WHERE m.user_id=${actorId} ORDER BY s.name,s.id`,
          )
        : [];
      if (id && !choices.some((s) => s.id === id)) return null;
      const scope = sql`SELECT state_id FROM game_state_members WHERE user_id=${actorId} AND ${id ? sql`state_id=${id}` : sql`1`}`;
      const enabled = choices.length > 0;
      const cycles =
        enabled && access.reports
          ? await rows<Cycle & { state_id: string }>(
              tx,
              sql`${cycleSelect} WHERE e.state_id IN (${scope})`,
            )
          : [];
      const details = enabled && overview;
      const orders =
        details && access.orders
          ? await rows<{
              state_id: string;
              status: OrderStatus;
              count: number;
            }>(
              tx,
              sql`SELECT state_id,status,count(*) AS count FROM game_orders WHERE state_id IN (${scope}) AND status IN ('SUBMITTED','REVIEW','RETURNED') GROUP BY state_id,status`,
            )
          : [];
      const documents =
        details && access.orders
          ? await rows<{
              id: string;
              state_id: string;
              title: string;
              status: "RETURNED" | "RESOLVED";
              stamp: string;
            }>(
              tx,
              sql`
 SELECT o.id,o.state_id,o.status,r.title,coalesce(vr.published_at,h.created_at) AS stamp
 FROM game_orders o JOIN game_order_revisions r ON r.order_id=o.id AND r.revision=o.revision
 LEFT JOIN game_order_history h ON h.order_id=o.id AND h.version=o.version
 LEFT JOIN game_verdicts v ON v.order_id=o.id
 LEFT JOIN game_verdict_revisions vr ON vr.verdict_id=v.id AND vr.revision=v.revision
 WHERE o.state_id IN (${scope}) AND (o.status='RETURNED' OR (o.status='RESOLVED' AND vr.published_at IS NOT NULL))
 ORDER BY stamp DESC,o.id LIMIT 8`,
            )
          : [];
      const history =
        details && id && access.reports
          ? await rows<{
              turn_id: string;
              number: number;
              stamp: string;
              net: number | null;
              treasury: number | null;
            }>(
              tx,
              sql`
 SELECT r.turn_id,t.number,r.submitted_at AS stamp,json_extract(r.report_result,'$.totals.net') AS net,json_extract(r.report_final,'$.treasury.opening') AS treasury
 FROM game_reports r JOIN game_turns t ON t.id=r.turn_id WHERE r.state_id=${id} AND r.status='COMPLETED' ORDER BY t.number DESC LIMIT 2`,
            )
          : [];
      const changes =
        details && id
          ? await rows<{ stamp: string; target: StateStatus }>(
              tx,
              sql`SELECT created_at AS stamp,json_extract(changes,'$.to') AS target FROM game_audit WHERE action='state.status' AND object_id=${id} ORDER BY created_at DESC LIMIT 1`,
            )
          : [];
      const effects = details && access.effects ? await effectSummary() : [];
      async function effectSummary() {
        const [active] = await rows<{ number: number }>(
          tx,
          sql`SELECT number FROM game_turns WHERE status='ACTIVE'`,
        );
        if (!active) return [];
        const turn = active.number;
        return rows<{
          state_id: string;
          status: "ACTIVE" | "PLANNED" | "PENDING";
          count: number;
          ending: number;
          stamp: string;
        }>(
          tx,
          sql`
 WITH revisions AS (${selectedRevisions(turn, sql`e.state_id IN (${scope})`)}),
 current_effects AS (SELECT effect_id,state_id,end_turn,${statusSql(turn)} AS status FROM revisions)
 SELECT c.state_id,c.status,count(*) AS count,sum(CASE WHEN c.status='ACTIVE' AND c.end_turn=${turn} THEN 1 ELSE 0 END) AS ending,max(e.created_at) AS stamp
 FROM current_effects c JOIN game_effects e ON e.id=c.effect_id WHERE c.status IN ('ACTIVE','PLANNED','PENDING') GROUP BY c.state_id,c.status`,
        );
      }
      return {
        account,
        access,
        choices,
        cycles,
        orders,
        documents,
        history,
        changes,
        effects,
      };
    }, "read"),
);
export type Player = NonNullable<Awaited<ReturnType<typeof readPlayer>>>;
