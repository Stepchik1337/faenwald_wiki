import "dotenv/config";
import { bootstrapOrdinary } from "../src/server/game-admin";

const handle = process.env.ORDINARY_LOGIN?.trim().toLowerCase();
if (!handle)
  throw new Error("Задайте ORDINARY_LOGIN с логином существующего аккаунта.");
await bootstrapOrdinary(handle);
console.log("Первый ординарий назначен.");
process.exit(0);
