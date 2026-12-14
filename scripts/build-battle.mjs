import { execFileSync } from "node:child_process";
import { cpSync, readdirSync, statSync, rmSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const cwd = resolve("vendor/faenwald-battle");
const runtime = resolve("public/battle-runtime");
const dist = resolve(cwd, "packages/faenwald-battle-prototyp-v2/dist");
function yarn(...args) {
  execFileSync(process.execPath, [".yarn/releases/yarn-4.1.1.cjs", ...args], {
    cwd,
    stdio: "inherit",
    env: {
      ...process.env,
      YARN_NPM_REGISTRY_SERVER: "https://registry.npmjs.org",
    },
  });
}
yarn("install", "--immutable");
if (process.argv.includes("--check")) yarn("typecheck");
yarn("build");
const files = readdirSync(dist);
const html = readFileSync(resolve(dist, "index.html"), "utf8");
for (const ext of ["js", "css", "mp3", "png"]) {
  const assets = files.filter((name) => name.endsWith("." + ext));
  if (
    !assets.length ||
    (["js", "css"].includes(ext) &&
      !assets.every((name) => html.includes('"' + name + '"') || (ext==="js" && /^ai-worker\.[a-f0-9]+\.js$/.test(name))))
  )
    throw Error("Invalid battle assets: " + ext);
}
if (files.some((f) => statSync(resolve(dist, f)).size > 25 * 1024 * 1024))
  throw Error("Battle asset exceeds 25 MiB");
rmSync(runtime, { recursive: true, force: true });
cpSync(dist, runtime, { recursive: true });
console.log("Battle runtime ready:", files.length, "files");
