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
// Counters are shared static WebP assets, no longer bundled portrait PNGs.
const counters = resolve("public/battle-heraldry/v1");
const tokens = readdirSync(resolve(counters, "tokens/neutral")).filter((name) =>
  name.endsWith(".webp"),
);
if (tokens.length < 16 || !tokens.includes("custom_unit.webp"))
  throw Error("Incomplete heraldry");
for (const name of [
  "side-mask.png",
  "ruler.webp",
  "dismounted_horses.webp",
  ...["blue", "red", "neutral"].flatMap((side) =>
    tokens.map((t) => "tokens/" + side + "/" + t),
  ),
]) {
  const bytes = readFileSync(resolve(counters, name));
  if (
    name.endsWith(".png")
      ? bytes.toString("ascii", 1, 4) !== "PNG"
      : bytes.toString("ascii", 8, 12) !== "WEBP"
  )
    throw Error("Invalid counter: " + name);
}
for (const ext of ["js", "css", "mp3"]) {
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
