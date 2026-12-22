import { ensureFeedbackSchema } from "./migrations/wiki-feedback";
import { ensureOrderSchema } from "./migrations/orders";
import { ensureAuditSchema } from "./migrations/audit";
import { ensureRbacSchema } from "./migrations/rbac";
import {
  createClient,
  type Client,
  type TransactionMode,
} from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export { sql };
export const now = sql`(strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')`;

export type DatabaseEnv = {
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
};

function connect(env: DatabaseEnv, worker: boolean) {
  const url = env.TURSO_DATABASE_URL?.replace(/^libsql:/, "https:");
  if (!url) throw new Error("TURSO_DATABASE_URL is missing");
  if (worker && (!url.startsWith("https:") || !env.TURSO_AUTH_TOKEN)) {
    throw new Error(
      "Cloudflare requires an HTTPS Turso URL and TURSO_AUTH_TOKEN",
    );
  }
  return createClient({ url, authToken: env.TURSO_AUTH_TOKEN });
}

const localDb = globalThis as typeof globalThis & {
  faenwaldLibsql?: Client;
  faenwaldLibsqlQueue?: Promise<unknown>;
};

let verifiedWorkerDatabase: string | undefined;

async function withClient<T>(
  fn: (client: Client) => Promise<T>,
  workerEnv?: DatabaseEnv,
): Promise<T> {
  if (workerEnv) {
    const client = connect(workerEnv, true);
    try {
      return await fn(client);
    } finally {
      client.close();
    }
  }
  let context;
  try {
    context = getCloudflareContext();
  } catch {
    // Node.js and the local Next server run outside a Worker request.
  }

  if (context) {
    // HTTP streams for interactive transactions belong to the current request.
    const env = context.env as DatabaseEnv;
    const client = connect(env, true);
    try {
      if (verifiedWorkerDatabase !== env.TURSO_DATABASE_URL) {
        await ensureRbacSchema(client);
        await ensureAuditSchema(client);
        await ensureOrderSchema(client);
        await ensureFeedbackSchema(client);
        verifiedWorkerDatabase = env.TURSO_DATABASE_URL;
      }
      return await fn(client);
    } finally {
      client.close();
    }
  }

  const client = (localDb.faenwaldLibsql ??= connect(
    {
      TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL,
      TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,
    },
    false,
  ));
  if (client.protocol !== "file") return fn(client);

  // The embedded driver calls SQLite synchronously. A queued write must never
  // block the event loop while a transaction in this process awaits its commit.
  const result = (localDb.faenwaldLibsqlQueue ?? Promise.resolve()).then(() =>
    fn(client),
  );
  localDb.faenwaldLibsqlQueue = result.catch(() => undefined);
  return result;
}

type Query = Parameters<ReturnType<typeof drizzle>["run"]>[0];
export const db = {
  execute: (query: Query) =>
    withClient(async (client) => drizzle(client).run(query)),
};
export type Executor = typeof db;

const jsonColumns = new Set([
  "report_baseline",
  "report_input",
  "report_result",
  "report_final",
  "draft",
  "published",
  "snapshot",
  "metadata",
  "colors",
  "domain",
  "vassals",
  "treasury",
  "changes",
  "roles",
  "role_labels",
  "permissions",
]);

export async function rows<T>(executor: Executor, query: Query): Promise<T[]> {
  const result = await executor.execute(query);
  return result.rows.map(
    (row) =>
      Object.fromEntries(
        result.columns.map((column) => {
          const value = row[column];
          return [
            column,
            typeof value === "string" && jsonColumns.has(column)
              ? JSON.parse(value)
              : value,
          ];
        }),
      ) as T,
  );
}

export function transaction<T>(
  fn: (tx: Executor) => Promise<T>,
  mode: TransactionMode = "write",
  workerEnv?: DatabaseEnv,
): Promise<T> {
  return withClient((client) => {
    // Drizzle's libSQL adapter calls Client.transaction() with no mode.
    // Forward it explicitly so reads can use a read-only snapshot and writes
    // reserve the SQLite write lock before reading permissions or versions.
    const scoped = new Proxy(client, {
      get(target, key) {
        if (key === "transaction") return () => target.transaction(mode);
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    return drizzle(scoped).transaction((tx) =>
      fn({ execute: async (query) => tx.run(query) }),
    );
  }, workerEnv);
}
