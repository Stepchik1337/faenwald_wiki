import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
const { home, port } = JSON.parse(
  await readFile(".local-postgres.json", "utf8"),
) as { home: string; port: number };
const action = process.argv[2];
if (!["start", "stop", "reload", "status"].includes(action))
  throw new Error("Use start, stop, reload or status");
const args = ["-D", path.join(home, "data")];
if (action === "start")
  args.push(
    "-l",
    path.join(home, "postgres.log"),
    "-o",
    `-p ${port} -h 127.0.0.1`,
  );
args.push(action);
try {
  execFileSync(
    path.join(
      home,
      "native",
      "bin",
      process.platform === "win32" ? "pg_ctl.exe" : "pg_ctl",
    ),
    args,
    { stdio: "inherit", windowsHide: true },
  );
} catch {
  process.exitCode = 1;
}
