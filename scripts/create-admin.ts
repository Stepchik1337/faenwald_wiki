import "dotenv/config";
import { hash } from "bcryptjs";
import { randomUUID } from "node:crypto";
import { db, sql, transaction } from "../src/server/db";
const email = process.env.ADMIN_EMAIL?.toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email?.includes("@") || !password || password.length < 14)
  throw new Error(
    "Set ADMIN_EMAIL and ADMIN_PASSWORD (minimum 14 characters).",
  );
const hashed = await hash(password, 12);
if (process.argv.includes("--reset-password")) {
  await db.execute(
    sql`UPDATE users SET password_hash=${hashed} WHERE email=${email}`,
  );
  console.log("Password reset");
} else {
  const id = randomUUID();
  await transaction(async (tx) => {
    await tx.execute(
      sql`INSERT INTO users(id,email,name,password_hash,role) VALUES(${id},${email},${process.env.ADMIN_NAME || "Администратор"},${hashed},'Administrator')`,
    );
    await tx.execute(
      sql`INSERT INTO game_user_roles VALUES(${id},'PLAYER'),(${id},'ADMIN')`,
    );
  });
  console.log("Administrator created");
}
process.exit(0);
