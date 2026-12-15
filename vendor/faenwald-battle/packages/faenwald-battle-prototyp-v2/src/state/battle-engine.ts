import { moves, targets, perform, type System } from "./campaign";
import { cellKey, frontDirections, neighborCell } from "../hex/hex-layout";
import { geometry, standardBoard } from "./grid-state";
import { SCENARIOS, type BattleUnit } from "./scenario-state";
import { attackStrategyFor, type AttackKind } from "./attack-strategies";

export const MOVE_ALLOWANCE = 3;
export const ACCELERATE_MORALE_COST = 20;
export type OpportunityTrigger = "leave" | "arrive" | "turn-end";
export type Opportunity = {
  attackerId: string;
  victimId: string;
  trigger: OpportunityTrigger;
};
type Fighter = BattleUnit & {
  cell: string;
  facing: number;
  left: number;
  total: number;
};
export interface BattleState {
  system?: System;
  battleId: string;
  scenarioId: string;
  revision: number;
  units: Fighter[];
  order: string[];
  round: number;
  turnIndex: number;
  opportunities: Opportunity[];
  spent: string[];
  heldMove: string | null;
  heldTurnEnd: boolean;
  movedThisTurn: boolean;
}
export type Action =
  | { type: "dismount" | "remount" | "surrender" | "retreat" | "agree" }
  | { type: "move"; key: string }
  | { type: "rotate"; facing: number }
  | { type: "attack"; targetId: string }
  | { type: "accelerate" }
  | { type: "endTurn" }
  | { type: "opportunity" }
  | { type: "pass" };
export type BattleCommand = {
  battleId: string;
  revision: number;
  actorId: string;
  action: Action;
};

export function initialBattle(
  scenarioId: string,
  battleId: string,
): BattleState {
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  if (!scenario || !/^[a-zA-Z0-9_-]{1,64}$/.test(battleId))
    throw Error("Неизвестный сценарий или партия");
  const units = scenario.deployment.map(({ unit, col, row, facing }) => ({
    ...unit,
    stats: { ...unit.stats },
    cell: cellKey(col, row),
    facing,
    left: MOVE_ALLOWANCE,
    total: MOVE_ALLOWANCE,
  }));
  return {
    battleId,
    scenarioId,
    revision: 0,
    units,
    order: [...units]
      .sort((a, b) => b.initiative - a.initiative)
      .map((u) => u.id),
    round: 1,
    turnIndex: 0,
    opportunities: [],
    spent: [],
    heldMove: null,
    heldTurnEnd: false,
    movedThisTurn: false,
  };
}
export function actor(s: BattleState) {
  return s.opportunities[0]?.attackerId ?? s.order[s.turnIndex];
}
// Timing identifies the authoritative right to act, not arbitrary revisions.
export function activationKey(s: BattleState) {
  const id = actor(s);
  if (!id || s.system?.result) return "";
  const reaction = s.opportunities[0];
  return JSON.stringify([s.battleId, s.round, s.turnIndex, id,
    reaction?.victimId ?? "", reaction?.trigger ?? ""]);
}
function fighter(s: BattleState, id: string) {
  return s.units.find((u) => u.id === id)!;
}
export type MoveTarget = { key: string; direction: number; cost?: number };
export function destinations(
  s: BattleState,
  id: string,
  cells = standardBoard,
): MoveTarget[] {
  if (s.system) return moves({ ...s, system: s.system }, id);
  const u = fighter(s, id);
  const { col, row } = geometry(u.cell);
  return frontDirections(u.facing).flatMap((direction) => {
    const step = neighborCell(col, row, direction);
    if (!step) return [];
    const key = cellKey(step.col, step.row);
    return cells.has(key) && !s.units.some((v) => v.cell === key)
      ? [{ key, direction }]
      : [];
  });
}
export function targetsForUnit(s: BattleState, id: string) {
  if (s.system) return targets({ ...s, system: s.system }, id);
  const u = fighter(s, id);
  const { col, row } = geometry(u.cell);
  return attackStrategyFor(u.kind).targets({
    col,
    row,
    facing: u.facing,
    side: u.side,
    unitIdAt: (key) => s.units.find((v) => v.cell === key)?.id ?? null,
    sideOf: (key) => s.units.find((v) => v.id === key)?.side ?? null,
  });
}

