import { horizon, marchOrders, type Route } from "./horizon";
import { allowed, network, send, snapshot, type Snapshot } from "./network";
import {
  initialBattle,
  actor,
  applyCommand,
  targetsForUnit,
  destinations,
  ACCELERATE_MORALE_COST,
  MOVE_ALLOWANCE,
  type BattleCommand,
  type MoveTarget,
  type BattleState,
  type Action,
  type Opportunity,
  type OpportunityTrigger,
} from "./battle-engine";
import { encodeBattle, decodeBattle, type Switch } from "./battle-save";
import { batch, computed, signal } from "@preact/signals-react";
import { cellKey } from "../hex/hex-layout";
import {
  attackStrategyFor,
  canopyCone,
  type AttackDamage,
  type AttackKind,
  type AttackStrategy,
  type AttackTarget,
} from "./attack-strategies";
import {
  CLOSED_FORMATION,
  closedFormation,
  type Formation,
  type FormationLink,
  type FormationUnit,
  type UnitModifier,
} from "./formations";
import {
  board,
  field,
  standard,
  standardBoard,
  type Field,
  cellOf,
  hoverCell,
  focusCell,
  selectedKey,
} from "./grid-state";
import {
  selectedScenario,
  selectedScenarioId,
  type BattleUnit,
} from "./scenario-state";
import type { Movement, Unit, UnitSide, UnitStats } from "./units-state";

// The seat the local player sits in. Their army is the one the left panel
// lists. The player still gives orders to both armies — nothing drives the
// other one — so the seat only decides what the panels call "yours".
const LOCAL_SIDE: UnitSide = "blue";

// Both armies as they stand in the scenario the battle is fought on. Derived
// rather than read once, so picking another scenario swaps the armies out — what
// the board has done to them since is written in the signals below, and
// `selectScenario` is what puts those back to the opening numbers.
const army = computed<BattleUnit[]>(() =>
  view.value.system || view.value.scenarioId === "muster"
    ? view.value.units
    : selectedScenario.value.deployment.map((entry) => entry.unit),
);

const unitsById = computed<Map<string, BattleUnit>>(
  () => new Map(army.value.map((unit) => [unit.id, unit])),
);

// The local player's units, in the order the left panel lists them.
const localArmy = computed<BattleUnit[]>(() =>
  army.value.filter(
    (unit) => unit.side === (snapshot.value?.side ?? LOCAL_SIDE),
  ),
);

function newBattleId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) =>
    x.toString(16).padStart(8, "0"),
  ).join("");
}
import {
  adoptEdition,
  configure,
  canBoost,
  rotationCost,
  impact,
  targets,
  fireArea,
  unitStrength,
} from "./campaign";
import type { Edition } from "./constitution";
let latest: Edition | null = null;
let switches: Switch[] = [];
function refreshTraining() {
  if (
    !latest ||
    game.system?.result ||
    (latest.id === game.system?.edition.id &&
      latest.hash === game.system.edition.hash)
  )
    return;
  const next = adoptEdition(game, latest, field.value);
  install(next, commands, [
    ...switches,
    { at: commands.length, previous: game.system?.edition ?? null },
  ]);
}
export async function syncTraining() {
  if (network || document.hidden || latest?.id === 0) return;
  const response = await fetch("/api/battle-rules", { cache: "no-store" });
  if (!response.ok) throw Error("Не удалось обновить устав");
  const edition: Edition | null = await response.json();
  if (!edition || (latest && edition.id <= latest.id)) return;
  latest = edition;
  refreshTraining();
}
export async function fresh(
  id: string,
  leaders: string[] = [],
  preview?: Edition,
) {
  const previous = game,
    revision = game.revision;
  const response = preview
    ? null
    : await fetch("/api/battle-rules", { cache: "no-store" });
  if (response && !response.ok)
    throw Error("Не удалось получить редакцию правил");
  const edition: Edition | null = preview ?? (await response!.json());
  if (previous !== game || revision !== game.revision) return;
  latest = edition;
  const state = initialBattle(id, newBattleId());
  if (edition)
    configure(
      state,
      edition,
      { ...field.value, name: field.value.name.trim() || "Поле" },
      leaders,
    );
  install(state, []);
}
let game = initialBattle(selectedScenarioId.value, newBattleId());
let commands: BattleCommand[] = [];
export const view = signal(game);
export function canTurn(id: string) {
  const s = view.value;
  if (!s.system) return movesLeftOf(id) > 0;
  const u = s.units.find((t) => t.id === id)!;
  return (
    u.left >= rotationCost({ ...s, system: s.system }, u) &&
    !(s.system.flags[id].reacted && s.system.flags[id].turns)
  );
}
function previewHit(id: string, target: string) {
  const s = view.value;
  if (!s.system) return null;
  const state = { ...s, system: s.system };
  const t = targets(state, id).find((x) => x.unitId === target);
  if (!t) return null;
  const hit = impact(
    state,
    s.units.find((u) => u.id === id)!,
    s.units.find((u) => u.id === target)!,
    t.mode,
  );
  return { health: hit.health, morale: hit.morale! };
}

