import { it, expect } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";
import { defaults, validRules } from "@/domain/battle-rules";
process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows } = await import("@/server/db");
const { ruleDesk, publishedRules, writeRules } =
  await import("@/server/battle-rules");
it("Только Ординарий, атомарность, откат и неизменяемая история", async () => {
  await migrateTurso();
  await migrateTurso();
  await db.execute(
    sql`INSERT INTO users(id,login,name,password_hash) VALUES ('owner','owner','Publisher','unused'),('player','player','Player','unused')`,
  );
  await db.execute(
    sql`INSERT INTO game_user_roles(user_id,role_id) VALUES ('owner','SUPERADMIN'),('player','PLAYER')`,
  );
  expect(await publishedRules()).toBeNull();
  expect(defaults.troops).toHaveLength(13);
  expect(validRules(defaults)).toBe(true);
  expect(
    validRules({
      ...defaults,
      mods: [{ ...defaults.mods[0], op: "script" as never }],
    }),
  ).toBe(false);
  const body = {
    rules: structuredClone(defaults),
    revision: 0,
    reason: "Тест",
    publish: false,
  };
  await expect(writeRules("player", body)).rejects.toMatchObject({
    status: 403,
  });
  await expect(ruleDesk("player")).rejects.toMatchObject({ status: 403 });
  await expect(
    writeRules("owner", { ...body, publish: true }),
  ).rejects.toMatchObject({ status: 400 });
  await writeRules("owner", body);
  expect(await publishedRules()).toBeNull();
  await expect(writeRules("owner", body)).rejects.toMatchObject({
    status: 409,
  });
  body.rules.params.ratio = 70;
  body.rules.inclusive = false;
  await writeRules("owner", { ...body, publish: true, revision: 1 });
  const old = await publishedRules();
  body.rules.params.boost = 22;
  await writeRules("owner", { ...body, publish: true, revision: 2 });
  expect((await publishedRules())?.rules.params.boost).toBe(22);
  const previous = await ruleDesk("owner", 2);
  await writeRules("owner", {
    ...body,
    publish: true,
    revision: 3,
    rules: previous.draft,
  });
  expect((await publishedRules())?.hash).toBe(old?.hash);
  expect(await rows(db, sql`SELECT id FROM game_audit`)).toHaveLength(4);
  const back = { ...body, revision: 4, publish: true, legacy: true };
  await expect(writeRules("player", back)).rejects.toMatchObject({
    status: 403,
  });
  await writeRules("owner", back);
  expect(await publishedRules()).toBeNull();
  expect((await ruleDesk("owner")).history[0].legacy).toBe(1);
  await expect(writeRules("owner", back)).rejects.toMatchObject({
    status: 409,
  });
  await writeRules("owner", {
    ...body,
    revision: 5,
    publish: true,
    rules: previous.draft,
  });
  expect((await publishedRules())?.hash).toBe(old?.hash);
});
