import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { sql, transaction } from "../src/server/db";
const email = "admin@faenwald.local",
  password = randomBytes(24).toString("base64url");
const id = randomUUID();
const digest = await hash(password, 12);
await transaction(async (tx) => {
  await tx.execute(
    sql`INSERT INTO users(id,email,name,password_hash,role) VALUES(${id},${email},'Администратор',${digest},'Administrator')`,
  );
  await tx.execute(
    sql`INSERT INTO game_user_roles VALUES(${id},'PLAYER'),(${id},'ADMIN')`,
  );
});
await writeFile(
  ".local-credentials.txt",
  `Email: ${email}\nPassword: ${password}\n`,
);
console.log(
  "Local administrator created. Credentials: .local-credentials.txt (ignored by git).",
);
process.exit(0);