const turnOrder = computed(() => view.value.order);
const turnIndex = computed(() => view.value.turnIndex);
const roundNumber = computed(() => view.value.round);
function byUnit<K extends keyof BattleState["units"][number]>(field: K) {
  return computed(() =>
    Object.fromEntries(view.value.units.map((u) => [u.id, u[field]])),
  );
}
const cellByUnitId = byUnit("cell");
const facingByUnitId = byUnit("facing");
const statsByUnitId = byUnit("stats");
const movesLeftByUnitId = byUnit("left");
const movesTotalByUnitId = byUnit("total");

// The unit waiting for a hex click to move to, if any.
const movingUnitId = signal<string | null>(null);

// The unit showing its rotation handles, if any.
const rotatingUnitId = signal<string | null>(null);

// The facing under the pointer while the handles are out. The unit is drawn
// turned this way before the click commits it, so the handle previews the
// result.
const hoveredFacing = signal<number | null>(null);

// The unit waiting for a target to strike, if any.
const attackingUnitId = signal<string | null>(null);

// The target under the pointer while the attack is armed. Its marker answers
// the pointer, and the slices of its bars the blow would take are blinked on it.
const hoveredTargetId = signal<string | null>(null);

// Whether the board draws the canopy cone of the unit the panels answer for.
// A view setting rather than an order: nothing on the board changes, no attack
// has to be armed for it, and it stays on as the selection moves — so two
// shooters can be read against each other, and an enemy shooter's reach can be
// looked at before walking into it.
const showCanopyCone = signal(false);

// A blow being played out. Written when a strike is committed and cleared once
// the animation it drives is over.
type Strike = {
  attackerId: string;
  targetId: string;
  // Which attack landed it. A blow by hand is a lunge, a volley is an arrow in
  // the air, and the two are drawn nothing like each other.
  kind: AttackKind;
  direct?: boolean;
  // The hexes the blow travels between. A lunge only needs the direction below,
  // but a shot has a whole flight to draw across the board.
  fromKey: string;
  toKey: string;
  // The way the blow travels: the attacker lunges that way, and the unit it hits
  // is thrown that way.
  direction: number;
  // Whether the blow is still on its way. A shot spends `SHOT_MS` in the air
  // before it lands, and the unit under it answers nothing until it does; a
  // lunge is written landed, because its own animation carries the wind-up.
  phase: "flight" | "impact";
  // Bumped per blow. Two strikes on the same pair carry the same ids otherwise,
  // and the layer would have nothing to restart its animation on.
  seq: number;
};

const strike = signal<Strike | null>(null);

// How long a strike takes to play out, and how far into it the blow lands. The
// bars come down at the impact rather than at the click, so the numbers drop as
// the marker connects. The stylesheet is handed both.
const PUNCH_MS = 420;

const PUNCH_IMPACT_MS = 170;

// How long an arrow spends in the air, whatever the distance: a volley at four
// hexes is a longer shot, not a slower one. The stylesheet is handed this too —
// the arrow crosses the board on it, and the timer below takes the arrow off the
// board when it runs out.
const SHOT_MS = 520;

let strikeSeq = 0;

let impactTimer = 0;

let strikeTimer = 0;

// The step being played out, if any. Written when a unit moves and cleared once
// the animation it drives is over, the same way a strike is. Only ever one: a
// battle moves one unit at a time.
const movement = signal<Movement | null>(null);

// How long that slide lasts. The stylesheet is handed it, so the timer clearing
// the movement above and the animation it drives cannot drift apart.
const STEP_MS = 280;

// What the timer waits on top of that. The timer is started the moment the step
// is written, and the animation only starts on the frame the marker carrying it
// is painted on — so a timer of exactly `STEP_MS` takes the marker off the board
// a frame or two short of the hex it is walking to. Two frames at 60Hz, rounded
// up, is enough to let the animation finish first.
const STEP_TAIL_MS = 40;

let movementSeq = 0;

let movementTimer = 0;

// --- Оппортун ---

// A swing an enemy is handed outside its own turn, because a unit moved where
// it could reach. Three things provoke one:
//
//  "leave"    — the unit is about to step off its hex. Everybody who can reach
//               it there swings before it goes.
//  "arrive"   — the unit has landed on its new hex. Every shooter covering that
//               hex answers at once.
//  "turn-end" — the same landing, answered by hand: a melee enemy waits until
//               the unit's whole turn is over and swings then.
const opportunities = computed(() => view.value.opportunities);
// The swing being answered now.
const currentOpportunity = computed<Opportunity | null>(
  () => opportunities.value[0] ?? null,
);

// Whether a window is open. The board is the enemy's until it closes: every
// order the local player has is muted, and the only things that answer are the
// swing itself and the button that passes it up.
const opportunityOpen = computed<boolean>(() => opportunities.value.length > 0);

// The enemy holding the swing, and the unit under it. Both markers are ringed
// in red for as long as the window is open.
const opportunityAttackerId = computed<string | null>(
  () => currentOpportunity.value?.attackerId ?? null,
);

