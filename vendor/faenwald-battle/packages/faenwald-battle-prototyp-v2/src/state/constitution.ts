export const groups = {
  spear: "Копейщики",
  sword: "Ударная пехота",
  horse: "Кавалерия",
  bow: "Дальнобойные",
};
export type Group = keyof typeof groups;
export const abilities = {
  wall: "Сомкнутый строй",
  breakthrough: "Прорыв",
  charge: "Таран",
  mobile: "Маневренность",
  mount: "Спешивание",
  arc: "Навес",
  direct: "Прямая наводка",
};
export type Ability = keyof typeof abilities;
export const land = {
  plain: "Равнина",
  path: "Дорога",
  arcane: "Поселение",
  hills: "Предхолмье",
  crag: "Холм",
  mud: "Грязь",
  bush: "Заросли",
  forest: "Лес",
  mountain: "Гора",
  water: "Вода",
  bog: "Топь",
};
export type Land = keyof typeof land;
export type Troop = {
  id: string;
  name: string;
  group: Group;
  armor: "light" | "medium" | "heavy" | "none";
  health: number;
  attack: number;
  morale: number;
  speed: number;
  cost: number | null;
  abilities: Ability[];
  requirement: string;
  base: string;
  state: string;
  reform: string;
};
const troops: Troop[] = [];
function add(
  id: string,
  name: string,
  group: Group,
  armor: Troop["armor"],
  health: number,
  attack: number,
  morale: number,
  speed: number,
  cost: number | null,
  skills: Ability[],
  requirement = "",
) {
  troops.push({
    id,
    name,
    group,
    armor,
    health,
    attack,
    morale,
    speed,
    cost,
    abilities: skills,
    requirement,
    base: "",
    state: "",
    reform: "",
  });
}
add(
  "ЛКо",
  "Лёгкий копейщик",
  "spear",
  "light",
  80,
  12,
  70,
  3,
  30000,
  ["wall"],
  "",
);
add(
  "СКо",
  "Средний копейщик",
  "spear",
  "medium",
  120,
  15,
  85,
  2,
  50000,
  ["wall"],
  "",
);
add(
  "ТКо",
  "Тяжёлый копейщик",
  "spear",
  "heavy",
  160,
  18,
  110,
  1,
  70000,
  ["wall"],
  "",
);
add(
  "ЛПо",
  "Лёгкий пехотинец",
  "sword",
  "light",
  60,
  20,
  70,
  3,
  30000,
  ["breakthrough"],
  "",
);
add(
  "СПо",
  "Средний пехотинец",
  "sword",
  "medium",
  90,
  25,
  85,
  2,
  50000,
  ["breakthrough"],
  "",
);
add(
  "ТПо",
  "Тяжёлый пехотинец",
  "sword",
  "heavy",
  120,
  30,
  100,
  1,
  70000,
  ["breakthrough"],
  "",
);
add(
  "ЛКа",
  "Лёгкая кавалерия",
  "horse",
  "light",
  70,
  10,
  80,
  5,
  40000,
  ["charge", "mobile", "mount"],
  "",
);
add(
  "СКа",
  "Средняя кавалерия",
  "horse",
  "medium",
  95,
  15,
  90,
  4,
  90000,
  ["charge", "mobile", "mount"],
  "",
);
add(
  "ТКа",
  "Тяжёлая кавалерия",
  "horse",
  "heavy",
  120,
  25,
  100,
  3,
  160000,
  ["charge", "mobile", "mount"],
  "",
);
add("Луч", "Лучник", "bow", "none", 50, 6, 70, 3, 25000, ["arc", "direct"], "");
add(
  "КЛуч",
  "Конный лучник",
  "bow",
  "none",
  80,
  6,
  80,
  5,
  60000,
  ["arc", "direct", "mobile", "mount"],
  "",
);
add(
  "Лонг",
  "Лонгбоумен",
  "bow",
  "none",
  60,
  10,
  80,
  3,
  null,
  ["arc", "direct"],
  "Из лучников III ранга • Длинные луки • 5 лет • −1 ранг",
);
add(
  "Арб",
  "Арбалетчик",
  "bow",
  "none",
  60,
  40,
  80,
  3,
  75000,
  ["direct"],
  "Арбалетные механизмы",
);
export const labels = {
  dismount: "Спешивание · ОД",
  crossMelee: "Арбалетчик вблизи · ×",
  turn: "Поворот · ОД",
  boost: "Ускорение · мораль",
  factor: "Ускорение · ×",
  attacks: "Атак за раунд",
  free: "Бесплатных поворотов тяжёлых",
  sideStep: "Шаг копейщика вбок или назад · ×",
  ratio: "База морали от атаки · % (нужно решение)",
  front: "Фронт · мораль ×",
  flank: "Фланг · мораль ×",
  rear: "Тыл · мораль ×",
  cap: "Предел урона · ×",
  threshold: "Ослабление при здоровье · %",
  weak: "Ослабленная атака · ×",
  one: "Один прикрытый фланг · ×",
  two: "Два прикрытых фланга · ×",
  reflection: "Доля отражения прибавки разбега · % (не решено)",
  light: "Лёгкая кавалерия · % за гекс",
  medium: "Средняя кавалерия · % за гекс",
  heavy: "Тяжёлая кавалерия · % за гекс",
  run: "Мораль тарана · от гексов",
  shock: "Мораль тарана · ×",
  range: "Навес · гексы",
  mounted: "Конный навес · гексы",
  arrows: "Боезапас · выстрелы",
  supply: "Снабжение · отрядов",
  melee: "Стрелки вблизи · ×",
  direct: "Прямая наводка · ×",
  hill: "Перепад 1 · бонус ×",
  valley: "Перепад 1 · штраф ×",
  high: "Перепад 2 · бонус ×",
  low: "Перепад 2 · штраф ×",
  climb: "Подъём · ×",
  brush: "Конница в зарослях · ОД",
  ice: "Лёд · %",
  iceHeavy: "Лёд, тяжёлые · %",
  iceHorse: "Лёд, конные · %",
  iceKnight: "Лёд, тяжёлая конница · %",
  iceLoss: "Пролом · % здоровья",
  near: "Паника в 1 гексе · мораль",
  far: "Паника в 2 гексах · мораль",
  leader: "Правитель · мораль",
  panic: "Потеря правителя · ×",
  loss: "Потери от урона · %",
  capture: "Пленные · %",
  medic: "Медики · % за ранг со II",
  maxMedic: "Предел лечения · %",
  medicCost: "Медики · золото",
  engineerCost: "Инженеры · золото",
  build: "Строительство · база",
  buildRank: "Строительство · за ранг",
  siege: "Осадные · % за ранг с III",
};
export type Param = keyof typeof labels;
export const faces = { front: "Фронт", flank: "Фланг", rear: "Тыл" };
export const modes = {
  melee: "Ближний бой",
  arc: "Навес",
  direct: "Прямая наводка",
};
export const ops = {
  multiply: "Умножить",
  add: "Прибавить",
  coefficient: "Добавить к коэффициенту",
  limit: "Ограничить сверху",
  override: "Заменить",
};
export type Mod = {
  name: string;
  source: string;
  enabled: boolean;
  priority: number;
  from: Group | "";
  to: Group | "";
  unit: string;
  target: string;
  ability: Ability | "";
  mode: keyof typeof modes | "";
  face: keyof typeof faces | "";
  terrain: Land | "";
  stat: "health" | "morale" | "both";
  op: keyof typeof ops;
  value: number;
  condition: "always" | "charge" | "shot";
};
export function modifier(
  name: string,
  value: number,
  other: Partial<Mod> = {},
): Mod {
  return {
    name,
    value,
    source: "Ординарий",
    enabled: true,
    priority: 0,
    from: "",
    to: "",
    unit: "",
    target: "",
    ability: "",
    mode: "",
    face: "",
    terrain: "",
    stat: "both",
    op: "multiply",
    condition: "always",
    ...other,
  };
}
export type BattleRuleset = {
  lineup: Record<string, string>;
  algorithm: 2 | 3;
  version: 1;
  params: Record<Param, number>;
  inclusive: boolean | null;
  priority: Group[];
  blueFirst: boolean;
  winter: boolean;
  troops: Troop[];
  mods: Mod[];
  terrain: Record<
    Land,
    {
      cost: number;
      height: number;
      pass: boolean;
      arc: boolean;
      direct: boolean;
      ranged: number;
    }
  >;
};
export const defaults: BattleRuleset = {
  lineup: Object.fromEntries(
    troops.filter((t) => t.group !== "horse").map((t) => [t.id, t.id]),
  ),
  algorithm: 3,
  version: 1,
  params: {
    dismount: 1,
    crossMelee: 0.75,
    turn: 1,
    boost: 10,
    factor: 2,
    attacks: 1,
    free: 1,
    sideStep: 2,
    ratio: -1,
    front: 1,
    flank: 1.25,
    rear: 1.5,
    cap: 3,
    threshold: 50,
    weak: 0.5,
    one: 0.8,
    two: 0.6,
    reflection: -1,
    light: 8,
    medium: 16,
    heavy: 24,
    run: 3,
    shock: 1.25,
    range: 4,
    mounted: 2,
    arrows: 8,
    supply: 3,
    melee: 0.5,
    direct: 2,
    hill: 1.25,
    valley: 0.75,
    high: 1.5,
    low: 0.5,
    climb: 2,
    brush: 2,
    ice: 5,
    iceHeavy: 10,
    iceHorse: 15,
    iceKnight: 25,
    iceLoss: 50,
    near: 10,
    far: 5,
    leader: 10,
    panic: 2,
    loss: 50,
    capture: 50,
    medic: 10,
    maxMedic: 70,
    medicCost: 30000,
    engineerCost: 40000,
    build: 0.5,
    buildRank: 0.25,
    siege: 10,
  },
  inclusive: true,
  priority: ["horse", "bow", "sword", "spear"],
  blueFirst: true,
  winter: false,
  troops,
  terrain: Object.fromEntries(
    Object.keys(land).map((k) => [
      k,
      {
        cost: k === "path" ? 0.5 : k === "mud" ? 2 : k === "bog" ? 3 : 1,
        height: k === "hills" ? 1 : k === "crag" ? 2 : 0,
        pass: !["mountain", "water"].includes(k),
        arc: !["mountain", "arcane"].includes(k),
        direct: k !== "mountain",
        ranged: k === "forest" ? 0.5 : k === "bush" ? 0.75 : 1,
      },
    ]),
  ) as BattleRuleset["terrain"],
  mods: [
    modifier("Копейщики · входящий удар в тыл", 1.5, {
      to: "spear",
      face: "rear",
      stat: "health",
      source: "§11",
    }),
    ...["ЛКо", "ЛПо", "ЛКа", "ТКо", "ТПо", "ТКа"].map((target, i) =>
      modifier("Дальний урон · " + target, i < 3 ? 1.5 : 0.5, {
        target,
        condition: "shot",
        source: "§11–13",
      }),
    ),
    ...["СКо", "ТКо", "ТПо"].map((target, i) =>
      modifier("Разбег · " + target, i === 1 ? 0.5 : 0.75, {
        target,
        condition: "charge",
        source: "§11–12",
      }),
    ),
    modifier("Лёгкая кавалерия против стрелков", 1.5, {
      unit: "ЛКа",
      to: "bow",
      source: "§13",
    }),
    modifier("Мораль стрелков вблизи", 1.5, {
      to: "bow",
      stat: "morale",
      mode: "melee",
      source: "§14",
    }),
  ],
};
export type Edition = { id: number; hash: string; rules: BattleRuleset };
const inSet = (o: object, v: unknown) =>
  typeof v === "string" && Object.hasOwn(o, v);