// Private helpers mutate only the isolated copy created by applyCommand.
function interrupt(
  s: BattleState,
  trigger: OpportunityTrigger,
  kinds: AttackKind[],
) {
  const victim = fighter(s, s.order[s.turnIndex]);
  s.opportunities = s.order
    .filter((id) => {
      const u = fighter(s, id);
      return (
        u.side !== victim.side &&
        !s.spent.includes(id) &&
        kinds.includes(attackStrategyFor(u.kind).kind) &&
        targetsForUnit(s, id).some((t) => t.unitId === victim.id)
      );
    })
    .map((attackerId) => ({ attackerId, victimId: victim.id, trigger }));
  return s.opportunities.length > 0;
}
function step(s: BattleState, key: string) {
  const u = fighter(s, s.order[s.turnIndex]);
  u.cell = key;
  u.left--;
  s.movedThisTurn = true;
  interrupt(s, "arrive", ["canopy"]);
}
function handOver(s: BattleState) {
  s.turnIndex = (s.turnIndex + 1) % s.order.length;
  if (!s.turnIndex) s.round++;
  const next = fighter(s, s.order[s.turnIndex]);
  next.left = next.total = MOVE_ALLOWANCE;
  s.movedThisTurn = false;
  s.spent = [];
}
function advance(s: BattleState) {
  s.spent.push(s.opportunities.shift()!.attackerId);
  if (s.opportunities.length) return;
  if (s.heldMove !== null) {
    const key = s.heldMove;
    s.heldMove = null;
    step(s, key);
  } else if (s.heldTurnEnd) {
    s.heldTurnEnd = false;
    handOver(s);
  }
}
export function applyCommand(
  before: BattleState,
  c: BattleCommand,
  cells = standardBoard,
): BattleState {
  if (
    c.battleId !== before.battleId ||
    c.revision !== before.revision ||
    c.actorId !== actor(before)
  )
    return before;
  const a = c.action;
  const reaction = before.opportunities[0];
  if (Boolean(reaction) !== (a.type === "opportunity" || a.type === "pass"))
    return before;
  if (before.system)
    return perform(before as BattleState & { system: System }, c);
  const s = structuredClone(before);
  const u = fighter(s, c.actorId);
  if (!reaction && !u.left && a.type !== "endTurn") return before;
  switch (a.type) {
    case "move":
      if (!destinations(s, u.id, cells).some((t) => t.key === a.key))
        return before;
      if (interrupt(s, "leave", ["melee", "canopy"])) s.heldMove = a.key;
      else step(s, a.key);
      break;
    case "rotate":
      if (
        ![0, 60, 120, 180, 240, 300].includes(a.facing) ||
        u.facing === a.facing
      )
        return before;
      u.facing = a.facing;
      u.left--;
      break;
    case "attack":
    case "opportunity": {
      const id = a.type === "attack" ? a.targetId : reaction.victimId;
      if (!targetsForUnit(s, u.id).some((t) => t.unitId === id)) return before;
      const victim = fighter(s, id);
      const damage = attackStrategyFor(u.kind).damage(u.stats, victim.stats);
      victim.stats.health = Math.max(0, victim.stats.health - damage.health);
      victim.stats.morale = Math.max(0, victim.stats.morale - damage.morale);
      if (reaction) advance(s);
      else u.left--;
      break;
    }
    case "pass":
      advance(s);
      break;
    case "accelerate":
      if (u.stats.morale < ACCELERATE_MORALE_COST) return before;
      u.stats.morale -= ACCELERATE_MORALE_COST;
      u.total += u.left;
      u.left *= 2;
      break;
    case "endTurn":
      if (s.movedThisTurn && interrupt(s, "turn-end", ["melee"]))
        s.heldTurnEnd = true;
      else handOver(s);
      break;
    default:
      return before;
  }
  s.revision++;
  return s;
}