const opportunityVictimId = computed<string | null>(
  () => currentOpportunity.value?.victimId ?? null,
);

const opportunityAttacker = computed<BattleUnit | null>(() => {
  const attackerId = opportunityAttackerId.value;
  if (attackerId === null) {
    return null;
  }

  return unitsById.value.get(attackerId) ?? null;
});

// Everybody still to answer, in the order they will be asked. The turn order
// bar draws one card per entry, in front of the round it is interrupting.
const opportunityUnits = computed<BattleUnit[]>(() =>
  opportunities.value
    .map((entry) => unitsById.value.get(entry.attackerId))
    .filter((unit) => unit !== undefined),
);

// The unit to move. Never empty: the queue is built from the army itself, so
// every id in it answers.
const activeUnit = computed<BattleUnit>(
  () => unitsById.value.get(turnOrder.value[turnIndex.value]) ?? army.value[0],
);

// The round as the turn order bar draws it: the unit to move first, then the
// rest behind it, wrapping past the end of the round.
const turnQueue = computed<BattleUnit[]>(() => {
  const order = turnOrder.value;
  const start = turnIndex.value;
  const queue: BattleUnit[] = [];

  for (let offset = 0; offset < order.length; offset += 1) {
    const unit = unitsById.value.get(order[(start + offset) % order.length]);
    if (unit !== undefined) {
      if (cellOfUnit(unit.id) !== null) queue.push(unit);
    }
  }

  return queue.length ? queue : [activeUnit.value];
});

// Where the next round begins in that queue: the offset of the card the round
// line is drawn before. Everything behind the line belongs to the round after
// this one.
//
// `null` at the top of a round. The line then falls on the head of the queue,
// and a line there would stand for the round the bar already counts — so the
// bar drops it, and it comes back at the tail as soon as the first unit has
// moved.
const roundBreakOffset = computed<number | null>(() => {
  if (turnIndex.value === 0) {
    return null;
  }

  return turnOrder.value.length - turnIndex.value;
});

// The shape `UnitLayer` draws, rebuilt whenever a unit moves or turns.
const battleUnits = computed<Unit[]>(() =>
  army.value.filter((u) => cellOfUnit(u.id) !== null).map(markerFor),
);

// Cache the preview across hover events. Only immediate targets can issue moves.
export const movementRange = computed(() =>
  movingUnitId.value
    ? horizon(view.value, movingUnitId.value, board.value)
    : new Map<string, Route>(),
);

const moveTargets = computed<MoveTarget[]>(() => {
  const id = movingUnitId.value;
  return id === null ? [] : destinations(view.value, id, board.value);
});

// Where the rotation handles go: the hex of the unit being turned. Empty unless
// a unit has its handles out.
const rotateCellKey = computed<string | null>(() => {
  const unitId = rotatingUnitId.value;
  if (unitId === null) {
    return null;
  }

  return cellOfUnit(unitId);
});

// Everyone the unit could hit from where it stands, through whichever attack
// its kind makes. Read straight — no `computed` — because two different
// questions ask it: what the armed attack is offering, and whether the command
// has anything to offer at all.
function targetsFor(unitId: string): AttackTarget[] {
  return targetsForUnit(view.value, unitId);
}
//
// An Оппортун is the exception: the swing is one blow at the unit that provoked
// it, so everybody else the enemy could reach from where it stands is dropped.
const attackTargets = computed<AttackTarget[]>(() => {
  const unitId = attackingUnitId.value;
  if (unitId === null) {
    return [];
  }

  const targets = targetsFor(unitId);
  const victimId = opportunityVictimId.value;
  if (victimId === null) {
    return targets;
  }

  return targets.filter((target) => target.unitId === victimId);
});

// The hex the arrows are drawn from: the one the armed attacker stands on.
const attackFromKey = computed<string | null>(() => {
  const unitId = attackingUnitId.value;
  if (unitId === null) {
    return null;
  }

  return cellOfUnit(unitId);
});

// The attack the armed unit is about to make, if one is armed. The layer drawing
// the targets reads its kind: a blow by hand is offered as a dart on the seam it
// would cross, a volley as an arc over the board.
const armedAttack = computed<AttackStrategy | null>(() => {
  const unitId = attackingUnitId.value;
  if (unitId === null) {
    return null;
  }

  return attackStrategyOf(unitId);
});

// Whether the Attack command has anything to offer. An attack with nobody in
// reach stays silent rather than arming an empty board, so the button that
// stands for it goes quiet too.
const canAttack = computed<boolean>(() => {
  if (!takingOrders.value) {
    return false;
  }

  const unitId = activeUnit.value.id;
  if (!view.value.system && movesLeftOf(unitId) === 0) {
    return false;
  }

  return targetsFor(unitId).length > 0;
});

