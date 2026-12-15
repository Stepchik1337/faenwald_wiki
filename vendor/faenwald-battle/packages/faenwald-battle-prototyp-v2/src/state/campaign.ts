import { SCENARIOS } from "./scenario-state";
import type { BattleState, BattleCommand, Action } from "./battle-engine";
import { type Edition, type Land, validRules } from "./constitution";
import {
  geometry,
  neighbours,
  standard,
  standardBoard,
  validField,
  type Field,
} from "./grid-state";
import {
  bearingBetween,
  frontDirections,
  neighborCell,
  forwardCone,
  flankDirections,
} from "../hex/hex-layout";
import { resolve, mounted, strength, fightingStrength, type Contact } from "./resolution";
type Unit = BattleState["units"][number];
function flags() {
  return {
    type: "",
    attacks: 0,
    boost: false,
    turns: 0,
    done: false,
    reacted: false,
    run: 0,
    steps: 0,
    start: "",
    arrows: 0,
    cooldown: 0,
    progress: 0,
    toward: "",
    status: "active" as "active" | "flee" | "dead",
  };
}
export type CombatRevision = {
  version: 1;
  counts: Record<string, number>;
};
export type System = {
  combat?: CombatRevision;
  edition: Edition;
  mapVersion: 1;
  field: Field;
  tiles: Record<string, Land>;
  flags: Record<string, ReturnType<typeof flags>>;
  rotation: number | null;
  log: string[];
  seed: number;
  horses: Record<string, string>;
  offers: string[];
  result: string;
  leaders: string[];
};
type State = BattleState & { system: System };
const at = (s: State, id: string) => s.units.find((u) => u.id === id)!;
const f = (s: State, u: Unit) => s.system.flags[u.id];
const rules = (s: State) => s.system.edition.rules;
const troop = (s: State, u: Unit) =>
  rules(s).troops.find(
    (t) => t.id === (s.system.flags[u.id]?.type || rules(s).lineup[u.code]),
  )!;
const alive = (s: State, u: Unit) => f(s, u).status === "active";
const tile = (s: State, key: string) => s.system.tiles[key];
const landAt = (s: State, key: string) =>
  rules(s).terrain[
    tile(s, key) === "water" && rules(s).winter ? "plain" : tile(s, key)
  ];
const around = (key: string) => {
  const { col, row } = geometry(key);
  return neighbours(col, row);
};
const occupied = (s: State, key: string) =>
  s.units.find((u) => alive(s, u) && u.cell === key);
