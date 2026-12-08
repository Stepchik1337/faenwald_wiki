import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { db, sql } from "../src/server/db";
const email = "admin@faenwald.local",
  password = randomBytes(24).toString("base64url");
await db.execute(
  sql`INSERT INTO users(id,email,name,password_hash,role) VALUES(${randomUUID()},${email},'Администратор',${await hash(password, 12)},'Administrator')`,
);
await writeFile(
  ".local-credentials.txt",
  `Email: ${email}\nPassword: ${password}\n`,
);
console.log(
  "Local administrator created. Credentials: .local-credentials.txt (ignored by git).",
);
process.exit(0);