// Whether the Accelerate command has anything to give. It doubles what the unit
// has left, so a unit with nothing left has nothing to double; and it is paid
// for in morale, so a unit that cannot cover the price cannot be driven on. The
// button that stands for the order goes quiet in either case, which is what
// keeps the confirmation from opening on an order that would do nothing.
const canAccelerate = computed<boolean>(() => {
  if (!takingOrders.value) {
    return false;
  }

  const unitId = activeUnit.value.id;
  if (!view.value.system && movesLeftOf(unitId) === 0) {
    return false;
  }

  const s = view.value;
  if (s.system)
    return canBoost(
      { ...s, system: s.system },
      s.units.find((u) => u.id === unitId)!,
    );
  return statsOf(unitId).morale >= ACCELERATE_MORALE_COST;
});

// What the target under the pointer is about to lose. Its marker blinks these
// slices of its bars, so the blow can be read before it is struck.
const pendingDamage = computed<{ unitId: string; damage: AttackDamage } | null>(
  () => {
    const attackerId = attackingUnitId.value;
    const targetId = hoveredTargetId.value;
    if (attackerId === null || targetId === null) {
      return null;
    }

    const attacker = unitsById.value.get(attackerId);
    if (attacker === undefined) {
      return null;
    }

    // The pointer may still be resting where a target stood a moment ago.
    if (!attackTargets.value.some((target) => target.unitId === targetId)) {
      return null;
    }

    return {
      unitId: targetId,
      damage:
        previewHit(attackerId, targetId) ??
        attackStrategyFor(attacker.kind).damage(
          statsOf(attackerId),
          statsOf(targetId),
        ),
    };
  },
);

// The hex the target under the pointer stands on. The board lights that hex up
// in the attack colour, in place of the hover ring it would otherwise wear.
//
// Read off the target list rather than off the unit, and so `null` while the
// pointer rests where a target stood a moment ago — the same guard
// `pendingDamage` makes, for the same reason.
const hoveredTargetKey = computed<string | null>(() => {
  const targetId = hoveredTargetId.value;
  if (targetId === null) {
    return null;
  }

  return (
    attackTargets.value.find((target) => target.unitId === targetId)?.key ??
    null
  );
});

// The unit standing on the selected hex, if there is one. Its stats are the
// ones the battle has left it with, not the ones the scenario opened on.
const selectedUnit = computed<BattleUnit | null>(() => {
  const key = selectedKey.value;
  if (key === null) {
    return null;
  }

  const unitId = unitIdAt(key);
  if (unitId === null) {
    return null;
  }

  const unit = unitsById.value.get(unitId);
  if (unit === undefined) {
    return null;
  }

  return { ...unit, stats: statsOf(unitId) };
});

// The attack the unit the panels answer for makes. The card names it on the
// command button, and offers the cone switch on the strength of its kind — the
// switch belongs to a shooter and to nobody else.
const selectedAttack = computed<AttackStrategy | null>(() => {
  const unit = selectedUnit.value;
  if (unit === null) {
    return null;
  }

  const strategy = attackStrategyFor(unit.kind);
  const s = view.value;
  if (s.system?.combat && unit.kind === "bow") {
    const t = s.system.edition.rules.troops.find(v => v.id === s.system!.flags[unit.id]?.type);
    return { ...strategy, label: t && (t.base || t.id) === "Арб" ? "Стрельба / ближний бой" : "Атака" };
  }
  return strategy;
});

// The hexes a canopy shot from the selected unit could come down on, or nothing
// at all: with the cone switched off, with a unit that does not shoot, and with
// no unit selected. Off-board hexes are dropped here rather than in the cone
// itself, which knows nothing about the board it is read against.
const canopyConeKeys = computed<string[]>(() => {
  if (!showCanopyCone.value) {
    return [];
  }

  const unit = selectedUnit.value;
  if (unit === null || selectedAttack.value?.kind !== "canopy") {
    return [];
  }

  const from = cellOfUnit(unit.id);
  if (from === null) {
    return [];
  }

  const cell = cellOf(from);
  if (cell === null) {
    return [];
  }

  // The facing a hovered rotation handle stands for wins over the stored one, so
  // the cone swings round with the marker while the handles are out — the same
  // preview `markerFor` draws, answered by the hexes the unit would shoot.
  if (view.value.system) {
    const s = { ...view.value, system: view.value.system };
    // Empty cells, friendly formations and rotation preview are geometry,
    // not the current list of attackable enemies.
    return fireArea(s, unit.id, facingOf(unit.id)).map((t) => t.key);
  }
  return canopyCone(cell.col, cell.row, facingOf(unit.id))
    .map((coneCell) => cellKey(coneCell.col, coneCell.row))
    .filter((key) => cellOf(key) !== null);
});

// --- Сомкнутый Строй ---

// Every closed formation on the board: which units hold one, and the hex edges
// the chains are drawn on. Two spearmen of one army standing shoulder to
// shoulder and looking the same way hold one — `closedFormation` is where that
// rule is written out.
//
// Built off the army and the maps saying where each unit stands and which way it
// looks, not off `battleUnits`: the markers ask this whether their unit is in
// formation, and reading them back here would be a circle.
//
// A unit off the board is left out. Nothing in the battle takes a unit off it,
// but the shape below needs a hex to work with and dropping one is a line.
const formation = computed<Formation>(() =>
  closedFormation(
    army.value.flatMap<FormationUnit>((unit) => {
      const key = cellOfUnit(unit.id);
      const cell = key === null ? null : cellOf(key);
      if (cell === null) {
        return [];
      }

      return [
        {
          id: unit.id,
          col: cell.col,
          row: cell.row,
          kind: unit.kind,
          side: unit.side,
          facing: facingOf(unit.id),
        },
      ];
    }),
  ),
);

