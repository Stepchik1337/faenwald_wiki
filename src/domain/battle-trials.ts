import {
  faces,
  modes,
  land,
  resolve,
  type Contact,
  type BattleRuleset,
} from "./battle-rules";
export type Trial = {
  a: string;
  b: string;
  c: Omit<Contact, "a" | "b">;
  rank: number;
  victim: { count: number; health: number; morale: number };
};
function number(n: number, max: number, min = 0) {
  return Number.isInteger(n) && n >= min && n <= max;
}
export function readTrials(raw: string): Trial[] {
  const data = JSON.parse(raw);
  if (
    data?.format !== "fw-lab-1" ||
    !Array.isArray(data.list) ||
    !data.list.length ||
    data.list.length > 24
  )
    throw Error("Нужен файл из 1–24 проб");
  return data.list.map(({ a, b, c, rank, victim }: Trial) => {
    if (
      ![a, b].every(
        (v) => typeof v === "string" && v.length > 0 && v.length <= 96,
      ) ||
      !number(rank, 100) ||
      rank === 1 ||
      !number(c.count, 100, 1) ||
      !number(c.health, 100000) ||
      !number(c.run, 100) ||
      !number(c.cover, 2) ||
      !number(victim.count, 100, 1) ||
      !number(victim.health, 100000) ||
      !number(victim.morale, 100000) ||
      ![c.mode, c.face, c.origin, c.target].every(
        (v, i) =>
          typeof v === "string" &&
          Object.hasOwn([modes, faces, land, land][i], v),
      )
    )
      throw Error("Проверьте параметры пробы");
    return {
      a,
      b,
      c: {
        count: c.count,
        health: c.health,
        mode: c.mode,
        face: c.face,
        origin: c.origin,
        target: c.target,
        run: c.run,
        cover: c.cover,
      },
      victim: {
        count: victim.count,
        health: victim.health,
        morale: victim.morale,
      },
      rank,
    };
  });
}
export function compareTrials(
  list: Trial[],
  draft: BattleRuleset,
  current?: BattleRuleset,
) {
  if (list.length > 24) throw Error("Не более 24 проб");
  return list.flatMap(({ a, b, c }, i) =>
    [draft, current].flatMap((rules, j) => {
      if (!rules) return [];
      const src = rules.troops.find((v) => v.id === a),
        dest = rules.troops.find((v) => v.id === b);
      const hit =
        src && dest ? resolve(rules, { ...c, a: src, b: dest }) : null;
      return [
        {
          проба: i + 1,
          редакция: j ? "Действующая" : "Черновик",
          алгоритм: rules.algorithm,
          атака: src?.name ?? a,
          цель: dest?.name ?? b,
          режим: modes[c.mode],
          направление: faces[c.face],
          позиция: land[c.origin],
          рельеф: land[c.target],
          разбег: c.run,
          прикрытие: c.cover,
          численность: c.count,
          здоровье: c.health,
          урон: hit?.health ?? "Нет шаблона",
          мораль: hit?.morale ?? "—",
          отражение: hit?.reflected ?? "—",
          за10000:
            src?.cost && hit
              ? +((hit.health * 10000) / src.cost).toFixed(3)
              : "—",
        },
      ];
    }),
  );
}
export function csv(rows: ReturnType<typeof compareTrials>) {
  const cell = (v: unknown) => {
    const s = String(v);
    return (
      '"' +
      (typeof v === "string" && /^\s*[=+@-]/.test(s) ? "'" : "") +
      s.replaceAll('"', '""') +
      '"'
    );
  };
  return (
    "\ufeff" +
    [Object.keys(rows[0] ?? {}), ...rows.map((r) => Object.values(r))]
      .map((row) => row.map(cell).join(";"))
      .join("\r\n")
  );
}
