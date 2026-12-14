import type { BattleState } from "./battle-engine";
import type { Side } from "./muster";
export type Source =
  | { kind: "scenario"; id: string; version: number }
  | { kind: "training"; budget: number }
  | { kind: "template"; id: string }
  | {
      kind: "strategic";
      armyId: string;
      stateId: string;
      commanderId: string | null;
      revision: number;
    };
export type Formation = {
  id: string;
  troopId: string;
  rank: number | null;
  soldiers: number | null;
  recruitedFrom: string | null;
  cell: string;
  facing: number;
};
export type ArmySnapshot = {
  version: 1;
  side: Side;
  source: Source;
  formations: Formation[];
};
export type BattleInput = {
  version: 1;
  id: string;
  context: "training" | "campaign";
  fieldVersion: string;
  edition: { id: number; hash: string; algorithm: number } | null;
  blue: ArmySnapshot;
  red: ArmySnapshot;
};
// Structural gate for trusted adapters. Ownership, prices and zones still belong to the server.
export function snapshot(input: BattleInput): BattleInput {
  const ids = new Set<string>(),
    cells = new Set<string>();
  if (
    input.version !== 1 ||
    !input.id ||
    !input.fieldVersion ||
    !["training", "campaign"].includes(input.context)
  )
    throw Error("Некорректный снимок");
  for (const side of ["red", "blue"] as const) {
    const army = input[side];
    if (
      army.version !== 1 ||
      army.side !== side ||
      !army.formations.length ||
      !["scenario", "training", "template", "strategic"].includes(
        army.source.kind,
      ) ||
      (army.source.kind === "strategic") !== (input.context === "campaign")
    )
      throw Error("Несовместимый источник армии");
    for (const f of army.formations) {
      if (
        !f.id ||
        !f.troopId ||
        ids.has(f.id) ||
        cells.has(f.cell) ||
        !/^(0|-?[1-9]\d*),(0|-?[1-9]\d*)$/.test(f.cell) ||
        ![0, 60, 120, 180, 240, 300].includes(f.facing) ||
        [f.rank, f.soldiers].some(
          (v) => v !== null && (!Number.isSafeInteger(v) || v < 1),
        )
      )
        throw Error("Некорректное формирование");
      ids.add(f.id);
      cells.add(f.cell);
    }
  }
  return structuredClone(input);
}
export function outcome(s: BattleState, closed: boolean) {
  const e = s.system?.edition;
  return {
    version: 1 as const,
    battleId: s.battleId,
    revision: s.revision,
    round: s.round,
    scenario: s.scenarioId,
    rules: e ? { id: e.id, hash: e.hash, algorithm: e.rules.algorithm } : null,
    status: s.system?.result
      ? ("resolved" as const)
      : closed
        ? ("closed" as const)
        : ("ongoing" as const),
    reason: s.system?.result || null,
    units: s.units.map((u) => ({
      id: u.id,
      side: u.side,
      cell: u.cell,
      stats: { ...u.stats },
    })),
  };
}
export type Decision = {
  version: 1;
  judgeId: string;
  decidedAt: string;
  result: ReturnType<typeof outcome> & { status: "resolved" };
  formations: {
    id: string;
    losses: number;
    prisoners: number;
    returned: number;
  }[];
};
export type BattleOutcome = ReturnType<typeof outcome>;