// What the board draws: one chain per pair, on the edge between the two hexes.
const formationLinks = computed<FormationLink[]>(() => formation.value.links);

// What the panels list under the unit they answer for. Read straight rather than
// as a `computed`, because it is asked of one unit at a time: the card asks about
// the selected unit, the terrain panel about whoever stands on the hex under the
// pointer.
//
// Сомкнутый Строй is the only modifier the prototype has. The list is what the
// panels draw, so the next one is an entry here rather than a second row on two
// panels.
function modifiersOf(unitId: string): UnitModifier[] {
  const s = view.value;
  if (s.system) {
    const k = s.system.flags[unitId];
    const t = s.system.edition.rules.troops.find((v) => v.id === k.type)!;
    const trace = s.system.log.find(
      (v) =>
        v.includes(unitsById.value.get(unitId)!.title + " · База") ||
        v.startsWith(unitsById.value.get(unitId)!.title + " →"),
    );
    return [
      {
        id: "constitution",
        icon: "§",
        label:
          t.name +
          " · " +
          (k.attacks
            ? "Атака использована"
            : "Атак " + (s.system.edition.rules.params.attacks - k.attacks)),
        hint:
          trace ??
          "Расход движения " +
            k.steps +
            " гекс. · Разбег " +
            k.run +
            " · Стрел " +
            k.arrows,
        sign: "positive",
      },
    ];
  }
  if (formation.value.unitIds.has(unitId)) {
    return [CLOSED_FORMATION];
  }

  return [];
}

// The marker that stands for a unit on its hex. It carries the short code, not
// the full title.
//
// The facing a hovered handle stands for wins over the stored one, so the unit
// is already turned that way while the pointer rests on the handle.
function markerFor(unit: BattleUnit): Unit {
  return {
    id: unit.id,
    cellKey: cellByUnitId.value[unit.id],
    kind: unit.kind,
    side: unit.side,
    name: unit.code,
    facing: facingOf(unit.id),
    stats: statsOf(unit.id),
  };
}

function cellOfUnit(unitId: string): string | null {
  if (view.value.system && view.value.system.flags[unitId]?.status !== "active")
    return null;
  return cellByUnitId.value[unitId] ?? null;
}

// Which way a unit looks, for everything drawn from the facing rather than
// ordered by it. The facing a hovered rotation handle stands for wins over the
// stored one, so the marker, the canopy cone and the formations around the unit
// all answer the handle before the click that commits it.
//
// The orders themselves read `facingByUnitId` straight: a move armed on the
// stored facing must not have its target hexes moved out from under the pointer.
function facingOf(unitId: string): number {
  const preview = unitId === rotatingUnitId.value ? hoveredFacing.value : null;
  return preview ?? facingByUnitId.value[unitId] ?? 0;
}

// The attack a unit on the board makes, which is its kind's. Melee for a unit
// the army no longer has, so a caller always has a strategy to work with.
function attackStrategyOf(unitId: string): AttackStrategy {
  const unit = unitsById.value.get(unitId);
  return attackStrategyFor(unit?.kind ?? "sword");
}

// Health and morale as the battle has left them. The scenario numbers are the
// fallback, which is what a unit nobody has touched yet still carries.
function statsOf(unitId: string): UnitStats {
  const stats = statsByUnitId.value[unitId] ??
    unitsById.value.get(unitId)?.stats ?? { health: 0, attack: 0, morale: 0 };
  const strength = strengthOf(unitId);
  return strength ? { ...stats, attack: Math.round(strength.attack * 100) / 100 } : stats;
}
export function strengthOf(id: string) {
  const s = view.value;
  if (!s.system?.combat || !s.units.some(u => u.id === id)) return null;
  return unitStrength({ ...s, system: s.system }, id);
}
// Start a new local battle with chosen strengths, without modifying an existing
// journal or affecting paid multiplayer hiring.
export function customizeStrength(counts: Record<string, number>) {
  if (network || !latest || !game.system?.combat || game.revision !== 0 ||
      game.system.result || game.scenarioId === "muster")
    throw Error("Численность можно задать до начала новой тренировки");
  const state = initialBattle(game.scenarioId, newBattleId());
  configure(state, latest, game.system.field, game.system.leaders, undefined,
    false, { version: 1, counts });
  install(state, []);
}

// What the unit has left of its allowance this turn. Read during a render that
// tracks signals, so the panel showing it follows every step and every turn.
function movesLeftOf(unitId: string): number {
  return movesLeftByUnitId.value[unitId] ?? 0;
}

// The allowance that count is read against this turn.
function movesTotalOf(unitId: string): number {
  return movesTotalByUnitId.value[unitId] ?? MOVE_ALLOWANCE;
}

