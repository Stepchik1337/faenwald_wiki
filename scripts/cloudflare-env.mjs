import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// OpenNext copies local .env files into its output. Private runtime values must
// come from Cloudflare bindings/Secrets, never from a developer's machine.
const output = path.resolve(".open-next");
const envBundle = path.join(output, "cloudflare/next-env.mjs");
const source = await readFile(envBundle, "utf8");
const publicValues = {};
for (const mode of ["production", "development", "test"]) {
  const match = source.match(new RegExp(`export const ${mode} = (.*);`));
  if (!match) throw new Error(`Unknown OpenNext environment format: ${mode}`);
  publicValues[mode] = Object.fromEntries(
    Object.entries(JSON.parse(match[1])).filter(([key]) => key.startsWith("NEXT_PUBLIC_")),
  );
}
await writeFile(envBundle, Object.entries(publicValues)
  .map(([mode, values]) => `export const ${mode} = ${JSON.stringify(values)};\n`).join(""));

async function clearPrivateEnvFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await clearPrivateEnvFiles(file);
    else if (entry.name === ".env" || entry.name.startsWith(".env.")) {
      // These are generated copies only; source .env files remain untouched.
      await writeFile(file, "# Runtime values are supplied by Cloudflare Secrets.\n");
    }
  }
}
await clearPrivateEnvFiles(output);
console.log("Cloudflare output: private .env values excluded; runtime Secrets required.");
