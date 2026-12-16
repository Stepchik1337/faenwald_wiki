import { computed } from "@preact/signals-react";
import { battleUnits, view } from "../state/battle-state";
import { defaults } from "../state/constitution";
import { selectedScenario } from "../state/scenario-state";
import type { Unit } from "../state/units-state";

// Presentation metadata is never part of the command, save or replay snapshot.
export const counters = computed<Unit[]>(() => {
  const state = view.value,
    system = state.system;
  const fighters = new Map(state.units.map((f) => [f.id, f]));
  const roster = new Map(
    selectedScenario.value.deployment.map(({ unit }) => [unit.id, unit.stats]),
  );
  const leaders = new Set(system?.leaders);
  const boosted = new Set(system?.leaders.map((id) => fighters.get(id)?.side));
  const done = new Set(state.order.slice(0, state.turnIndex));
  const templates = new Map(
    (system?.edition.rules ?? defaults).troops.map((t) => [t.id, t]),
  );
  return battleUnits.value.map((marker) => {
    const unit = fighters.get(marker.id);
    if (!unit) return marker;
    const flag = system?.flags[unit.id];
    const template =
      system || state.scenarioId === "muster"
        ? templates.get(flag?.type ?? unit.code)
        : undefined;
    const bonus =
      system && boosted.has(unit.side) ? system.edition.rules.params.leader : 0;
    return {
      ...marker,
      title: unit.title,
      left: unit.left,
      speed: template?.speed ?? unit.total,
      maximum: template
        ? { health: template.health, morale: template.morale + bonus }
        : roster.get(unit.id),
      leader: leaders.has(unit.id),
      done: flag?.done ?? done.has(unit.id),
    };
  });
});
export function counterAt(key: string) {
  return counters.value.find((unit) => unit.cellKey === key) ?? null;
}
