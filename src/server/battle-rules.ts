import { createHash } from "node:crypto";
import { z } from "zod";
import { db, rows, sql, transaction, type Executor } from "./db";
import { audit, loadAccount } from "./accounts";
import { RequestError } from "./http";
import {
  defaults,
  validRules,
  type BattleRuleset,
  type Edition,
} from "@/domain/battle-rules";

async function check(tx: Executor, id: string) {
  const actor = await loadAccount(id, tx);
  if (!actor || actor.suspended || !actor.roles.includes("SUPERADMIN"))
    throw new RequestError(403, "Только для Ординария");
}
const checksum = (s: string) => createHash("sha256").update(s).digest("hex");
type Stored = { id: number; checksum: string; config: string };
function decode(row: Stored): Edition {
  const saved = JSON.parse(row.config);
  const rules = saved?.mode === "legacy" ? saved.rules : saved;
  if (checksum(row.config) !== row.checksum || !validRules(rules))
    throw new RequestError(
      409,
      "Повреждённая или несовместимая редакция правил",
    );
  return { id: row.id, hash: row.checksum, rules };
}
export async function publishedRules(tx: Executor = db) {
  const [row] = await rows<Stored>(
    tx,
    sql`SELECT id,checksum,config FROM battle_rules WHERE published=1 ORDER BY id DESC LIMIT 1`,
  );
  if (!row) return null;
  const edition = decode(row);
  return JSON.parse(row.config).mode === "legacy" ? null : edition;
}
export function ruleDesk(actor: string, version?: number) {
  return transaction(async (tx) => {
    await check(tx, actor);
    const history = await rows<{
      id: number;
      name: string;
      created_at: string;
      reason: string;
      published: number;
      legacy: number;
      checksum: string;
    }>(
      tx,
      sql`SELECT b.id,u.name,b.created_at,b.reason,b.published,coalesce(json_extract(b.config,'$.mode')='legacy',0) legacy,b.checksum FROM battle_rules b JOIN users u ON u.id=b.author ORDER BY b.id DESC LIMIT 60`,
    );
    const current = await publishedRules(tx);
    const revision = history[0]?.id ?? 0;
    const [row] = await rows<Stored>(
      tx,
      sql`SELECT id,config,checksum FROM battle_rules WHERE id=${version ?? revision}`,
    );
    if (version && !row) throw new RequestError(404, "Редакция не найдена");
    return {
      revision,
      current,
      history,
      draft: row ? decode(row).rules : defaults,
    };
  }, "read");
}
const input = z.strictObject({
  revision: z.number().int().nonnegative(),
  reason: z.string().trim().min(1).max(300),
  publish: z.boolean(),
  legacy: z.boolean().optional(),
  rules: z.custom<BattleRuleset>(
    (v) => validRules(v as BattleRuleset),
    "Проверьте параметры конституции",
  ),
});
export function writeRules(id: string, body: unknown) {
  return transaction(async (tx) => {
    await check(tx, id);
    const { revision, reason, publish, rules, legacy } = input.parse(body);
    const [{ latest }] = await rows<{ latest: number }>(
      tx,
      sql`SELECT coalesce(max(id),0) latest FROM battle_rules`,
    );
    if (latest !== revision)
      throw new RequestError(
        409,
        "Редакция изменилась. Обновите страницу для сравнения.",
      );
    if (legacy && (!publish || !(await publishedRules(tx))))
      throw new RequestError(409, "Нет активной редакции для отключения");
    if (
      publish &&
      !legacy &&
      (rules.params.ratio < 0 || rules.inclusive === null)
    )
      throw new RequestError(
        400,
        "Укажите базу морального урона и правило границы здоровья",
      );
    if (
      publish &&
      !legacy &&
      (!rules.terrain.plain.pass ||
        !rules.terrain.hills.pass ||
        !rules.terrain.path.pass)
    )
      throw new RequestError(
        400,
        "На равнине, предхолмье и дороге находятся стартовые отряды. Оставьте эти клетки проходимыми.",
      );
    if (
      publish &&
      !legacy &&
      rules.algorithm === 3 &&
      rules.troops.some((t) => {
        if (!t.base) return false;
        const price = rules.troops.find((v) => v.id === t.base)?.cost;
        return price != null && (t.cost == null || t.cost <= price);
      })
    )
      throw new RequestError(
        400,
        "Индивидуальный шаблон должен стоить дороже базового отряда",
      );
    const config = JSON.stringify(legacy ? { mode: "legacy", rules } : rules),
      hash = checksum(config);
    if (Buffer.byteLength(config) > 48000)
      throw new RequestError(400, "Снимок превышает 48 КБ");
    const [row] = await rows<{ id: number }>(
      tx,
      sql`INSERT INTO battle_rules(published,author,reason,checksum,config) VALUES(${Number(publish)},${id},${reason},${hash},${config}) RETURNING id`,
    );
    await audit(
      tx,
      id,
      legacy ? "battle.legacy" : publish ? "battle.publish" : "battle.draft",
      String(row.id),
      { hash, revision, reason },
    );
    return row;
  });
}
