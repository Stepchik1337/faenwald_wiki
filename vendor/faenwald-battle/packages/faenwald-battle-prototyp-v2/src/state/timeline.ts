import { applyCommand, type BattleState, type Action } from "./battle-engine";
import { decodeBattle } from "./battle-save";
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
export function timeline(json: string, fallback?: Field) {
  const frames = new Map<number, BattleState>(),
    rounds = new Map<number, number>();
  const log: string[] = [];
  let last: BattleState | undefined;
  const save = decodeBattle(json, (s, i, length, cmd) => {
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
    const byId = new Map(prev.units.map((u) => [u.id, u]));
    const title = (id: string) => byId.get(id)?.title ?? id;
    const details = [title(cmd.actorId), labels[action.type]];
    if ("key" in action) details.push(action.key);
    if ("facing" in action) details.push(action.facing + "°");
    if ("targetId" in action) details.push(title(action.targetId));
    for (const u of s.units) {
      const old = byId.get(u.id);
      if (!old) continue;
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
  });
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
    ...outcome(final, false),
    field: field.name,
    origin: final.origin,
    initial: first.units,
    formations: first.units.map((u) => {
      const end = final.units.find((e) => e.id === u.id);
      return {
        id: u.id,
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
  return { frame, field, log, rounds, report };
}
