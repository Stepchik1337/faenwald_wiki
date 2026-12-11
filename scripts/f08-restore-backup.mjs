import { createDecipheriv, scryptSync } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const [, , source, target] = process.argv;
const token = process.env.TURSO_AUTH_TOKEN;
if (!source || !target || !token) {
  console.error("Set the original TURSO_AUTH_TOKEN in the environment and pass input and output filenames.");
  process.exit(1);
}
try {
  const blob = await readFile(source);
  if (blob.length < 48 || blob.subarray(0, 4).toString() !== "FWB1") throw new Error();
  const cipher = createDecipheriv("aes-256-gcm", scryptSync(token, blob.subarray(4, 20), 32), blob.subarray(20, 32));
  cipher.setAuthTag(blob.subarray(32, 48));
  const snapshot = Buffer.concat([cipher.update(blob.subarray(48)), cipher.final()]);
  await writeFile(target, snapshot, { mode: 0o600, flag: "wx" });
} catch {
  console.error("Backup decryption failed or the output already exists.");
  process.exitCode = 1;
}
