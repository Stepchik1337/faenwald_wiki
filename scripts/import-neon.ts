import "dotenv/config";
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { Client } from "pg";
import { jsonBatches } from "../src/server/json-batches";
import { refreshSearchIndex } from "../src/server/articles";
import { rows, sql, transaction, type Executor } from "../src/server/db";

const roleTables = [
  "game_roles",
  "game_permissions",
  "game_role_permissions",
] as const;
const tables = [
  "users",
  "categories",
  "tags",
  ...roleTables,
  "articles",
  "article_tags",
  "aliases",
  "redirects",
  "article_links",
  "entity_relations",
  "article_revisions",
  "media_assets",
  "login_attempts",
  "tag_redirects",
  "game_user_roles",
  "game_states",
  "game_state_members",
  "game_state_economies",
  "game_audit",
] as const;
type Table = (typeof tables)[number];
type Value = string | number | null;
type Dataset = { table: Table; columns: string[]; records: Value[][] };
class ImportError extends Error {}

const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;
const excluded: Partial<Record<Table, string>> = { articles: "search_vector" };

async function readNeon(url: string) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows: schema } = await client.query<{
      table_name: Table;
      column_name: string;
      data_type: string;
    }>(`SELECT c.table_name,c.column_name,c.data_type
       FROM information_schema.columns c
       JOIN information_schema.tables t USING(table_schema,table_name)
       WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.table_name<>'migrations'
       ORDER BY c.table_name,c.ordinal_position`);
    if (
      new Set(schema.map((column) => column.table_name)).size !==
        tables.length ||
      tables.some(
        (table) => !schema.some((column) => column.table_name === table),
      )
    ) {
      throw new ImportError(
        "Ожидалась схема Neon версии 0.3 из PR №3. Набор таблиц отличается.",
      );
    }

    const data: Dataset[] = [];
    for (const table of tables) {
      stage = `чтение Neon, таблица ${table}`;
      const fields = schema.filter(
        (column) =>
          column.table_name === table && column.column_name !== excluded[table],
      );
      const columns = fields.map((column) => column.column_name);
      const expressions = fields.map(({ column_name, data_type }) => {
        const name = ident(column_name);
        if (data_type === "timestamp with time zone") {
          return `to_char(${name} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
        }
        // Keep the original JSON numeric representations and all bcrypt hashes.
        if (data_type === "jsonb" || data_type === "uuid")
          return `${name}::text`;
        if (data_type === "text" || data_type === "integer") return name;
        throw new ImportError(
          `Неподдерживаемый тип Neon в ${table}.${column_name}.`,
        );
      });
      const { rows: records } = await client.query<Value[]>({
        text: `SELECT ${expressions.join(",")} FROM public.${ident(table)}`,
        rowMode: "array",
      });
      const {
        rows: [count],
      } = await client.query<{ count: string }>(
        `SELECT count(*) FROM public.${ident(table)}`,
      );
      if (Number(count.count) !== records.length)
        throw new ImportError(`Количество строк Neon не совпало в ${table}.`);
      data.push({ table, columns, records });
    }
    const {
      rows: [sequence],
    } = await client.query<{ last_value: string; is_called: boolean }>(
      "SELECT last_value,is_called FROM public.article_public_sequence",
    );
    let lastArticleNumber = sequence.is_called
      ? Number(sequence.last_value)
      : 0;
    const articles = data.find((dataset) => dataset.table === "articles")!;
    const index = articles.columns.indexOf("public_id");
    for (const article of articles.records) {
      const match = /^FW-ART-(\d+)$/.exec(String(article[index]));
      if (match)
        lastArticleNumber = Math.max(lastArticleNumber, Number(match[1]));
    }
    if (!Number.isSafeInteger(lastArticleNumber))
      throw new ImportError(
        "Счётчик идентификаторов статей вышел за пределы безопасного диапазона.",
      );
    await client.query("COMMIT");
    return { data, lastArticleNumber };
  } finally {
    await client.end();
  }
}

const roleQuery = (table: (typeof roleTables)[number]) =>
  `SELECT * FROM ${table} ORDER BY ${table === "game_permissions" ? "1" : "1,2"}`;

async function targetCounts(tx: Executor) {
  const counts = await rows<{ table_name: Table; count: number }>(
    tx,
    sql.join(
      tables.map(
        (table) =>
          sql`SELECT ${table} AS table_name,count(*) AS count FROM ${sql.identifier(table)}`,
      ),
      sql` UNION ALL `,
    ),
  );
  return new Map(counts.map(({ table_name, count }) => [table_name, count]));
}

async function defaultRoles() {
  const baseline = createClient({ url: "file::memory:" });
  try {
    for (const migration of ["001_initial", "002_game_role_defaults"]) {
      await baseline.executeMultiple(
        await readFile(`migrations/${migration}.sql`, "utf8"),
      );
    }
    return await Promise.all(
      roleTables.map(async (table) => {
        const result = await baseline.execute(roleQuery(table));
        return result.rows.map((row) =>
          result.columns.map((column) => row[column]),
        );
      }),
    );
  } finally {
    baseline.close();
  }
}

async function verifyTargetSchema(tx: Executor, data: Dataset[]) {
  const fields = await rows<{ table_name: Table; column_name: string }>(
    tx,
    sql`SELECT s.name AS table_name,p.name AS column_name
      FROM sqlite_schema s JOIN pragma_table_info(s.name) p
      WHERE s.name IN (${sql.join(
        tables.map((table) => sql`${table}`),
        sql`,`,
      )})
        AND (s.name<>'articles' OR p.name NOT IN ('search_id','search_terms'))`,
  );
  for (const { table, columns } of data) {
    const destination = fields
      .filter((field) => field.table_name === table)
      .map((field) => field.column_name);
    if (
      destination.length !== columns.length ||
      columns.some((name) => !destination.includes(name))
    ) {
      throw new ImportError(
        `Столбцы Neon и Turso различаются в таблице ${table}.`,
      );
    }
  }
}

async function insertDataset(
  tx: Executor,
  { table, columns, records }: Dataset,
) {
  const insert =
    sql.raw(`INSERT INTO ${ident(table)} (${columns.map(ident).join(",")})
    SELECT ${columns.map((_, index) => `value->>${index}`).join(",")} FROM json_each(`);
  for (const batch of jsonBatches(records)) {
    await tx.execute(sql`${insert}${batch})`);
  }
}

async function importSnapshot(
  snapshot: Awaited<ReturnType<typeof readNeon>>,
  dryRun: boolean,
) {
  const defaults = await defaultRoles();
  const rollbackDryRun = new Error("rollback dry run");
  try {
    await transaction(async (tx) => {
      if (
        !(await rows<{ foreign_keys: number }>(tx, sql`PRAGMA foreign_keys`))[0]
          ?.foreign_keys
      )
        throw new ImportError("Turso не применяет внешние ключи.");
      if ((await rows(tx, sql`SELECT 1 FROM neon_import`)).length)
        throw new ImportError("Эта база Turso уже импортирована.");
      const [sequence] = await rows<{ last_value: number }>(
        tx,
        sql`SELECT last_value FROM article_public_sequence WHERE singleton=1`,
      );
      if (sequence?.last_value !== 0)
        throw new ImportError(
          "Счётчик статей целевой базы Turso уже использован.",
        );
      await verifyTargetSchema(tx, snapshot.data);
      const initialCounts = await targetCounts(tx);
      for (const [table, count] of initialCounts) {
        if (count && !(roleTables as readonly string[]).includes(table))
          throw new ImportError(
            `Целевая таблица ${table} уже содержит данные.`,
          );
      }
      for (const [index, table] of roleTables.entries()) {
        const result = await tx.execute(sql.raw(roleQuery(table)));
        const existing = result.rows.map((row) =>
          result.columns.map((column) => row[column]),
        );
        if (JSON.stringify(existing) !== JSON.stringify(defaults[index]))
          throw new ImportError(
            `Настройки ${table} уже изменены в целевой базе.`,
          );
      }
      for (const table of [...roleTables].reverse())
        await tx.execute(sql.raw(`DELETE FROM ${table}`));

      for (const dataset of snapshot.data) {
        stage = `запись Turso, таблица ${dataset.table}`;
        await insertDataset(tx, dataset);
      }
      stage = "сверка количества строк";
      const counts = await targetCounts(tx);
      for (const { table, records } of snapshot.data) {
        if (counts.get(table) !== records.length)
          throw new ImportError(
            `Количество строк Turso не совпало в ${table}.`,
          );
      }
      stage = "проверка связей и полнотекстового индекса";
      if ((await rows(tx, sql`PRAGMA foreign_key_check`)).length)
        throw new ImportError(
          "Проверка внешних ключей Turso обнаружила несоответствия.",
        );
      await tx.execute(
        sql`UPDATE article_public_sequence SET last_value=${snapshot.lastArticleNumber} WHERE singleton=1`,
      );
      await refreshSearchIndex(tx);
      await tx.execute(
        sql`INSERT INTO articles_fts(articles_fts) VALUES('integrity-check')`,
      );
      await tx.execute(sql`INSERT INTO neon_import(singleton) VALUES(1)`);
      if (dryRun) throw rollbackDryRun;
    });
  } catch (error) {
    if (error !== rollbackDryRun) throw error;
  }
}

let stage = "чтение схемы Neon";
try {
  const [mode, ...rest] = process.argv.slice(2);
  if (rest.length || (mode !== "--dry-run" && mode !== "--apply"))
    throw new ImportError(
      "Использование: npm run db:import-neon -- --dry-run|--apply",
    );
  const source = process.env.NEON_DATABASE_URL;
  if (!source || !process.env.TURSO_DATABASE_URL)
    throw new ImportError("Задайте NEON_DATABASE_URL и TURSO_DATABASE_URL.");
  const snapshot = await readNeon(source);
  stage = "проверка пустой целевой базы Turso после db:migrate";
  await importSnapshot(snapshot, mode === "--dry-run");
  for (const dataset of snapshot.data)
    console.log(`${dataset.table}: ${dataset.records.length}`);
  console.log(
    mode === "--dry-run"
      ? "Проверки пройдены. Пробная транзакция Turso отменена."
      : "Импорт завершён. Количество строк и внешние ключи проверены.",
  );
} catch (error) {
  // Driver diagnostics may contain connection details or values from user rows.
  const safeCode = error as { cause?: { code?: string }; code?: string } | null;
  const code = safeCode?.cause?.code ?? safeCode?.code;
  console.error(
    error instanceof ImportError
      ? error.message
      : `Сбой импорта (${stage}${code && /^[A-Z0-9_]+$/.test(code) ? `, ${code}` : ""}).`,
  );
  process.exitCode = 1;
}
