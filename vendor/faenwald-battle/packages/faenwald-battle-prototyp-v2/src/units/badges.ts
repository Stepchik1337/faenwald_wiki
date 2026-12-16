import { defaults } from "../state/constitution";
import type { BattleState } from "../state/battle-engine";
import { SCENARIOS } from "../state/scenario-state";
import type { Insignia } from "./Counter";

// The roster shipped with the prototype has its own opening values.
const openings = new Map(
  SCENARIOS.map((s) => [
    s.id,
    new Map(s.deployment.map(({ unit }) => [unit.id, unit.stats])),
  ]),
);
export function badgesFor(
  state: BattleState,
  selected?: string,
  active?: string,
  targets: string[] = [],
) {
  const sys = state.system;
  const types = new Map(
    (sys?.edition.rules ?? defaults).troops.map((t) => [t.id, t]),
  );
  const leaders = new Set(sys?.leaders);
  const led = new Set(
    state.units.filter((u) => leaders.has(u.id)).map((u) => u.side),
  );
  const played = new Set(state.order.slice(0, state.turnIndex));
  const aim = new Set(targets);
  const badges = new Map<string, Insignia>();
  for (const u of state.units) {
    const flag = sys?.flags[u.id];
    const t = types.get(flag?.type ?? u.code);
    const start = openings.get(state.scenarioId)?.get(u.id);
    const maximum =
      (!sys && start) ||
      (t
        ? {
            health: t.health,
            morale:
              t.morale +
              (sys && led.has(u.side) ? sys.edition.rules.params.leader : 0),
          }
        : undefined);
    badges.set(u.id, {
      maximum,
      selected: u.id === selected,
      active: u.id === active && !sys?.result,
      target: aim.has(u.id),
      leader: leaders.has(u.id),
      rank: sys?.ranks?.[u.id],
      done: flag?.done ?? played.has(u.id),
      flee: flag?.status === "flee",
      left: u.left,
    });
  }
  return badges;
}
