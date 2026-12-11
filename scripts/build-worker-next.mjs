import { spawnSync } from "node:child_process";

const result = spawnSync(
  process.execPath,
  ["node_modules/next/dist/bin/next", "build", "--webpack"],
  {
    stdio: "inherit",
    env: { ...process.env, FAENWALD_WORKER_BUILD: "1" },
  },
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