function unitIdAt(key: string): string | null {
  for (const [unitId, cell] of Object.entries(cellByUnitId.value)) {
    if (cell === key && cellOfUnit(unitId) !== null) {
      return unitId;
    }
  }
  return null;
}

// The marker on a cell, for the read-only info panel. `selectedUnit` above
// answers with the battle unit instead, because the actions panel needs the
// full title.
function battleUnitAt(key: string): Unit | null {
  return battleUnits.value.find((unit) => unit.cellKey === key) ?? null;
}

// Whether the local player's unit is the one to move. The round still says
// whose side the turn belongs to: the button label under the roster and the
// players panel read this.
const localTurn = computed(() => activeUnit.value.side === LOCAL_SIDE);

// Whether the active unit may be given an order. Nothing drives the other army,
// so the local player gives orders to both sides: the enemy's turn is played by
// hand rather than skipped. The one thing that takes the board away is an open
// Оппортун. The window belongs to the unit holding the swing, and every order
// waits until the swing is answered.
const takingOrders = computed(
  () => !marching.value && !view.value.system?.result && !opportunityOpen.value,
);

// Arms the active unit for a move, or calls the move off if it is already
// armed. Nothing to arm on the enemy's turn: their units are watched, not
// played. Nothing to arm on a spent unit either — calling an armed move off
// stays open to it, or the last step of a turn would leave the board waiting
// for a click that can no longer land.
function toggleMove(): void {
  if (!takingOrders.value) {
    return;
  }

  const unitId = activeUnit.value.id;
  if (movingUnitId.value !== unitId && movesLeftOf(unitId) === 0) {
    return;
  }

  movingUnitId.value = movingUnitId.value === unitId ? null : unitId;
  cancelRotate();
  cancelAttack();
}

function cancelMove(): void {
  movingUnitId.value = null;
}

// Disarms every command at once, for the one key that means "never mind".
function cancelActions(): void {
  stopMarch();
  clearActions();
}
function clearActions() {
  cancelMove();
  cancelRotate();
  cancelAttack();
}

// Puts the rotation handles on the active unit, or takes them back if they are
// already out. Gated on the local turn and on the allowance, the same way a
// move is: turning on the spot is work too.
function toggleRotate(): void {
  if (!takingOrders.value) {
    return;
  }

  const unitId = activeUnit.value.id;
  if (rotatingUnitId.value === unitId) {
    cancelRotate();
    return;
  }

  if (!view.value.system && movesLeftOf(unitId) === 0) {
    return;
  }

  if (!canTurn(unitId)) return;
  rotatingUnitId.value = unitId;
  hoveredFacing.value = null;
  movingUnitId.value = null;
  cancelAttack();
}

function cancelRotate(): void {
  rotatingUnitId.value = null;
  hoveredFacing.value = null;
}

// The handle under the pointer, or `null` once the pointer leaves it. Drives
// the preview in `markerFor`.
function hoverFacing(facing: number | null): void {
  hoveredFacing.value = facing;
}

function rotateUnit(facing: number) {
  if (rotatingUnitId.value === null) return;
  cancelRotate();
  issue({ type: "rotate", facing });
}
export const marching = signal(false);
let marchId = 0;
export function stopMarch() {
  marchId++;
  marching.value = false;
}

function moveUnit(key: string) {
  const id = movingUnitId.value;
  if (
    !id ||
    !allowed.value ||
    !takingOrders.value ||
    actor(game) !== id ||
    view.value.revision !== game.revision ||
    marching.value
  )
    return;
  const route = movementRange.value.get(key);
  if (!route && !moveTargets.value.some((t) => t.key === key)) return;
  cancelMove();
  // A single step also supports partial payment towards an expensive tile.
  if (!route || (!route.pivot && !route.previous?.previous)) {
    issue({ type: "move", key });
    return;
  }
  void march(id, route);
}

async function march(id: string, route: Route) {
  const token = ++marchId;
  marching.value = true;
  let expected = game;
  try {
    const orders = marchOrders(route);
    for (const [index, action] of orders.entries()) {
      if (
        token !== marchId ||
        game !== expected ||
        !allowed.value ||
        game.opportunities.length ||
        actor(game) !== id ||
        game.system?.result
      )
        break;
      const revision = game.revision;
      const accepted = await dispatch(action);
      if (
        !accepted ||
        token !== marchId ||
        game.revision !== revision + 1 ||
        game.opportunities.length ||
        game.system?.result ||
        actor(game) !== id
      )
        break;
      const unit = game.units.find((u) => u.id === id);
      // Ice, a partial step or an interrupted rotation can spend points
      // without reaching the projected position. Never continue from there.
      if (
        !unit ||
        (action.type === "move"
          ? unit.cell !== action.key
          : unit.facing !== action.facing)
      )
        break;
      expected = game;
      if (index + 1 < orders.length)
        await new Promise<void>((resolve) =>
          window.setTimeout(resolve, action.type === "move" ? STEP_MS : 120),
        );
    }
  } finally {
    if (token === marchId) stopMarch();
  }
}
function endTurn() {
  issue({ type: opportunityOpen.value ? "pass" : "endTurn" });
}
function accelerateUnit() {
  issue({ type: "accelerate" });
}
function strikeUnit(targetId: string) {
  if (!attackTargets.value.some((t) => t.unitId === targetId)) return;
  issue(
    opportunityOpen.value
      ? { type: "opportunity" }
      : { type: "attack", targetId },
  );
}

