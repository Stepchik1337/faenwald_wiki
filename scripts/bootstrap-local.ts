/** One-time local setup against the explicitly configured PostgreSQL cluster. */
import { writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
const home = process.env.FAENWALD_PG_HOME;
if (!home)
  throw new Error(
    "Set FAENWALD_PG_HOME to the initialized ASCII PostgreSQL directory",
  );
const password = randomBytes(24).toString("base64url");
const pool = new Pool({
  connectionString: "postgresql://faenwald@127.0.0.1:55432/postgres",
});
// Generated password is restricted to base64url; PostgreSQL ALTER ROLE does not accept bind parameters.
await pool.query(`ALTER ROLE faenwald PASSWORD '${password}'`);
await pool.query("CREATE DATABASE faenwald");
await pool.end();
await writeFile(
  `${home}/data/pg_hba.conf`,
  "host all all 127.0.0.1/32 scram-sha-256\nhost all all ::1/128 scram-sha-256\n",
);
await writeFile(
  ".env",
  `DATABASE_URL=postgresql://faenwald:${password}@127.0.0.1:55432/faenwald\nNEXTAUTH_URL=http://localhost:3000\nNEXTAUTH_SECRET=${randomBytes(48).toString("base64url")}\n`,
);
await writeFile(
  ".local-postgres.json",
  JSON.stringify({ home, port: 55432 }, null, 2),
);
console.log(
  "Local environment configured. Secrets were saved only in ignored .env.",
);
