import type { Edition } from "./constitution";
import { configure, adoptEdition } from "./campaign";
import { validField, standardBoard, type Field } from "./grid-state";
import {
  applyCommand,
  initialBattle,
  type BattleState,
  type BattleCommand,
} from "./battle-engine";
export const MAX_BYTES = 2 * 1024 * 1024;
const MAX_COMMANDS = 10000;
export type Switch = { at: number; previous: Edition | null };
export type BattleSave = {
  switches?: Switch[];
  version: 1 | 2 | 3;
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
  switches: Switch[] = [],
) {
  const save: BattleSave = state.system
    ? { version: 3, state, commands }
    : field
      ? { version: 2, state, commands, field }
      : { version: 1, state, commands };
  if (switches.length) save.switches = switches;
  const json = JSON.stringify(save);
  if (
    commands.length > MAX_COMMANDS ||
    new TextEncoder().encode(json).length > MAX_BYTES
  )
    throw Error("Сохранение превышает лимит в 10 000 команд или 2 МиБ");
  return json;
}
// Recurse only into known fields of the trusted reconstruction.
function matches(expected: unknown, input: unknown): boolean {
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
export function decodeBattle(json: string): BattleSave {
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
  check(
    (data?.version === 1 || data?.version === 2 || data?.version === 3) &&
      Array.isArray(data.commands) &&
      data.commands.length <= MAX_COMMANDS,
  );
  check(
    typeof data.state?.scenarioId === "string" &&
      typeof data.state.battleId === "string",
  );
  const switches: Switch[] = data.switches ?? [];
  check(
    Array.isArray(switches) &&
      switches.length <= 256 &&
      switches.every(
        (v, i) =>
          data.version === 3 &&
          Number.isInteger(v?.at) &&
          v.at >= 0 &&
          v.at <= data.commands.length &&
          (!i || v.at >= switches[i - 1].at) &&
          (v.previous === null ? i === 0 : v.previous?.rules),
      ),
  );
  const expanded = data.version === 2;
  if (expanded) check(validField(data.field));
  const cells =
    expanded || data.version === 3
      ? new Set<string>([
          ...standardBoard,
          ...((expanded ? data.field : data.state.system.field).extra ?? []),
        ])
      : standardBoard;
  let state = initialBattle(data.state.scenarioId, data.state.battleId);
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
    const first = switches.length ? switches[0].previous : sys.edition;
    if (first) configure(state, first, sys.field, sys.leaders, undefined, false, sys.combat ?? null);
  }
  let cursor = 0;
  for (let i = 0; i <= data.commands.length; i++) {
    while (switches[cursor]?.at === i) {
      cursor++;
      const edition =
        cursor === switches.length
          ? data.state.system.edition
          : switches[cursor].previous;
      check(edition);
      state = adoptEdition(state, edition, data.state.system.field, undefined, data.state.system.combat ?? null);
    }
    if (i === data.commands.length) break;
    const cmd = data.commands[i];
    const a = cmd?.action;
    check(a && typeof a.type === "string" && Object.hasOwn(a, "type"));
    const extra =
      a.type === "move"
        ? "key"
        : a.type === "rotate"
          ? "facing"
          : a.type === "attack"
            ? "targetId"
            : null;
    check(
      Object.keys(cmd).length === 4 &&
        Object.keys(a).length === (extra ? 2 : 1) &&
        (!extra || Object.hasOwn(a, extra)),
    );
    const next = applyCommand(state, cmd, cells);
    check(next !== state);
    state = next;
  }
  check(
    Object.keys(data).length === (expanded || switches.length ? 4 : 3) &&
      matches(state, data.state),
  );
  return {
    version: data.version,
    ...(switches.length ? { switches } : {}),
    state,
    commands: data.commands,
    field: state.system?.field ?? (expanded ? data.field : undefined),
  };
}