const note = (s: State, text: string) => {
  s.system.log = [text, ...s.system.log.slice(0, 19)];
};
export const ticks = (n: number) => Math.round(n * 1e6);
const amount = (n: number) => ticks(n) / 1e6;
const nextTo = (key: string, d: number) => {
  const { col, row } = geometry(key),
    v = neighborCell(col, row, d)!;
  return v.col + "," + v.row;
};
export function configure(
  s: BattleState,
  edition: Edition,
  field: Field = { name: "Исходное поле", cells: standard },
  leaders: string[] = [],
  hired?: Record<string, string>,
  continuing = false,
  combat: CombatRevision | null = {
    version: 1,
    counts: Object.fromEntries(s.units.map((u) => [u.id, 100])),
  },
) {
  if (
    !validRules(edition.rules) ||
    !validField(field) ||
    edition.rules.params.ratio < 0 ||
    edition.rules.inclusive === null ||
    !Number.isSafeInteger(edition.id) ||
    typeof edition.hash !== "string" ||
    edition.hash.length > 64
  )
    throw Error("Несовместимая редакция правил или карты");
  if (
    !Array.isArray(leaders) ||
    leaders.length > 2 ||
    leaders.some((id) => !s.units.some((u) => u.id === id)) ||
    new Set(leaders.map((id) => at(s as State, id).side)).size !==
      leaders.length
  )
    throw Error("Проверьте назначение правителей");
  if (combat && (
    combat.version !== 1 || Object.keys(combat).length !== 2 ||
    !combat.counts || typeof combat.counts !== "object" || Array.isArray(combat.counts) ||
    Object.keys(combat.counts).length !== s.units.length ||
    s.units.some((u) => !Number.isInteger(combat.counts[u.id]) ||
      combat.counts[u.id] < 1 || combat.counts[u.id] > 100)
  )) throw Error("Численность отряда должна быть от 1 до 100");
  const keys = [...standardBoard, ...(field.extra ?? [])];
  const sys: System = {
    ...(combat ? { combat: structuredClone(combat) } : {}),
    edition: structuredClone(edition),
    mapVersion: 1,
    field: structuredClone(field),
    tiles: Object.fromEntries(keys.map((k, i) => [k, field.cells[i]])),
    flags: {},
    rotation: null,
    log: [],
    seed: [...s.battleId].reduce(
      (x, c) => Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0,
      2166136261,
    ),
    horses: {},
    offers: [],
    result: "",
    leaders,
  };
  s.system = sys;
  const st = s as State,
    r = rules(st);
  for (const u of s.units) {
    const t = hired ? r.troops.find((v) => v.id === hired[u.id]) : troop(st, u);
    if (!t || (!continuing && !landAt(st, u.cell)?.pass))
      throw Error("Недоступная стартовая позиция " + u.cell);
    const full = combat ? strength(t, combat.counts[u.id]) : t;
    u.stats = {
      health: full.health,
      attack: full.attack,
      morale:
        full.morale +
        (leaders.some((id) => at(st, id).side === u.side)
          ? r.params.leader
          : 0),
    };
    u.kind = t.group === "horse" ? "sword" : t.group;
    u.code = (t.base || t.id) as Unit["code"];
    u.title = (leaders.includes(u.id) ? "♛ " : "") + t.name;
    u.initiative = u.total = u.left = t.speed;
    sys.flags[u.id] = {
      ...flags(),
      type: t.id,
      arrows: t.group === "bow" ? r.params.arrows : 0,
      start: u.cell,
    };
  }
  sortInitiative(st);
  return s;
}
function sortInitiative(st: State) {
  const s = st,
    r = rules(st);
  s.order = [...s.units]
    .sort(
      (a, b) =>
        b.initiative - a.initiative ||
        r.priority.indexOf(troop(st, a).group) -
          r.priority.indexOf(troop(st, b).group) ||
        Number(b.side === (r.blueFirst ? "blue" : "red")) -
          Number(a.side === (r.blueFirst ? "blue" : "red")),
    )
    .map((u) => u.id);
}

/** Keep the current turn and spent resources. Reorder only at the round boundary. */
export function adoptEdition(
  before: BattleState,
  edition: Edition,
  field?: Field,
  hired?: Record<string, string>,
  combat: CombatRevision | null = before.system?.combat ?? null,
) {
  const old = before.system;
  if (
    old?.result ||
    !before.units.length ||
    (old?.edition.id === edition.id && old.edition.hash === edition.hash)
  )
    return before;
  const next = structuredClone(before);
  const scenario = SCENARIOS.find((s) => s.id === before.scenarioId);
  const types = old
    ? Object.fromEntries(
        before.units.map((u) => {
          const id = old.flags[u.id].type;
          const code = scenario?.deployment.find((d) => d.unit.id === u.id)
            ?.unit.code;
          if (code && old.edition.rules.lineup[code] === id)
            return [u.id, edition.rules.lineup[code]];
          const base = old.edition.rules.troops.find((t) => t.id === id)?.base;
          return [
            u.id,
            edition.rules.troops.some((t) => t.id === id) ? id : base || u.code,
          ];
        }),
      )
    : hired;
  configure(next, edition, old?.field ?? field, old?.leaders, types, true, combat);
  const generated = next.system!;
  if (old) next.system = structuredClone(old);
  const sys = next.system!;
  sys.edition = generated.edition;
  if (before.revision > 0) next.order = [...before.order];
  for (const [i, u] of next.units.entries()) {
    const prev = before.units[i],
      k = sys.flags[u.id];
    const prior = old?.edition.rules.troops.find((t) => t.id === k.type);
    k.type = generated.flags[u.id].type;
    if (prior && old) {
      const priorFull = old.combat ? strength(prior, old.combat.counts[u.id]) : prior;
      const leader = old.leaders.some((id) =>
        before.units.some((v) => v.id === id && v.side === u.side),
      );
      u.stats.health =
        prev.stats.health <= 0
          ? prev.stats.health
          : Math.max(
              Math.min(1, u.stats.health),
              u.stats.health - Math.max(0, priorFull.health - prev.stats.health),
            );
      u.stats.morale =
        prev.stats.morale <= 0
          ? prev.stats.morale
          : Math.max(
              1,
              u.stats.morale +
                prev.stats.morale -
                priorFull.morale -
                (leader ? old.edition.rules.params.leader : 0),
            );
      if (prior.group === "bow")
        k.arrows = Math.max(
          0,
          generated.flags[u.id].arrows -
            Math.max(0, old.edition.rules.params.arrows - k.arrows),
        );
      else k.arrows = generated.flags[u.id].arrows;
    } else if (before.revision) {
      u.stats.health = Math.min(prev.stats.health, u.stats.health);
      u.stats.morale = Math.min(prev.stats.morale, u.stats.morale);
      k.done = before.order.indexOf(u.id) < before.turnIndex;
      k.reacted = before.spent.includes(u.id);
    }
    u.left = Math.max(0, u.total - Math.max(0, prev.total - prev.left));
  }
  note(next as State, "Действует редакция № " + edition.id);
  return next;
}

