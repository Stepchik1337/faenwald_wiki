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
import { resolve, mounted, type Contact } from "./resolution";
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
export type System = {
  edition: Edition;
  mapVersion: 1;
  field: Field;
  tiles: Record<string, Land>;
  flags: Record<string, ReturnType<typeof flags>>;
  rotation: number | null;
  log: string[];
  seed: number;
  horses: Record<string, string>;
  mountedTemplates?: Record<string, string>;
  owners?: Record<string, string>;
  ranks?: Record<string, number>;
  push?: string;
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
const modern = (s: State) => rules(s).algorithm === 3;
function baseType(s: State, u: Unit) {
  const t = troop(s, u);
  return modern(s) ? t.base || t.id : t.id;
}
// Only the two unambiguous axial rays. The shared centre hex needs a ruling.
function directRay(s: State, u: Unit, target: string, distance: number) {
  const t = troop(s, u),
    code = baseType(s, u);
  if (
    !t.abilities.includes("direct") ||
    !f(s, u).arrows ||
    !landAt(s, target)?.direct
  )
    return;
  const forest = tile(s, u.cell) === "forest";
  if (code === "КЛуч")
    return distance === 1 && f(s, u).steps > 0 ? [] : undefined;
  if (distance === 1)
    return forest && tile(s, target) === "forest" ? [] : undefined;
  const height = landAt(s, u.cell).height;
  if (
    distance > 2 + height + Number(code === "Арб") ||
    (forest && tile(s, target) === "forest")
  )
    return;
  for (const d of frontDirections(u.facing)) {
    let key = u.cell;
    const path: string[] = [];
    for (let i = 1; i <= distance; i++) {
      key = nextTo(key, d);
      if (i === distance && key === target) return path;
      if (
        !landAt(s, key)?.direct ||
        tile(s, key) === "forest" ||
        tile(s, key) === "mountain" ||
        (occupied(s, key) && landAt(s, key).height >= height)
      )
        break;
      path.push(key);
    }
  }
}
type Shift = { id: string; key: string };
function shiftOptions(s: State, v: Unit, blocked: Set<string>): Shift[][] {
  const next = new Set(blocked).add(v.cell);
  for (const dirs of [
    frontDirections(v.facing + 180),
    flankDirections(v.facing),
    frontDirections(v.facing),
  ]) {
    const options: Shift[][] = [];
    for (const d of dirs) {
      const key = nextTo(v.cell, d);
      if (next.has(key) || !landAt(s, key)?.pass) continue;
      const other = occupied(s, key);
      const tail = other ? shiftOptions(s, other, next)[0] : [];
      if (tail) options.push([...tail, { id: v.id, key }]);
    }
    if (options.length) return options;
  }
  return [];
}
export function breakthroughs(state: BattleState) {
  const sys = state.system;
  if (
    !sys?.push ||
    sys.result ||
    state.opportunities.length ||
    sys.edition.rules.algorithm !== 3
  )
    return [];
  const s = { ...state, system: sys };
  const u = at(s, state.order[state.turnIndex]),
    v = at(s, sys.push);
  if (
    !v ||
    !alive(s, u) ||
    !alive(s, v) ||
    !around(v.cell).includes(u.cell) ||
    !troop(s, u).abilities.includes("breakthrough")
  )
    return [];
  return shiftOptions(s, v, new Set([u.cell])).map((path) => [
    ...path,
    { id: u.id, key: v.cell },
  ]);
}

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
  const keys = [...standardBoard, ...(field.extra ?? [])];
  const sys: System = {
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
    if (!t || !landAt(st, u.cell)?.pass)
      throw Error("Недоступная стартовая позиция " + u.cell);
    u.stats = {
      health: t.health,
      attack: t.attack,
      morale:
        t.morale +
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
  return s;
}
function roll(s: State, n: number) {
  s.system.seed = (Math.imul(1664525, s.system.seed) + 1013904223) >>> 0;
  return Math.floor((s.system.seed * n) / 4294967296) + 1;
}
function removeHorse(s: State, key: string) {
  delete s.system.horses[key];
  if (s.system.owners) delete s.system.owners[key];
  if (s.system.mountedTemplates) delete s.system.mountedTemplates[key];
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
    if (leader && !dead && modern(s)) note(s, "Правитель спасся при бегстве");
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
    baseType(s, u) === "ЛКа" &&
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
export function targets(s: State, id: string, arcOnly = false) {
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
    baseType(s, u) === "КЛуч" ? p.mounted : p.range + landAt(s, u.cell).height;
  const area = forwardCone(
    col,
    row,
    u.facing,
    Math.max(
      a.abilities.includes("arc") && k.arrows ? Math.max(1, range) : 1,
      modern(s) &&
        a.abilities.includes("direct") &&
        k.arrows &&
        baseType(s, u) !== "КЛуч"
        ? 2 + landAt(s, u.cell).height + Number(baseType(s, u) === "Арб")
        : 1,
    ),
  );
  if (baseType(s, u) === "КЛуч")
    for (const key of around(u.cell).filter(
      (k) => !area.some((c) => c.col + "," + c.row === k),
    ))
      area.push({ ...geometry(key), distance: 1 });
  return area.flatMap(({ col: x, row: y, distance }) => {
    const key = x + "," + y,
      b = occupied(s, key);
    if (!b || u.side === b.side) return [];
    if (arcOnly && (distance <= 1 || !modern(s))) return [];
    const ray =
      modern(s) && !arcOnly ? directRay(s, u, key, distance) : undefined;
    const mode: Contact["mode"] = ray
      ? "direct"
      : distance > 1
        ? "arc"
        : !modern(s) &&
            baseType(s, u) === "КЛуч" &&
            k.arrows &&
            landAt(s, key).direct
          ? "direct"
          : "melee";
    if (
      mode === "arc" &&
      ((modern(s) &&
        (!a.abilities.includes("arc") || distance > range || !k.arrows)) ||
        !landAt(s, key).arc ||
        !shotPath(s, u, key, distance))
    )
      return [];
    if (
      mode === "melee" &&
      baseType(s, b) === "КЛуч" &&
      b.cell !== f(s, b).start
    )
      return [];
    return [
      {
        unitId: b.id,
        key,
        direction: bearingBetween(col, row, x, y),
        mode,
        ray,
      },
    ];
  });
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
    count: 100,
    health: u.stats.health,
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
        !(t.mode !== "melee" && baseType(s, u) === "ЛКа")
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
  if (modern(s)) delete s.system.push;
  f(s, at(s, s.order[s.turnIndex])).done = true;
  do {
    if (++s.turnIndex === s.order.length) {
      s.turnIndex = 0;
      s.round++;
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
  } while (
    !alive(s, at(s, s.order[s.turnIndex])) ||
    (modern(s) &&
      s.system.flags[s.order[s.turnIndex]].reacted &&
      (s.system.flags[s.order[s.turnIndex]].turns > 0 ||
        at(s, s.order[s.turnIndex]).left <
          rotationCost(s, at(s, s.order[s.turnIndex]))))
  );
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
        amount(u.stats.health - (t.health * p.iceLoss) / 100),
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
export function perform(
  before: State,
  c: BattleCommand,
  record?: import("./battle-engine").Impact,
): BattleState {
  if (
    before.system.result ||
    ![2, 3].includes(before.system.edition.rules.algorithm)
  )
    return before;
  const s = structuredClone(before),
    u = at(s, c.actorId),
    k = f(s, u),
    p = rules(s).params,
    a: Action = c.action;
  const active = at(s, s.order[s.turnIndex]);
  if (modern(s) && a.type !== "breakthrough" && !s.opportunities.length)
    delete s.system.push;
  switch (a.type) {
    case "breakthrough": {
      const path = breakthroughs(s).find(
        (path) => path[path.length - 2].key === a.key,
      );
      if (!path) return before;
      for (const shift of path) {
        const unit = at(s, shift.id);
        unit.cell = shift.key;
        Object.assign(f(s, unit), { run: 0, progress: 0, toward: "" });
      }
      delete s.system.push;
      note(
        s,
        "Прорыв · " +
          path.map((x) => at(s, x.id).title + " → " + x.key).join(" · "),
      );
      break;
    }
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
      const ownTemplate =
        modern(s) && s.system.owners?.[u.cell] === u.id
          ? s.system.mountedTemplates?.[u.cell]
          : undefined;
      const dest = rules(s).troops.find(
        (v) => v.id === (off ? foot(code) : (ownTemplate ?? horse)),
      );
      if (!dest) return before;
      if (off) {
        s.system.horses[u.cell] = code;
        if (modern(s) && t.base)
          (s.system.mountedTemplates ??= {})[u.cell] = t.id;
        if (modern(s)) (s.system.owners ??= {})[u.cell] = u.id;
        u.left = amount(u.left - p.dismount);
      } else {
        if (modern(s) && s.system.owners?.[u.cell] !== u.id) {
          (s.system.ranks ??= {})[u.id] = 1;
          note(s, "Чужие кони · ранг I");
        }
        removeHorse(s, u.cell);
      }
      k.type = dest.id;
      k.run = 0;
      k.progress = 0;
      u.stats.health = amount((dest.health * u.stats.health) / t.health);
      u.stats.attack = dest.attack;
      u.title = (s.system.leaders.includes(u.id) ? "♛ " : "") + dest.name;
      u.code = (dest.base || dest.id) as Unit["code"];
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
    case "volley":
    case "attack": {
      const normal = a.type === "attack" || a.type === "volley";
      const id = normal ? a.targetId : s.opportunities[0]?.victimId;
      const target = targets(s, u.id, a.type === "volley").find(
        (x) => x.unitId === id,
      );
      if (!target) return before;
      if (a.type !== "pass") {
        const v = at(s, id),
          hit = impact(s, u, v, target.mode);
        if (hit.morale === null) return before;
        removeHorse(s, v.cell);
        removeHorse(s, u.cell);
        for (const key of target.ray ?? []) removeHorse(s, key);
        k.attacks++;
        if (target.mode !== "melee") k.arrows--;
        if (baseType(s, u) === "Арб") k.cooldown = s.round + 2;
        if (a.type === "opportunity") {
          k.reacted = true;
          if (modern(s)) k.done = true;
          s.spent.push(u.id);
        }
        v.stats.morale = Math.max(0, amount(v.stats.morale - hit.morale));
        const hp = v.stats.health,
          hpSource = u.stats.health;
        v.stats.health = Math.max(0, amount(v.stats.health - hit.health));
        record?.(u.id, v.id, amount(hp - v.stats.health));
        if (hit.reflected)
          u.stats.health = Math.max(0, amount(u.stats.health - hit.reflected));
        if (hit.reflected)
          record?.(v.id, u.id, amount(hpSource - u.stats.health));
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
        if (
          modern(s) &&
          normal &&
          !s.system.result &&
          alive(s, v) &&
          alive(s, u)
        ) {
          if (
            target.mode === "melee" &&
            troop(s, u).abilities.includes("breakthrough") &&
            hit.health >= v.stats.attack
          ) {
            s.system.push = v.id;
            if (breakthroughs(s).length)
              note(
                s,
                "Доступен прорыв · откройте журнал до следующего приказа",
              );
            else delete s.system.push;
          }
          if (
            s.movedThisTurn &&
            !f(s, v).attacks &&
            targets(s, v.id).some(
              (t) =>
                t.unitId === u.id &&
                (t.mode === "melee" || baseType(s, u) !== "ЛКа"),
            )
          )
            s.opportunities = [
              { attackerId: v.id, victimId: u.id, trigger: "arrive" },
            ];
        }
      }
      if (!normal) {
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
  if (
    !s.system.result &&
    (!alive(s, active) ||
      (modern(s) &&
        a.type === "rotate" &&
        k.reacted &&
        !s.opportunities.length))
  )
    finish(s);
  s.revision++;
  return s;
}