function showResult(before: BattleState, next: BattleState) {
  view.value = next;
  const mover = next.units.find((u, i) => u.cell !== before.units[i].cell);
  if (mover) {
    focusCell(mover.cell);
    movement.value = {
      unitId: mover.id,
      fromKey: before.units.find((u) => u.id === mover.id)!.cell,
      seq: ++movementSeq,
    };
    window.clearTimeout(movementTimer);
    movementTimer = window.setTimeout(() => {
      movement.value = null;
    }, STEP_MS + STEP_TAIL_MS);
  }
  if (before.round !== next.round || before.order[before.turnIndex] !== next.order[next.turnIndex])
    selectUnit(activeUnit.value.id);
  if (next.opportunities.length) {
    cancelActions();
    attackingUnitId.value = actor(next);
  }
}

// Only the projection waits for impact. Replacing a visual cannot cancel damage.
export function issue(action: Action) {
  stopMarch();
  void dispatch(action);
}
function dispatch(action: Action) {
  if (
    strike.value &&
    opportunityOpen.value &&
    view.value.revision !== game.revision
  )
    return;
  const before = game;
  const actorId = actor(before);
  const command = {
    battleId: before.battleId,
    revision: before.revision,
    actorId,
    action,
  };
  if (network) return send(command);
  const next = applyCommand(before, command, board.value);
  if (next === before) return;
  commands.push(command);
  project(next, command);
  return true;
}
export function receiveBattle({ state, last }: Snapshot) {
  if (state.system) field.value = state.system.field;
  if (
    last &&
    state.battleId === game.battleId &&
    state.revision === game.revision + 1 &&
    !strike.value
  )
    project(state, last);
  else install(state, []);
}
function project(next: BattleState, command: BattleCommand) {
  const before = game;
  const { action, actorId } = command;
  game = next;
  if (action.type !== "accelerate") clearActions();
  if (action.type !== "attack" && action.type !== "opportunity") {
    showResult(before, next);
    return;
  }
  const counter = action.type === "opportunity";
  const targetId =
    action.type === "attack"
      ? action.targetId
      : before.opportunities[0].victimId;
  const target = targetsForUnit(before, actorId).find(
    (t) => t.unitId === targetId,
  )!;
  const attacker = before.units.find((u) => u.id === actorId)!;
  const kind = before.system?.combat && target.mode
    ? target.mode === "melee" ? "melee" : "canopy"
    : attackStrategyFor(attacker.kind).kind;
  const flying = kind === "canopy";
  const seq = ++strikeSeq;
  strike.value = {
    attackerId: actorId,
    targetId,
    kind,
    direct: !!before.system?.combat && target.mode === "direct",
    fromKey: attacker.cell,
    toKey: target.key,
    direction: target.direction,
    phase: flying ? "flight" : "impact",
    seq,
  };
  const overMs = flying ? SHOT_MS + PUNCH_MS - PUNCH_IMPACT_MS : PUNCH_MS;
  window.clearTimeout(impactTimer);
  window.clearTimeout(strikeTimer);
  const previous = before.units.find((u) => u.id === targetId)!;
  if (!counter)
    view.value = {
      ...next,
      units: next.units.map((u) => (u.id === targetId ? previous : u)),
    };
  impactTimer = window.setTimeout(
    () => {
      if (strike.value?.seq !== seq) return;
      if (flying) strike.value = { ...strike.value, phase: "impact" };
      if (counter) {
        const stats = next.units.find((u) => u.id === targetId)!.stats;
        view.value = {
          ...before,
          units: before.units.map((u) =>
            u.id === targetId ? { ...u, stats } : u,
          ),
        };
      } else if (game === next) view.value = next;
    },
    flying ? SHOT_MS : PUNCH_IMPACT_MS,
  );
  strikeTimer = window.setTimeout(() => {
    if (strike.value?.seq !== seq) return;
    strike.value = null;
    if (counter) showResult(before, next);
  }, overMs);
}