function roll(s: State, n: number) {
  s.system.seed = (Math.imul(1664525, s.system.seed) + 1013904223) >>> 0;
  return Math.floor((s.system.seed * n) / 4294967296) + 1;
}
function morale(s: State) {
  const p = rules(s).params;
  for (
    let current = s.units.find(gone);
    current;
    current = s.units.find(gone)
  ) {
    const dead = current.stats.health <= 0,
      leader = s.system.leaders.includes(current.id);
    f(s, current).status = dead ? "dead" : "flee";
    note(s, current.title + (dead ? " · уничтожен" : " · бегство"));
    if (leader && dead) {
      const d = roll(s, 3);
      note(
        s,
        "Правитель · d3 = " + d + " · " + ["", "гибель", "плен", "спасение"][d],
      );
    }
    const near = around(current.cell),
      far = new Set(near.flatMap(around));
    for (const v of s.units)
      if (v.side === current.side && alive(s, v)) {
        const penalty =
          (near.includes(v.cell) ? p.near : far.has(v.cell) ? p.far : 0) *
          (leader ? p.panic : 1);
        v.stats.morale = Math.max(0, amount(v.stats.morale - penalty));
      }
  }
  function gone(v: Unit) {
    return alive(s, v) && (v.stats.health <= 0 || v.stats.morale <= 0);
  }
  const remaining = new Set(
    s.units.filter((u) => alive(s, u)).map((u) => u.side),
  );
  if (remaining.size < 2) {
    s.system.result = remaining.size
      ? remaining.has("red")
        ? "Победа красных"
        : "Победа синих"
      : "Обе стороны выбыли";
    s.opportunities = [];
  }
}
export function moves(s: State, id: string) {
  const u = at(s, id),
    k = f(s, u),
    t = troop(s, u),
    horse = mounted(t),
    p = rules(s).params;
  if (
    !alive(s, u) ||
    s.system.result ||
    !u.left ||
    k.reacted ||
    (k.attacks && !t.abilities.includes("mobile")) ||
    s.opportunities.length
  )
    return [];
  if (
    t.id === "ЛКа" &&
    around(u.cell).some((key) => {
      const v = occupied(s, key);
      return v && v.side !== u.side && troop(s, v).group === "bow";
    })
  )
    return [];
  const front = frontDirections(u.facing);
  return (t.group === "spear" ? [30, 90, 150, 210, 270, 330] : front).flatMap(
    (direction) => {
      const key = nextTo(u.cell, direction),
        land = landAt(s, key),
        prev = landAt(s, u.cell);
      if (
        !land?.pass ||
        occupied(s, key) ||
        (horse &&
          k.steps &&
          (tile(s, u.cell) === "forest" || tile(s, key) === "forest"))
      )
        return [];
      const base = horse && tile(s, key) === "bush" ? p.brush : land.cost;
      const cost = ticks(
        base *
          (land.height > prev.height ? p.climb : 1) *
          (front.includes(direction) ? 1 : p.sideStep),
      );
      return [
        { key, direction, cost: cost - (k.toward === key ? k.progress : 0) },
      ];
    },
  );
}
export function canBoost(s: State, u: Unit) {
  return (
    alive(s, u) &&
    !s.system.result &&
    !f(s, u).boost &&
    !f(s, u).reacted &&
    u.left > 0 &&
    u.stats.morale >= rules(s).params.boost &&
    !(mounted(troop(s, u)) && tile(s, u.cell) === "forest") &&
    (!f(s, u).attacks || troop(s, u).abilities.includes("mobile"))
  );
}
export function rotationCost(s: State, u: Unit) {
  return troop(s, u).armor === "heavy" && f(s, u).turns < rules(s).params.free
    ? 0
    : rules(s).params.turn;
}
function shotPath(s: State, u: Unit, target: string, distance: number) {
  let ring = new Set([u.cell]);
  for (let i = 1; i <= distance; i++) {
    const next = new Set<string>();
    for (const k of ring)
      for (const d of frontDirections(u.facing)) {
        const key = nextTo(k, d);
        if (
          landAt(s, key) &&
          tile(s, key) !== "mountain" &&
          !(
            tile(s, u.cell) === "forest" &&
            tile(s, key) === "forest" &&
            distance > 1
          )
        )
          next.add(key);
      }
    ring = next;
  }
  return ring.has(target);
}
function historicalTargets(s: State, id: string) {
  const u = at(s, id),
    a = troop(s, u),
    k = f(s, u),
    p = rules(s).params;
  if (
    !alive(s, u) ||
    s.system.result ||
    k.attacks >= p.attacks ||
    k.reacted ||
    k.cooldown > s.round
  )
    return [];
  const { col, row } = geometry(u.cell);
  const range =
    a.id === "КЛуч" ? p.mounted : p.range + landAt(s, u.cell).height;
  const area = forwardCone(
    col,
    row,
    u.facing,
    a.abilities.includes("arc") && k.arrows ? Math.max(1, range) : 1,
  );
  if (a.id === "КЛуч")
    for (const key of around(u.cell).filter(
      (k) => !area.some((c) => c.col + "," + c.row === k),
    ))
      area.push({ ...geometry(key), distance: 1 });
  return area.flatMap(({ col: x, row: y, distance }) => {
    const key = x + "," + y,
      b = occupied(s, key);
    if (!b || u.side === b.side) return [];
    const mode: Contact["mode"] =
      distance > 1
        ? "arc"
        : a.id === "КЛуч" && k.arrows && landAt(s, key).direct
          ? "direct"
          : "melee";
    if (
      mode === "arc" &&
      (!landAt(s, key).arc || !shotPath(s, u, key, distance))
    )
      return [];
    if (
      mode === "melee" &&
      troop(s, b).id === "КЛуч" &&
      b.cell !== f(s, b).start
    )
      return [];
    return [
      { unitId: b.id, key, direction: bearingBetween(col, row, x, y), mode },
    ];
  });
}
type FieldTarget = { key: string; direction: number; mode: Contact["mode"] };