const num = (n: number, min = 0, max = 100000000) =>
  Number.isFinite(n) &&
  n >= min &&
  n <= max &&
  Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
const shape = (a: object, b: object) =>
  !!a &&
  typeof a === "object" &&
  !Array.isArray(a) &&
  Object.keys(a).length === Object.keys(b).length &&
  Object.keys(b).every((k) => Object.hasOwn(a, k));
const str = (v: string) => typeof v === "string" && v.length <= 120;
export function validRules(r: BattleRuleset): boolean {
  if (
    !shape(r, defaults) ||
    (r.algorithm !== 2 && r.algorithm !== 3) ||
    r.version !== 1 ||
    typeof r.blueFirst !== "boolean" ||
    typeof r.winter !== "boolean" ||
    !(r.inclusive === null || typeof r.inclusive === "boolean") ||
    !Array.isArray(r.priority) ||
    r.priority.length !== 4 ||
    new Set(r.priority).size !== 4 ||
    !r.priority.every((k) => inSet(groups, k)) ||
    !shape(r.params, labels) ||
    !shape(r.terrain, land)
  )
    return false;
  for (const k of Object.keys(labels) as Param[]) {
    const n = r.params[k];
    if ((k === "ratio" || k === "reflection") && n === -1) continue;
    if (
      !num(
        n,
        ["factor", "turn", "sideStep", "brush", "climb", "attacks"].includes(k)
          ? 0.01
          : 0,
        k.endsWith("Cost") ? 1e8 : 1000,
      ) ||
      ([
        "range",
        "mounted",
        "attacks",
        "arrows",
        "free",
        "run",
        "supply",
      ].includes(k) &&
        !Number.isInteger(n)) ||
      (["range", "mounted"].includes(k) && n > 32) ||
      ((k.startsWith("ice") ||
        ["threshold", "loss", "capture", "maxMedic"].includes(k)) &&
        n > 100)
    )
      return false;
  }
  if (
    !Object.values(r.terrain).every(
      (t) =>
        shape(t, defaults.terrain.plain) &&
        num(t.cost, 0.01, 100) &&
        Number.isInteger(t.height) &&
        num(t.height, 0, 2) &&
        num(t.ranged, 0, 100) &&
        [t.pass, t.arc, t.direct].every((x) => typeof x === "boolean"),
    )
  )
    return false;
  if (
    !Array.isArray(r.troops) ||
    r.troops.length < troops.length ||
    r.troops.length > 64 ||
    !r.troops.every(
      (u, i) =>
        shape(u, troops[0]) &&
        [u.name, u.id, u.base, u.state, u.reform, u.requirement].every(str) &&
        u.name.trim() &&
        /^[а-яёa-z0-9_-]{1,48}$/i.test(u.id) &&
        (!troops[i]
          ? troops.some((t) => t.id === u.base)
          : troops[i].id === u.id && !u.base) &&
        inSet(groups, u.group) &&
        ["light", "medium", "heavy", "none"].includes(u.armor) &&
        num(u.health, 1, 1e5) &&
        num(u.attack, 0, 1e5) &&
        num(u.morale, 1, 1e5) &&
        num(u.speed, 0.01, 100) &&
        (u.cost === null || num(u.cost)) &&
        Array.isArray(u.abilities) &&
        u.abilities.length <= 7 &&
        u.abilities.every((x) => inSet(abilities, x)),
    )
  )
    return false;
  const ids = new Set(r.troops.map((u) => u.id));
  return (
    shape(r.lineup, defaults.lineup) &&
    Object.values(r.lineup).every((id) => ids.has(id)) &&
    ids.size === r.troops.length &&
    Array.isArray(r.mods) &&
    r.mods.length <= 96 &&
    r.mods.every(
      (m) =>
        shape(m, defaults.mods[0]) &&
        str(m.source) &&
        str(m.name) &&
        typeof m.enabled === "boolean" &&
        num(m.priority) &&
        num(
          m.value,
          m.op === "add" || m.op === "coefficient" ? -100 : 0,
          100,
        ) &&
        inSet(ops, m.op) &&
        ((!m.from && m.from === "") || inSet(groups, m.from)) &&
        (m.to === "" || inSet(groups, m.to)) &&
        (m.ability === "" || inSet(abilities, m.ability)) &&
        (m.mode === "" || inSet(modes, m.mode)) &&
        (m.face === "" || inSet(faces, m.face)) &&
        (m.terrain === "" || inSet(land, m.terrain)) &&
        [m.unit, m.target].every((k) => k === "" || ids.has(k)) &&
        ["both", "health", "morale"].includes(m.stat) &&
        ["always", "charge", "shot"].includes(m.condition),
    )
  );
}
