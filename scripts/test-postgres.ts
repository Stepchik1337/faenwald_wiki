import "dotenv/config";
import { Pool } from "pg";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
const schema = "codex_test_" + randomBytes(8).toString("hex");
if (!/^codex_test_[a-f0-9]{16}$/.test(schema))
  throw new Error("Invalid test schema");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
await pool.query(`CREATE SCHEMA "${schema}"`);
try {
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.set("options", `-csearch_path=${schema},public`);
  const result = spawnSync(
    process.execPath,
    ["node_modules/vitest/vitest.mjs", "run", "tests/integration.test.ts"],
    {
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        DATABASE_URL: url.href,
        DATABASE_ENGINE: "postgres",
        TEST_DATABASE_ENGINE: "postgres",
      },
    },
  );
  process.exitCode = result.status || 0;
  if (result.error) throw result.error;
} finally {
  await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
  await pool.end();
}
