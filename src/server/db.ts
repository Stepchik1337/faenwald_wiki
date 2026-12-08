import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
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
export const db = (globalDb.codexDb ??= connect());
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
  return db.transaction(async (tx) => fn(tx), {
    isolationLevel: "repeatable read",
  });
}