function install(
  state: BattleState,
  history: BattleCommand[],
  timeline: Switch[] = [],
) {
  stopMarch();
  batch(() => {
    window.clearTimeout(impactTimer);
    window.clearTimeout(strikeTimer);
    window.clearTimeout(movementTimer);
    movement.value = null;
    strike.value = null;
    cancelActions();
    hoverCell(null);
    showCanopyCone.value = false;
    game = state;
    commands = history;
    switches = timeline;
    selectedScenarioId.value = state.scenarioId;
    view.value = state;
    selectUnit(activeUnit.value.id);
    if (state.opportunities.length) attackingUnitId.value = actor(state);
  });
}
function selectScenario(id: string) {
  if (id !== game.scenarioId)
    try {
      const next = initialBattle(id, newBattleId());
      if (latest) configure(next, latest, field.value);
      install(next, []);
    } catch (e) {
      alert(String(e));
    }
}
export function saveTraining() {
  return encodeBattle(
    game,
    commands,
    field.value.extra?.length
      ? { ...field.value, name: field.value.name.trim() || "Поле" }
      : undefined,
    switches,
  );
}
export function restoreTraining(json: string) {
  const {
    state,
    commands: history,
    field: restored,
    switches: timeline,
  } = decodeBattle(json);
  if (restored || field.value.extra?.length)
    field.value = restored ?? { name: "Исходное поле", cells: standard };
  install(state, history, timeline);
  refreshTraining();
}
// Arms the active unit for an attack, or calls the attack off if it is already
// armed. Gated the way a move is — the enemy's units are watched, not played,
// and a spent unit swings at nothing. On top of that an attack needs somebody to
// swing at: with nobody in reach the order is not refused, it simply has nothing
// to arm, and the board is left as it stands.
function attackUnit(): void {
  if (!takingOrders.value) {
    return;
  }

  const unitId = activeUnit.value.id;
  if (attackingUnitId.value === unitId) {
    cancelAttack();
    return;
  }

  if (!view.value.system && movesLeftOf(unitId) === 0) {
    return;
  }

  if (targetsFor(unitId).length === 0) {
    return;
  }

  cancelMove();
  cancelRotate();
  attackingUnitId.value = unitId;
  hoveredTargetId.value = null;
}

function cancelAttack(): void {
  attackingUnitId.value = null;
  hoveredTargetId.value = null;
}

// The target under the pointer, or `null` once the pointer leaves it. Drives
// both the marker's own answer and the bar slices blinked on it.
function hoverAttackTarget(unitId: string | null): void {
  hoveredTargetId.value = unitId;
}

// Draws the canopy cone on the board, or takes it off. Not gated on the turn or
// on the side: the cone says where a shot could come down, and that is worth
// reading whoever the shooter is.
function setCanopyCone(shown: boolean): void {
  showCanopyCone.value = shown;
}

// Selects a unit on the board from a control outside the canvas — a roster row
// or a card in the turn order bar.
function selectUnit(unitId: string): void {
  const cell = cellOfUnit(unitId);
  if (cell === null) {
    return;
  }

  // A move or rotation armed on some other unit was aimed at the board, and
  // neither the roster nor the turn bar is the board.
  //
  // A swing an Оппортун has armed survives it: that one is not the local
  // player's to call off, and reading a unit's card while the window is open
  // must not take the enemy's blow off the board.
  if (!opportunityOpen.value) {
    cancelActions();
  }

  focusCell(cell);
}

export {
  ACCELERATE_MORALE_COST,
  MOVE_ALLOWANCE,
  PUNCH_IMPACT_MS,
  PUNCH_MS,
  SHOT_MS,
  STEP_MS,
  accelerateUnit,
  activeUnit,
  armedAttack,
  attackFromKey,
  attackTargets,
  attackUnit,
  attackingUnitId,
  battleUnitAt,
  battleUnits,
  canAccelerate,
  canAttack,
  cancelActions,
  cancelAttack,
  cancelRotate,
  canopyConeKeys,
  endTurn,
  formationLinks,
  hoverAttackTarget,
  hoverFacing,
  hoveredTargetId,
  hoveredTargetKey,
  localArmy,
  localTurn,
  modifiersOf,
  movement,
  moveTargets,
  moveUnit,
  movesLeftOf,
  movesTotalOf,
  movingUnitId,
  opportunityAttacker,
  opportunityAttackerId,
  opportunityOpen,
  opportunityUnits,
  opportunityVictimId,
  pendingDamage,
  rotateCellKey,
  rotateUnit,
  rotatingUnitId,
  roundBreakOffset,
  roundNumber,
  selectScenario,
  selectUnit,
  selectedAttack,
  selectedUnit,
  setCanopyCone,
  showCanopyCone,
  statsOf,
  strike,
  strikeUnit,
  toggleMove,
  toggleRotate,
  turnQueue,
  unitIdAt,
};
export type { BattleUnit, MoveTarget, Opportunity, OpportunityTrigger, Strike };

export function changeField(next: Field) {
  if (game.system) {
    if (
      commands.length &&
      !confirm("Смена карты начнёт тренировку заново. Продолжить?")
    )
      return false;
    try {
      const state = configure(
        initialBattle(game.scenarioId, newBattleId()),
        game.system.edition,
        { ...next, name: next.name.trim() || "Поле" },
        game.system.leaders,
      );
      field.value = next;
      install(state, []);
      return true;
    } catch (e) {
      alert(String(e));
      return false;
    }
  }
  const cells = new Set([...standardBoard, ...(next.extra ?? [])]);
  if (
    commands.some((c) => c.action.type === "move" && !cells.has(c.action.key))
  ) {
    if (!confirm("На удаляемых гексах были ходы. Начать сценарий заново?"))
      return false;
    install(initialBattle(game.scenarioId, newBattleId()), []);
  }
  field.value = next;
  return true;
}
