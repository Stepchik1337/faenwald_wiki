import { describe, expect, it } from "vitest";
import { rankCommands, commandsFor } from "@/server/platform-search";
import { playerAccess, type Player } from "@/server/player-workspace";
import type { Account } from "@/domain/accounts";

describe("Поиск по платформе", () => {
  const publicCommands = commandsFor(null, "");
  it.each([
    "Тактические сражения",
    "Тактическая битва",
    "Боевой прототип",
    "Гексагональная игра",
    "Тренировочное сражение",
  ])("открывает тренировку по запросу %s", (query) => {
    expect(rankCommands(publicCommands, query)[0].href).toBe("/battle");
  });
  it("не отдаёт гостю формы игроков и переходы в служебные разделы", () => {
    expect(
      publicCommands.some((c) =>
        /^\/(admin|manage|states\/new)/.test(c.href ?? ""),
      ),
    ).toBe(false);
    expect(rankCommands(publicCommands, "создать государство")[0].href).toBe(
      "/help#state",
    );
  });
  it("учитывает намерение и не передаёт ключевые слова клиенту", () => {
    const commands = [
      ...publicCommands,
      {
        id: "new",
        href: "/states/new",
        title: "Создать государство",
        group: "Действия" as const,
        icon: "plus" as const,
        detail: "Форма",
        keywords: "новое",
      },
    ];
    expect(rankCommands(commands, "Создать государство")[0].id).toBe("new");
    expect(rankCommands(commands, "как создать государство")[0].href).toBe(
      "/help#state",
    );
    expect(rankCommands(commands, "новое")[0]).not.toHaveProperty("keywords");
  });
  it("распознаёт формы слов, синонимы и опечатки", () => {
    for (const term of ["экономика", "калькулятора", "экономка"])
      expect(rankCommands(publicCommands, term)[0].href).toBe("/help#economy");
    expect(rankCommands(publicCommands, "вики")[0].href).toBe("/catalog");
    expect(rankCommands(publicCommands, "xyzabcdef")).toEqual([]);
  });
});

function fixture(...ids: string[]): Player {
  const account: Account = {
    id: "player",
    handle: "test",
    name: "test",
    created_at: "",
    session_epoch: 0,
    suspended: false,
    roles: [],
    role_labels: {},
    permissions: [
      "state.read.own",
      "orders.read.own",
      "orders.create",
      "reports.read.own",
      "reports.submit",
      "economy.read.own",
    ],
  };
  return {
    account,
    access: playerAccess(account),
    choices: ids.map((id) => ({
      id,
      name: "Корона " + id,
      status: "ACTIVE",
      membership: "MANAGER",
    })),
    cycles: [],
    orders: [],
    documents: [],
    history: [],
    changes: [],
    effects: [],
  };
}
describe("UX-06", () => {
  it.each([
    "Калькулятор",
    "Экономика",
    "Посчитать экономику",
    "Данные экономики",
    "Государственный калькулятор",
    "экономка",
    "калькулятора",
  ])("%s ведёт в экономику единственного государства", (q) => {
    const hits = rankCommands(commandsFor(fixture("a"), "gone"), q);
    expect(hits[0].href).toBe("/states/a?module=economy");
    expect(hits.some((r) => r.href === "/states/calculator")).toBe(false);
  });
  it.each([
    "Написать приказ",
    "Создать приказ",
    "Новый приказ",
    "Подать приказ",
    "Составить приказ",
  ])("%s использует выбранное государство", (q) => {
    const p = fixture("a", "b");
    expect(rankCommands(commandsFor(p, "b"), q)[0].href).toBe(
      "/states/b/orders/new",
    );
    expect(rankCommands(commandsFor(p, "other"), q)[0].href).toBeNull();
  });
  it("учитывает архив, членство, отзыв полномочий и разные ходы", () => {
    const p = fixture("a", "b", "c");
    p.choices[2].status = "ARCHIVED";
    p.cycles = ["a", "b"].map((state_id) => ({
      state_id,
      first_number: 1,
      next_number: 1,
      active_number: 1,
      next_id: "turn-" + state_id,
      next_status: null,
      draft_id: null,
      overdue: 0,
    }));
    const action = (id: string) => commandsFor(p, "c").find((c) => c.id === id);
    expect(action("action:report")?.destinations?.map((d) => d.href)).toEqual([
      "/states/a/reports/turn-a",
      "/states/b/reports/turn-b",
    ]);
    p.cycles.pop();
    expect(action("action:report")?.href).toBe("/states/a/reports/turn-a");
    expect(action("action:order")?.destinations?.map((d) => d.id)).toEqual([
      "a",
      "b",
    ]);
    p.choices.splice(0, 1);
    expect(action("action:order")?.href).toBe("/states/b/orders/new");
    p.account.permissions = [
      "state.read.own",
      "orders.read.all",
      "orders.create",
    ];
    p.access = playerAccess(p.account);
    expect(action("action:order")).toBeUndefined();
    expect(action("state:economy")).toBeUndefined();
    expect(action("action:report")).toBeUndefined();
    expect(commandsFor(fixture(), "a").some((c) => c.destinations)).toBe(false);
  });
});
