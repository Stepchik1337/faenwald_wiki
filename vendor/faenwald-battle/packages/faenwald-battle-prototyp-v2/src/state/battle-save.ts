import { localArmy } from "./ai-muster";
import type { Computer } from "./ai";
import { fromCatalog } from "./muster";
import { configure } from "./campaign";
import { validField, standardBoard, type Field } from "./grid-state";
import {
  applyCommand,
  initialBattle,
  type BattleState,
  type BattleCommand,
} from "./battle-engine";
export const MAX_BYTES = 2 * 1024 * 1024;
const MAX_COMMANDS = 10000;
export type BattleSave = {
  version: 1 | 2 | 3 | 4;
  computer?: Computer;
  field?: Field;
  state: BattleState;
  commands: BattleCommand[];
};
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Некорректное сохранение или несовместимая версия");
}
export function encodeBattle(
  state: BattleState,
  commands: BattleCommand[],
  field?: Field,
  computer?: Computer,
) {
  const save: BattleSave = state.system
    ? { version: 3, state, commands }
    : field
      ? { version: 2, state, commands, field }
      : { version: 1, state, commands };
  if (computer) {
    save.version = 4;
    save.computer = computer;
  }
  const json = JSON.stringify(save);
  if (
    commands.length > MAX_COMMANDS ||
    new TextEncoder().encode(json).length > MAX_BYTES
  )
    throw Error("Сохранение превышает лимит в 10 000 команд или 2 МиБ");
  return json;
}
// Recurse only into known fields of the trusted reconstruction.
export function matches(expected: unknown, input: unknown): boolean {
  if (expected === null || typeof expected !== "object")
    return expected === input;
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(expected) !== Array.isArray(input)
  )
    return false;
  return (
    Object.keys(expected).length === Object.keys(input).length &&
    Object.entries(expected).every(
      ([k, v]) =>
        Object.hasOwn(input, k) &&
        matches(v, (input as Record<string, unknown>)[k]),
    )
  );
}
export function decodeBattle(
  json: string,
  visit?: (
    s: BattleState,
    i: number,
    length: number,
    c?: BattleCommand,
  ) => void,
  impact?: import("./battle-engine").Impact,
): BattleSave {
  if (
    json.length > MAX_BYTES ||
    new TextEncoder().encode(json).length > MAX_BYTES
  )
    throw Error("Файл больше 2 МиБ");
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw Error("Не удалось прочитать JSON");
  }
  const ai = data?.version === 4;
  const computer: Computer | undefined = ai ? data.computer : undefined;
  if (ai) {
    check(
      (computer?.version === 1 || computer?.version === 2) &&
        ["blue", "red"].includes(computer.side) &&
        [0, 1, 2].includes(computer.level) &&
        [0, 1, 2, 3, 4].includes(computer.style) &&
        Number.isSafeInteger(computer.seed),
    );
    check(
      computer.mode === "muster"
        ? data.state?.scenarioId === "muster" && computer.roster
        : computer.mode === "training" && !computer.roster,
    );
    delete data.computer;
    data.version = data.state?.system ? 3 : 2;
  }
  check(
    (data?.version === 1 || data?.version === 2 || data?.version === 3) &&
      Array.isArray(data.commands) &&
      data.commands.length <= MAX_COMMANDS,
  );
  check(
    typeof data.state?.scenarioId === "string" &&
      typeof data.state.battleId === "string",
  );
  const expanded = data.version === 2;
  if (expanded) check(validField(data.field));
  const cells = expanded
    ? new Set<string>([...standardBoard, ...(data.field.extra ?? [])])
    : standardBoard;
  const custom = data.state.scenarioId === "catalog";
  if (custom) check(expanded || data.version === 3);
  let state = computer?.roster
    ? localArmy(
        computer.roster,
        expanded ? data.field : data.state.system.field,
        expanded ? null : data.state.system.edition,
        data.state.battleId,
      )
    : custom
      ? fromCatalog(
          data.state.origin,
          expanded ? data.field : data.state.system?.field,
          expanded ? null : data.state.system?.edition,
          data.state.battleId,
        )
      : initialBattle(data.state.scenarioId, data.state.battleId);
  if (data.version === 3) {
    const sys = data.state.system;
    check(
      sys?.mapVersion === 1 &&
        sys.edition &&
        Object.keys(sys.edition).length === 3 &&
        typeof sys.edition.hash === "string" &&
        Number.isSafeInteger(sys.edition.id) &&
        Array.isArray(sys.leaders) &&
        validField(sys.field),
    );
    if (!custom && !computer?.roster)
      configure(state, sys.edition, sys.field, sys.leaders);
  }
  let index = 0;
  visit?.(state, 0, data.commands.length);
  for (const cmd of data.commands) {
    const a = cmd?.action;
    check(a && typeof a.type === "string" && Object.hasOwn(a, "type"));
    const extra =
      a.type === "move" || a.type === "breakthrough"
        ? "key"
        : a.type === "rotate"
          ? "facing"
          : a.type === "attack" || a.type === "volley"
            ? "targetId"
            : null;
    check(
      Object.keys(cmd).length === 4 &&
        Object.keys(a).length === (extra ? 2 : 1) &&
        (!extra || Object.hasOwn(a, extra)),
    );
    const next = applyCommand(state, cmd, cells, impact);
    check(next !== state);
    state = next;
    visit?.(state, ++index, data.commands.length, cmd);
  }
  check(
    Object.keys(data).length === (expanded ? 4 : 3) &&
      matches(state, data.state),
  );
  return {
    version: ai ? 4 : data.version,
    computer,
    state,
    commands: data.commands,
    field: state.system?.field ?? (expanded ? data.field : undefined),
  };
}
