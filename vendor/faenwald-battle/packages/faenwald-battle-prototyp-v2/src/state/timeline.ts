import { applyCommand, type BattleState, type Action } from "./battle-engine";
import { decodeBattle, matches } from "./battle-save";
import { standardBoard, standard, type Field } from "./grid-state";
import { outcome } from "./transfer";
const labels: Record<Action["type"], string> = {
  move: "Перемещение",
  rotate: "Поворот",
  attack: "Атака",
  volley: "Залп",
  opportunity: "Оппортун",
  pass: "Пропуск",
  accelerate: "Ускорение",
  endTurn: "Конец хода",
  dismount: "Спешивание",
  remount: "Седлание",
  surrender: "Сдача",
  retreat: "Отступление",
  agree: "Соглашение",
  breakthrough: "Прорыв",
};
function status(s: BattleState, id: string) {
  return s.system?.flags[id]?.status ?? "active";
}
import type { BattleCommand, Impact } from "./battle-engine";
export type Recording = {
  version: 1;
  start: BattleState;
  commands: BattleCommand[];
  state: BattleState;
  field?: Field;
  closed: boolean;
  players: Partial<Record<"blue" | "red", string>>;
  catalog?: { title: string; version: number };
};
function replay(
  r: Recording,
  visit: NonNullable<Parameters<typeof decodeBattle>[1]>,
  impact: Impact,
) {
  const board = new Set([...standardBoard, ...(r.field?.extra ?? [])]);
  let state = r.start;
  visit(state, 0, r.commands.length);
  for (const [i, c] of r.commands.entries()) {
    const next = applyCommand(state, c, board, impact);
    if (next === state) throw Error("Некорректная команда №" + (i + 1));
    state = next;
    visit(state, i + 1, r.commands.length, c);
  }
  if (!matches(state, r.state))
    throw Error("Итоги не совпадают с серверной записью");
  return r;
}
export function timeline(json: string | Recording, fallback?: Field) {
  const stats = new Map<
    string,
    {
      attacks: number;
      reactions: number;
      moves: number;
      dealt: number;
      received: number;
    }
  >();
  function stat(id: string) {
    if (!stats.has(id))
      stats.set(id, {
        attacks: 0,
        reactions: 0,
        moves: 0,
        dealt: 0,
        received: 0,
      });
    return stats.get(id)!;
  }
  const impact: Impact = (a, b, n) => {
    stat(a).dealt += n;
    stat(b).received += n;
  };
  const recording = typeof json === "string" ? undefined : json;

  const frames = new Map<number, BattleState>(),
    rounds = new Map<number, number>();
  const log: string[] = [];
  const paths = new Map<
    number,
    { from: string; to: string; attack: boolean }[]
  >();

  let last: BattleState | undefined;
  const visit: NonNullable<Parameters<typeof decodeBattle>[1]> = (
    s,
    i,
    length,
    cmd,
  ) => {
    if (i % Math.max(32, Math.ceil(length / 40)) === 0 || i === length)
      frames.set(i, s);
    if (!rounds.has(s.round)) rounds.set(s.round, i);
    const prev = last;
    last = s;
    if (!prev || !cmd) {
      log.push("Начальная позиция");
      return;
    }
    const action = cmd.action;
    if (["opportunity", "attack", "volley"].includes(action.type))
      stat(cmd.actorId).attacks++;
    if (action.type === "opportunity") stat(cmd.actorId).reactions++;

    const byId = new Map(prev.units.map((u) => [u.id, u]));
    const pathsHere: { from: string; to: string; attack: boolean }[] = [];
    paths.set(i, pathsHere);
    const target =
      "targetId" in action
        ? action.targetId
        : action.type === "opportunity"
          ? prev.opportunities[0]?.victimId
          : null;
    if (target && byId.has(target))
      pathsHere.push({
        from: byId.get(cmd.actorId)!.cell,
        to: byId.get(target)!.cell,
        attack: true,
      });
    const title = (id: string) => byId.get(id)?.title ?? id;
    const details = [title(cmd.actorId), labels[action.type]];
    if ("key" in action) details.push(action.key);
    if ("facing" in action) details.push(action.facing + "°");
    if ("targetId" in action) details.push(title(action.targetId));
    for (const u of s.units) {
      const old = byId.get(u.id);
      if (!old) continue;
      if (old.cell !== u.cell) {
        stat(u.id).moves++;
        pathsHere.push({ from: old.cell, to: u.cell, attack: false });
      }
      const hp = u.stats.health - old.stats.health,
        morale = u.stats.morale - old.stats.morale;
      if (hp || morale)
        details.push(
          u.title +
            " " +
            [hp ? "здоровье " + hp : "", morale ? "мораль " + morale : ""]
              .filter(Boolean)
              .join(", "),
        );
      if (status(s, u.id) !== status(prev, u.id))
        details.push(
          u.title +
            " " +
            (status(s, u.id) === "dead"
              ? "уничтожен"
              : status(s, u.id) === "flee"
                ? "бежит"
                : "в строю"),
        );
    }
    if (s.system?.result) details.push(s.system.result);
    log.push("Раунд " + prev.round + " · " + details.join(" · "));
  };
  const save =
    typeof json === "string"
      ? decodeBattle(json, visit, impact)
      : replay(json, visit, impact);
  const field = save.field ??
    fallback ?? { name: "Исходное поле", cells: standard };
  const board = new Set([...standardBoard, ...(field.extra ?? [])]);
  const step = Math.max(32, Math.ceil(save.commands.length / 40));
  function frame(i: number) {
    if (!Number.isInteger(i) || i < 0 || i >= log.length)
      throw Error("Нет такого шага");
    let n = frames.has(i) ? i : i - (i % step);
    let s = frames.get(n)!;
    for (; n < i; n++) s = applyCommand(s, save.commands[n], board);
    return s;
  }
  const first = frame(0),
    final = save.state;
  const report = {
    ...outcome(final, recording?.closed ?? false),
    players:
      recording?.players ??
      ("computer" in save && save.computer
        ? {
            blue: save.computer.side === "blue" ? "Компьютер" : "Игрок",
            red: save.computer.side === "red" ? "Компьютер" : "Игрок",
          }
        : undefined),
    catalog: recording?.catalog,
    armies: (["blue", "red"] as const).map((side) => {
      const army = first.units.filter((u) => u.side === side);
      const count = (key: string) =>
        army.filter((u) => status(final, u.id) === key).length;
      return {
        side,
        initial: army.length,
        dead: count("dead"),
        flee: count("flee"),
        remaining: count("active"),
      };
    }),
    field: field.name,
    origin: final.origin,
    initial: first.units,
    formations: first.units.map((u) => {
      const end = final.units.find((e) => e.id === u.id);
      return {
        id: u.id,
        ...stat(u.id),
        title: u.title,
        side: u.side,
        status: status(final, u.id),
        initial: u.stats,
        final: end?.stats ?? null,
      };
    }),
    log,
    events: final.system?.log ?? [],
  };
  return { paths, recording, frame, field, log, rounds, report };
}