// The same terrain/facing/line-of-sight calculation feeds empty-cell
// highlighting and actual target validation. Direct fire follows the two
// straight front rays; a blocked ray cannot resume behind an obstacle.
export function fireArea(s: State, id: string, facing?: number): FieldTarget[] {
  const original = at(s, id);
  const a = troop(s, original), k = f(s, original), p = rules(s).params;
  if (!alive(s, original) || s.system.result || !k.arrows ||
      (!a.abilities.includes("arc") && !a.abilities.includes("direct")))
    return [];
  const u = { ...original, facing: facing ?? original.facing };
  const { col, row } = geometry(u.cell);
  const base = s.system.combat ? a.base || a.id : a.id;
  const horse = base === "КЛуч";
  const range = horse ? p.mounted : p.range + landAt(s, u.cell).height;
  const result = new Map<string, FieldTarget>();
  function add(key: string, mode: Contact["mode"]) {
    const dest = geometry(key);
    result.set(key, { key, mode,
      direction: bearingBetween(col, row, dest.col, dest.row) });
  }
  if (a.abilities.includes("arc")) {
    for (const cell of forwardCone(col, row, u.facing, Math.max(0, range))) {
      const key = cell.col + "," + cell.row;
      // The first ring remains melee for foot archers, not a lobbed shot.
      if (cell.distance > 1 && landAt(s, key)?.arc && shotPath(s, u, key, cell.distance))
        add(key, "arc");
    }
  }
  if (a.abilities.includes("direct")) {
    if (horse) {
      if (!s.system.combat || k.steps > 0) for (const key of around(u.cell))
        if (landAt(s, key)?.direct) add(key, "direct");
    } else if (s.system.combat) {
      const height = landAt(s, u.cell).height;
      const limit = base === "Арб" ? 3 : 2;
      for (const direction of frontDirections(u.facing)) {
        let key = u.cell;
        for (let distance = 1; distance <= limit; distance++) {
          key = nextTo(key, direction);
          const land = landAt(s, key);
          if (!land?.direct || tile(s, key) === "mountain") break;
          const forest = tile(s, key) === "forest";
          if (distance > 1 && !(tile(s, u.cell) === "forest" && forest))
            add(key, "direct");
          // A target on this hex can be hit, but units at the same or greater
          // height and forest stop the ray from reaching the next hex.
          if (forest || (occupied(s, key) && land.height >= height)) break;
        }
      }
    }
  }
  return [...result.values()];
}

