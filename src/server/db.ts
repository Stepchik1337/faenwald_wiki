import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
export { sql };
const globalDb = globalThis as unknown as {
  codexDb?: ReturnType<typeof connect>;
};
function connect() {
  if (process.env.DATABASE_ENGINE === "pglite") {
    if (process.env.NODE_ENV === "production" && !process.env.ALLOW_LOCAL_DB)
      throw new Error("PGlite disabled in production");
    return pgliteDrizzle(new PGlite(process.env.PGLITE_PATH || ".local-db"));
  }
  return drizzle(
    new Pool({ connectionString: process.env.DATABASE_URL, max: 10 }),
  );
}
type Database = ReturnType<typeof connect>;
async function withDatabase<T>(fn: (connection: Database) => Promise<T>): Promise<T> {
  let context;
  try {
    context = getCloudflareContext();
  } catch {
    // Node.js scripts, tests and the local Next server have no Worker context.
  }
  if (!context) return fn((globalDb.codexDb ??= connect()));

  // TCP sockets belong to the Worker request that created them. A global Pool
  // can retain canceled sockets/waiters and hang subsequent requests. Give each
  // operation its own pool; a transaction keeps that pool for its whole lifetime.
  const connectionString = (context.env as { DATABASE_URL?: string }).DATABASE_URL;
  if (!connectionString) throw new Error("Cloudflare Secret DATABASE_URL is missing");
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 10_000,
    query_timeout: 20_000,
  });
  pool.on("error", () => {
    console.error("PostgreSQL: idle connection closed unexpectedly");
  });
  try {
    return await fn(drizzle(pool));
  } finally {
    await pool.end();
  }
}
export const db = {
  execute: (query: Parameters<Database["execute"]>[0]) =>
    withDatabase(async (connection) => connection.execute(query)),
};
export type Executor = Pick<typeof db, "execute">;
export async function rows<T>(
  executor: Executor,
  query: Parameters<Executor["execute"]>[0],
): Promise<T[]> {
  const result = await executor.execute(query);
  return result.rows as T[];
}
export async function transaction<T>(
  fn: (tx: Executor) => Promise<T>,
): Promise<T> {
  // Both PostgreSQL adapters implement the same transactional SQL interface.
  return withDatabase((connection) => connection.transaction(async (tx) => fn(tx), {
    isolationLevel: "repeatable read",
  }));
}
