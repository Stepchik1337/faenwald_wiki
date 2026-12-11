import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

try {
  const url = new URL(process.env.TURSO_DATABASE_URL.replace(/^libsql:/, "https:"));
  if (url.protocol !== "https:" || !url.hostname.endsWith(".turso.io")) throw new Error();
  const token = process.env.TURSO_AUTH_TOKEN;
  const response = await fetch(new URL("/dump", url), {
    headers: { authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(120000),
  });
  const dir = process.env.RUNNER_TEMP;
  const dumpFile = join(dir, "f08-production.sql");
  if (!response.ok || !response.body) {
    console.error(`Turso dump HTTP status: ${response.status}.`);
    throw new Error();
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(dumpFile, { mode: 0o600 }));
  const dump = await readFile(dumpFile);
  console.log("Turso dump downloaded.");
  let stage = "restore";
  try {
    const restored = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
    restored.exec(dump.toString("utf8"));
    restored.exec("PRAGMA foreign_keys=ON");
    stage = "integrity";
    if (restored.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw new Error();
    if (restored.prepare("PRAGMA foreign_key_check").get()) throw new Error();
    stage = "existing data";
    for (const table of ["users", "game_roles", "game_user_permissions", "articles", "game_states", "game_state_economies", "game_audit"]) {
      restored.prepare(`SELECT count(*) FROM ${table}`).get();
    }
    restored.close();
  } catch {
    console.error(`Backup validation failed at stage: ${stage}.`);
    throw new Error();
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", scryptSync(token, salt, 32), iv);
  const encrypted = Buffer.concat([cipher.update(dump), cipher.final()]);
  await writeFile(join(dir, "faenwald-turso-before-f08.bin"),
    Buffer.concat([Buffer.from("FWB1"), salt, iv, cipher.getAuthTag(), encrypted]), { mode: 0o600 });
  console.log("Backup restored, checked, and encrypted.");
} catch {
  console.error("Could not verify an encrypted production backup.");
  process.exitCode = 1;
}
