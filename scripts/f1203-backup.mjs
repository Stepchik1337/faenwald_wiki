import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const identifier = (value) => '"' + value.replaceAll('"', '""') + '"';
let client;
let stage = "connection";
try {
  const url = new URL(process.env.TURSO_DATABASE_URL.replace(/^libsql:/, "https:"));
  const token = process.env.TURSO_AUTH_TOKEN;
  if (url.protocol !== "https:" || !url.hostname.endsWith(".turso.io") || !token) throw new Error();
  client = createClient({ url: url.href, authToken: token, intMode: "bigint" });
  const dir = process.env.RUNNER_TEMP;
  const localFile = join(dir, "snapshot.sqlite");
  const local = new DatabaseSync(localFile, { enableForeignKeyConstraints: false });
  const tx = await client.transaction("read");
  const counts = new Map();
  try {
    stage = "schema";
    const schema = (await tx.execute(`SELECT type,name,sql FROM sqlite_schema
      WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid`)).rows;
    const listed = (await tx.execute("PRAGMA main.table_list")).rows;
    const shadow = new Set(listed.filter((row) => row.type === "shadow").map((row) => row.name));
    const tables = schema.filter((row) => row.type === "table" && !shadow.has(row.name));
    local.exec("BEGIN");
    for (const table of tables) local.exec(table.sql);

    stage = "rows";
    for (const table of tables) {
      const name = identifier(table.name);
      const virtual = listed.some((row) => row.name === table.name && row.type === "virtual");
      if (virtual && !/^CREATE VIRTUAL TABLE .* USING fts5\(/is.test(table.sql)) {
        throw new Error("Unrecognized virtual table.");
      }
      const data = await tx.execute(`SELECT ${virtual ? "rowid," : ""}* FROM ${name}`);
      const columns = data.columns.map(identifier).join(",");
      const placeholders = data.columns.map(() => "?").join(",");
      const insert = local.prepare(`INSERT INTO ${name}(${columns}) VALUES(${placeholders})`);
      for (const row of data.rows) {
        insert.run(...data.columns.map((column) => {
          const value = row[column];
          return value instanceof ArrayBuffer ? new Uint8Array(value) : value;
        }));
      }
      counts.set(table.name, data.rows.length);
    }

    if (listed.some((row) => row.name === "sqlite_sequence")) {
      const sequence = await tx.execute("SELECT name,seq FROM sqlite_sequence");
      local.exec("DELETE FROM sqlite_sequence");
      const insert = local.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES (?,?)");
      for (const row of sequence.rows) insert.run(row.name, row.seq);
    }

    stage = "indexes and triggers";
    for (const object of schema.filter((row) => row.type !== "table" && !shadow.has(row.name))) {
      local.exec(object.sql);
    }
    await tx.commit();
    local.exec("COMMIT");
  } finally {
    tx.close();
    local.close();
  }

  stage = "snapshot integrity";
  const restored = new DatabaseSync(localFile, { readOnly: true });
  try {
    if (restored.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw new Error();
    if (restored.prepare("PRAGMA foreign_key_check").get()) throw new Error();
    for (const [table, count] of counts) {
      if (restored.prepare(`SELECT count(*) AS n FROM ${identifier(table)}`).get().n !== count) throw new Error();
    }
    if (!counts.has("articles_fts") || !counts.has("users") || !counts.has("game_audit")) throw new Error();
  } finally {
    restored.close();
  }

  stage = "encrypt";
  const snapshot = await readFile(localFile);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", scryptSync(token, salt, 32), iv);
  const encrypted = Buffer.concat([cipher.update(snapshot), cipher.final()]);
  await writeFile(join(dir, "faenwald-turso-before-f1203.bin"),
    Buffer.concat([Buffer.from("FWB1"), salt, iv, cipher.getAuthTag(), encrypted]), { mode: 0o600 });
  console.log(`Verified and encrypted a consistent SQLite snapshot of ${counts.size} tables.`);
} catch {
  console.error(`Could not verify an encrypted production backup at stage: ${stage}.`);
  process.exitCode = 1;
} finally {
  client?.close();
}
