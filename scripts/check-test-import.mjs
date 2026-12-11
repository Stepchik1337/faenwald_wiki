import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { Client } from "pg";

class CheckError extends Error {}

async function checkNeon() {
  const url = process.env.NEON_DATABASE_URL;
  if (!url || !/^postgres(?:ql)?:\/\//.test(url)) {
    throw new CheckError("NEON_DATABASE_URL must be a PostgreSQL connection URL.");
  }
  const neon = new Client({ connectionString: url, connectionTimeoutMillis: 10000 });
  const expected = createClient({ url: "file::memory:" });
  try {
    await neon.connect();
    await neon.query("BEGIN READ ONLY");
    await neon.query("SELECT 1");
    console.log("Neon connection verified.");

    await expected.executeMultiple(await readFile("migrations/001_initial.sql", "utf8"));
    const { rows: target } = await expected.execute(`
      SELECT s.name AS table_name, c.name AS column_name
      FROM sqlite_schema s JOIN pragma_table_info(s.name) c
      WHERE s.type='table' AND s.name<>'article_public_sequence'
        AND (s.name<>'articles' OR c.name NOT IN ('search_id','search_terms'))
    `);
    const { rows: source } = await neon.query(`
      SELECT c.table_name,c.column_name,c.data_type
      FROM information_schema.columns c
      JOIN information_schema.tables t USING(table_schema,table_name)
      WHERE c.table_schema='public' AND t.table_type='BASE TABLE'
        AND c.table_name<>'migrations'
        AND (c.table_name<>'articles' OR c.column_name<>'search_vector')
    `);
    const field = ({ table_name, column_name }) => `${table_name}.${column_name}`;
    const sourceFields = new Set(source.map(field));
    const supportedTypes = new Set(["uuid", "text", "integer", "jsonb", "timestamp with time zone"]);
    const targetFields = new Set(target.map(field));
    const missing = [...targetFields].filter((column) => !sourceFields.has(column));
    const extra = source.filter((column) => !targetFields.has(field(column))).length;
    const unsupported = source.filter((column) => !supportedTypes.has(column.data_type)).length;
    if (missing.length || extra || unsupported) {
      if (missing.length) console.log("Missing expected columns:", missing.sort().join(", "));
      console.log("Unexpected column count:", extra);
      console.log("Unsupported column type count:", unsupported);
      throw new CheckError(
        "Neon schema differs from v0.3. See docs/TURSO.md for upgrading only the test copy.",
      );
    }
    await neon.query("SELECT last_value,is_called FROM public.article_public_sequence");
    await neon.query("ROLLBACK");
    console.log("Neon v0.3 import schema and sequence verified.");
  } finally {
    expected.close();
    await neon.end().catch(() => {});
  }
}

async function checkTurso(verifyImport) {
  const url = process.env.TURSO_DATABASE_URL?.replace(/^libsql:/, "https:");
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!url?.startsWith("https:") || !authToken) {
    throw new CheckError("Turso requires an HTTPS/libsql URL and an authentication token.");
  }
  const turso = createClient({ url, authToken });
  try {
    await turso.execute("SELECT 1");
    console.log("Turso connection verified.");
    if (!verifyImport) return;
    const marker = await turso.execute("SELECT 1 FROM neon_import WHERE singleton=1");
    const foreignKeys = await turso.execute("PRAGMA foreign_key_check");
    const integrity = await turso.execute("PRAGMA integrity_check");
    if (marker.rows.length !== 1 || foreignKeys.rows.length ||
        integrity.rows.length !== 1 || integrity.rows[0][0] !== "ok") {
      throw new CheckError("Imported database failed marker or integrity checks.");
    }
    console.log("Committed import marker, foreign keys and database integrity verified.");
  } finally {
    turso.close();
  }
}

async function check(label, run) {
  try {
    await run();
    return true;
  } catch (error) {
    const code = error?.code ?? error?.cause?.code;
    const detail = error instanceof CheckError ? error.message :
      typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code) ? code :
      /\b(401|403|407|429|502|503|504)\b/.exec(error?.message ?? "")?.[1] ?? "connection or query failed";
    console.error(`${label}: ${detail}`);
    return false;
  }
}

const mode = process.argv[2];
if (mode !== "preflight" && mode !== "verify") {
  console.error("Expected preflight or verify.");
  process.exitCode = 1;
} else {
  const checks = [check("Turso", () => checkTurso(mode === "verify"))];
  if (mode === "preflight") checks.push(check("Neon", checkNeon));
  if (!(await Promise.all(checks)).every(Boolean)) process.exitCode = 1;
}
