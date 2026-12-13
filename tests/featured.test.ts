import { it, expect } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";
import type { PublicArticle } from "@/domain/content";
process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows } = await import("@/server/db");
const { readFeatured, saveFeatured, selectFeatured } =
  await import("@/server/featured");

it("fills vacancies without exposing archived, private or duplicate items", () => {
  const items = ["a", "b", "c", "d", "private", "old"].map(
    (public_id) =>
      ({
        public_id,
        access: public_id === "private" ? "Restricted" : "Public",
        status: public_id === "old" ? "Archived" : "Published",
      }) as PublicArticle,
  );
  const chosen = selectFeatured(items, ["old", "d", "private"]);
  expect(chosen.featured.map((a) => a.public_id)).toEqual(["d", "a", "b"]);
  expect(chosen.pins.map((a) => a.public_id)).toEqual(["d"]);
});
it("checks publication permission, visibility, revision and atomic audit", async () => {
  await migrateTurso();
  await migrateTurso();
  await db.execute(
    sql`INSERT INTO users(id,login,name,password_hash) VALUES ('owner','owner','Publisher','unused'),('player','player','Player','unused')`,
  );
  await db.execute(
    sql`INSERT INTO game_user_roles(user_id,role_id) VALUES ('owner','SUPERADMIN'),('player','PLAYER')`,
  );
  const clear = { version: 0, ids: [] };
  await expect(saveFeatured("player", clear)).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    saveFeatured("owner", { ...clear, ids: ["missing"] }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    saveFeatured("owner", { ...clear, ids: ["a", "a"] }),
  ).rejects.toThrow();
  await expect(
    saveFeatured("owner", { ...clear, version: 1 }),
  ).rejects.toMatchObject({ status: 409 });
  expect(await saveFeatured("owner", clear)).toEqual(clear);
  expect(await readFeatured()).toEqual(clear);
  expect(
    await rows(db, sql`SELECT id FROM game_audit WHERE action='wiki.featured'`),
  ).toEqual([]);
});