export function targets(s: State, id: string) {
  if (!s.system.combat) return historicalTargets(s, id);
  const u = at(s, id), a = troop(s, u), k = f(s, u), p = rules(s).params;
  if (!alive(s, u) || s.system.result || k.attacks >= p.attacks ||
      k.reacted || k.cooldown > s.round) return [];
  const { col, row } = geometry(u.cell);
  const cells = new Map<string, FieldTarget>();
  const horse = (a.base || a.id) === "КЛуч";
  const melee = horse ? around(u.cell) : frontDirections(u.facing).map(d => nextTo(u.cell, d));
  for (const key of melee) if (landAt(s, key)) {
    const pos = geometry(key);
    cells.set(key, { key, mode: "melee", direction: bearingBetween(col, row, pos.col, pos.row) });
  }
  for (const cell of fireArea(s, id)) cells.set(cell.key, cell);
  return [...cells.values()].flatMap(cell => {
    const b = occupied(s, cell.key);
    if (!b || b.side === u.side ||
        (cell.mode === "melee" && (troop(s, b).base || troop(s, b).id) === "КЛуч" &&
          b.cell !== f(s, b).start)) return [];
    return [{ ...cell, unitId: b.id }];
  });
}

export function unitStrength(s: State, id: string) {
  const u = at(s, id);
  return fightingStrength(troop(s, u), s.system.combat?.counts[id] ?? 100, u.stats.health);
}
export function impact(s: State, u: Unit, v: Unit, mode: Contact["mode"]) {
  const a = geometry(u.cell),
    b = geometry(v.cell);
  const angle = Math.abs(
    ((bearingBetween(b.col, b.row, a.col, a.row) - v.facing + 540) % 360) - 180,
  );
  const cover = flankDirections(v.facing).filter((d) => {
    const key = nextTo(v.cell, d),
      ally = occupied(s, key);
    return (
      !landAt(s, key)?.pass ||
      (ally &&
        ally.side === v.side &&
        ally.facing === v.facing &&
        troop(s, ally).group === "spear")
    );
  }).length;
  return resolve(rules(s), {
    a: troop(s, u),
    b: troop(s, v),
    count: s.system.combat?.counts[u.id] ?? 100,
    health: u.stats.health,
    linear: !!s.system.combat,
    face: angle < 60 ? "front" : angle > 120 ? "rear" : "flank",
    mode,
    run: f(s, u).run,
    cover,
    origin: tile(s, u.cell),
    target: tile(s, v.cell),
  });
}
function reactions(s: State, u: Unit, arrival = false) {
  s.opportunities = s.order
    .filter((id) => {
      const v = at(s, id),
        t = targets(s, id).find((x) => x.unitId === u.id);
      return (
        t &&
        !f(s, v).attacks &&
        (!arrival || t.mode !== "melee") &&
        !(t.mode !== "melee" && troop(s, u).id === "ЛКа")
      );
    })
    .map((attackerId) => ({
      attackerId,
      victimId: u.id,
      trigger: arrival ? "arrive" : "leave",
    }));
  return !!s.opportunities.length;
}
function finish(s: State) {
  f(s, at(s, s.order[s.turnIndex])).done = true;
  do {
    if (++s.turnIndex === s.order.length) {
      s.turnIndex = 0;
      s.round++;
      sortInitiative(s);
      s.spent = [];
      for (const v of s.units) {
        const k = f(s, v);
        Object.assign(k, {
          attacks: 0,
          boost: false,
          turns: 0,
          done: false,
          reacted: false,
          run: 0,
          steps: 0,
          start: v.cell,
        });
        v.left = v.total = troop(s, v).speed;
      }
    }
  } while (!alive(s, at(s, s.order[s.turnIndex])));
  s.movedThisTurn = false;
}
function resume(s: State, u: Unit) {
  if (!alive(s, u)) {
    s.heldMove = null;
    s.system.rotation = null;
    return;
  }
  const k = f(s, u);
  if (s.system.rotation !== null) {
    u.left = amount(u.left - rotationCost(s, u));
    u.facing = s.system.rotation;
    s.system.rotation = null;
    k.turns++;
    k.run = 0;
    k.progress = 0;
  }
  if (!s.heldMove) return;
  const key = s.heldMove;
  s.heldMove = null;
  const step = moves(s, u.id).find((x) => x.key === key);
  if (!step) return;
  k.progress = 0;
  k.toward = "";
  u.left = amount(u.left - step.cost / 1e6);
  k.steps++;
  const land = tile(s, key),
    p = rules(s).params,
    t = troop(s, u);
  if (land === "water" && rules(s).winter) {
    const chance = mounted(t)
      ? t.armor === "heavy"
        ? p.iceKnight
        : p.iceHorse
      : t.armor === "heavy"
        ? p.iceHeavy
        : p.ice;
    const die = roll(s, 10000);
    note(s, "Лёд · " + die + "/10000");
    if (die <= chance * 100) {
      u.stats.health = Math.max(
        0,
        amount(u.stats.health - ((s.system.combat ? strength(t, s.system.combat.counts[u.id]).health : t.health) * p.iceLoss) / 100),
      );
      morale(s);
      return;
    }
  }
  u.cell = key;
  s.movedThisTurn = true;
  k.run++;
  reactions(s, u, true);
}
export function perform(before: State, c: BattleCommand): BattleState {
  if (before.system.result || before.system.edition.rules.algorithm !== 2)
    return before;
  const s = structuredClone(before),
    u = at(s, c.actorId),
    k = f(s, u),
    p = rules(s).params,
    a: Action = c.action;
  const active = at(s, s.order[s.turnIndex]);
  switch (a.type) {
    case "dismount":
    case "remount": {
      const t = troop(s, u),
        off = a.type === "dismount",
        horse = s.system.horses[u.cell];
      const foot = (id: string) =>
        (
          ({ ЛКа: "ЛКо", СКа: "СКо", ТКа: "ТКо", КЛуч: "Луч" }) as Record<
            string,
            string
          >
        )[id];
      const code = t.base || t.id;
      if (
        k.reacted ||
        k.attacks ||
        (off &&
          (!t.abilities.includes("mount") || horse || u.left < p.dismount)) ||
        (!off && (!horse || foot(horse) !== code))
      )
        return before;
      const dest = rules(s).troops.find(
        (v) => v.id === (off ? foot(code) : horse),
      );
      if (!dest) return before;
      if (off) {
        s.system.horses[u.cell] = code;
        u.left = amount(u.left - p.dismount);
      } else delete s.system.horses[u.cell];
      k.type = dest.id;
      k.run = 0;
      k.progress = 0;
      u.stats.health = amount((dest.health * u.stats.health) / t.health);
      u.stats.attack = s.system.combat ? strength(dest, s.system.combat.counts[u.id]).attack : dest.attack;
      u.title = (s.system.leaders.includes(u.id) ? "♛ " : "") + dest.name;
      u.code = dest.id as Unit["code"];
      u.kind = dest.group === "horse" ? "sword" : dest.group;
      note(s, t.name + " → " + u.title);
      break;
    }
    case "agree":
      if (s.system.offers.includes(u.side)) return before;
      s.system.offers.push(u.side);
      if (s.system.offers.length === 2)
        s.system.result = "Прекращено по соглашению";
      note(s, "Предложение мира · " + (u.side === "red" ? "красные" : "синие"));
      break;
    case "retreat":
    case "surrender":
      s.system.result =
        (a.type === "retreat" ? "Отступление" : "Капитуляция") +
        (u.side === "red" ? " красных" : " синих");
      break;
    case "move": {
      const step = moves(s, u.id).find((x) => x.key === a.key);
      if (!step) return before;
      if (step.cost > ticks(u.left)) {
        k.progress = (k.toward === a.key ? k.progress : 0) + ticks(u.left);
        k.toward = a.key;
        u.left = 0;
        note(s, "Накоплено " + k.progress / 1e6 + " ОД → " + a.key);
        break;
      }
      s.heldMove = a.key;
      if (!reactions(s, u)) resume(s, u);
      break;
    }
    case "rotate":
      if (
        ![0, 60, 120, 180, 240, 300].includes(a.facing) ||
        a.facing === u.facing ||
        u.left < rotationCost(s, u) ||
        (k.reacted && k.turns > 0)
      )
        return before;
      s.system.rotation = a.facing;
      if (!reactions(s, u)) resume(s, u);
      break;
    case "accelerate":
      if (!canBoost(s, u)) return before;
      k.boost = true;
      u.stats.morale = amount(u.stats.morale - p.boost);
      u.total = amount(u.total + u.left * (p.factor - 1));
      u.left = amount(u.left * p.factor);
      morale(s);
      break;
    case "endTurn":
      finish(s);
      break;
    case "pass":
    case "opportunity":
    case "attack": {
      const id =
        a.type === "attack" ? a.targetId : s.opportunities[0]?.victimId;
      const target = targets(s, u.id).find((x) => x.unitId === id);
      if (!target) return before;
      if (a.type !== "pass") {
        const v = at(s, id),
          hit = impact(s, u, v, target.mode);
        if (hit.morale === null) return before;
        delete s.system.horses[v.cell];
        delete s.system.horses[u.cell];
        k.attacks++;
        if (target.mode !== "melee") k.arrows--;
        if ((s.system.combat ? (troop(s, u).base || troop(s, u).id) : troop(s, u).id) === "Арб")
          k.cooldown = s.round + 2;
        if (a.type === "opportunity") {
          k.reacted = true;
          s.spent.push(u.id);
        }
        v.stats.morale = Math.max(0, amount(v.stats.morale - hit.morale));
        v.stats.health = Math.max(0, amount(v.stats.health - hit.health));
        if (hit.reflected)
          u.stats.health = Math.max(0, amount(u.stats.health - hit.reflected));
        note(
          s,
          u.title +
            " → " +
            v.title +
            " · " +
            hit.trace.join(" · ") +
            (hit.reflected ? " · отражено " + hit.reflected : ""),
        );
        morale(s);
      }
      if (a.type !== "attack") {
        s.opportunities.shift();
        s.opportunities = s.opportunities.filter((o) =>
          targets(s, o.attackerId).some((t) => t.unitId === active.id),
        );
        if (!s.opportunities.length && !s.system.result) resume(s, active);
      }
      break;
    }
    default:
      return before;
  }
  if (!s.system.result && !alive(s, active)) finish(s);
  s.revision++;
  return s;
}
