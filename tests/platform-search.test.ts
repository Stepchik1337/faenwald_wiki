import { describe, expect, it } from "vitest";
import { rankCommands, commandsFor } from "@/server/platform-search";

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
      expect(rankCommands(publicCommands, term)[0].href).toBe(
        "/states/calculator",
      );
    expect(rankCommands(publicCommands, "вики")[0].href).toBe("/catalog");
    expect(rankCommands(publicCommands, "xyzabcdef")).toEqual([]);
  });
});
