import { Buffer } from "node:buffer";
import { createDecipheriv, scryptSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

try {
  const [, , path] = process.argv;
  const token = process.env.TURSO_BACKUP_KEY;
  if (!path || !token) throw new Error();
  const file = await readFile(path);
  if (file.length <= 48 || file.subarray(0, 4).toString() !== "FWB1")
    throw new Error();
  const decipher = createDecipheriv(
    "aes-256-gcm",
    scryptSync(token, file.subarray(4, 20), 32),
    file.subarray(20, 32),
  );
  decipher.setAuthTag(file.subarray(32, 48));
  const image = Buffer.concat([
    decipher.update(file.subarray(48)),
    decipher.final(),
  ]);
  const isolated = new DatabaseSync(":memory:");
  try {
    isolated.deserialize(image);
    const integrity = isolated.prepare("PRAGMA integrity_check").all();
    if (integrity.length !== 1 || integrity[0].integrity_check !== "ok")
      throw new Error();
    if (isolated.prepare("PRAGMA foreign_key_check").get()) throw new Error();
    const tables = isolated
      .prepare("SELECT name FROM sqlite_schema WHERE type='table'")
      .all();
    const names = new Set(tables.map(({ name }) => name));
    if (
      [
        "migrations",
        "users",
        "articles",
        "game_states",
        "game_reports",
        "game_audit",
      ].some((name) => !names.has(name))
    )
      throw new Error();
    console.log(
      "Backup authenticated and restored into isolated SQLite. Integrity and foreign keys verified.",
    );
  } finally {
    isolated.close();
  }
} catch {
  console.error(
    "Could not verify the backup. Check its format, original key and the Node.js version.",
  );
  process.exitCode = 1;
}
