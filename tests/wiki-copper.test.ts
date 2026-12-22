import { expect, test } from "vitest";
import { readGrid, writeGrid } from "../src/domain/wiki-table";
import { readDocument, writeDocument } from "../src/domain/visual-document";
import { metadataFields, contentSchema } from "../src/domain/content";
test("typed facts use the existing article schema", () => {
  expect(metadataFields("State")).toEqual(
    expect.arrayContaining([
      { key: "ruler", kind: "one" },
      { key: "government", kind: "text" },
      { key: "territories", kind: "many" },
    ]),
  );
  expect(
    contentSchema.shape.relations.safeParse([
      { target: "FW-ART-000001", type: "parent_of" },
    ]).success,
  ).toBe(true);
});
test("visual grid preserves headings, alignment, formatting and escaped pipes", () => {
  const text = writeGrid(
    [
      ["Год", "Место"],
      ["12", "**Центр** | порт"],
      ["", "Юг"],
    ],
    ["left", "right"],
  );
  const grid = readGrid(writeDocument(readDocument(text)))!;
  expect(grid.rows).toEqual([
    ["Год", "Место"],
    ["12", "**Центр** \\| порт"],
    ["", "Юг"],
  ]);
  expect(writeGrid(grid.rows, grid.align)).toBe(text);
  expect(readGrid(text + "\n\nТекст")).toBeNull();
});
test("a plain table can be edited without introducing alignment", () => {
  const grid = readGrid("| Имя | Дата |\n| --- | --- |\n| А | 123 |")!;
  expect(writeGrid(grid.rows, grid.align)).toContain("| --- | --- |");
});
import { atlasPosition, visibleAt } from "../src/domain/atlas";
test("atlas uses inclusive years and rejects malformed positions", () => {
  const point = { x: 0, y: 100, from: -20, to: 15 };
  expect(atlasPosition.safeParse(point).success).toBe(true);
  expect(atlasPosition.safeParse({ ...point, x: -1 }).success).toBe(false);
  expect(atlasPosition.safeParse({ ...point, to: -21 }).success).toBe(false);
  expect(
    [null, -21, -20, 15, 16].map((year) => visibleAt(point, year)),
  ).toEqual([true, false, true, true, false]);
});

test("Worker applies the same additive feedback migration exactly once", async () => {
  const { createClient } = await import("@libsql/client");
  const { readFile } = await import("node:fs/promises");
  const { feedbackVersion, feedbackSchema, ensureFeedbackSchema } =
    await import("../src/server/migrations/wiki-feedback");
  expect((await readFile("migrations/" + feedbackVersion, "utf8")).trim()).toBe(
    feedbackSchema,
  );
  const client = createClient({ url: "file::memory:" });
  try {
    await client.execute("CREATE TABLE migrations(name TEXT PRIMARY KEY)");
    await ensureFeedbackSchema(client);
    await ensureFeedbackSchema(client);
    expect(
      (await client.execute("SELECT name FROM migrations")).rows[0].name,
    ).toBe(feedbackVersion);
    expect(
      (await client.execute("SELECT * FROM wiki_feedback")).rows,
    ).toHaveLength(0);
  } finally {
    client.close();
  }
});
