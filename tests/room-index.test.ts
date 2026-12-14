import { it, expect } from "vitest";
import { BattleRoomDO } from "../battle-worker.mjs";
it("Индекс хранит предыдущие 12, не дублирует повторный вход и не теряет страницу при создании комнаты", () => {
  const kv = new Map<string, unknown>();
  kv.set(
    "recent",
    Array.from({ length: 12 }, (_, i) => String(12 - i)),
  );
  const account = new BattleRoomDO({
    storage: {
      kv: {
        get: (k: string) => kv.get(k),
        put: (k: string, v: unknown) => kv.set(k, v),
      },
    },
  });
  const remember = (room: string) =>
    account.process({ type: "remember", room }, {});
  for (let n = 13; n <= 25; n++) remember(String(n));
  remember("13");
  const first = account.process({ type: "list" }, {});
  remember("26");
  const next = account.process({ type: "list", cursor: first.cursor }, {});
  const end = account.process({ type: "list", cursor: next.cursor }, {});
  expect([first.rooms, next.rooms, end.rooms].flat()).toEqual(
    Array.from({ length: 25 }, (_, i) => String(25 - i)),
  );
  expect(end.cursor).toBeNull();
});
