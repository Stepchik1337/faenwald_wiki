import { readdir, readFile } from "node:fs/promises";
export async function checkBattle(origin) {
  const page = await fetch(new URL("/battle", origin), {
    signal: AbortSignal.timeout(15000),
  });
  if (
    !page.ok ||
    !(await page.text()).includes('src="/battle-runtime/index.html"')
  )
    throw Error("Missing battle frame");
  for (const name of [
    "tokens/red/spearman_light",
    "tokens/blue/infantry_medium",
    "tokens/neutral/custom_unit",
    "ruler",
    "dismounted_horses",
  ]) {
    const path = "/battle-counters/" + name + ".webp";
    const response = await fetch(new URL(path, origin), {
      signal: AbortSignal.timeout(15000),
    });
    if (
      !response.ok ||
      !Buffer.from(await response.arrayBuffer()).equals(
        await readFile("public" + path),
      )
    )
      throw Error("Invalid battle counter: " + path);
  }
  const files = await readdir("public/battle-runtime");
  if (!files.includes("index.html")) throw Error("Missing local runtime");
  for (let i = 0; i < files.length; i += 5) {
    await Promise.all(
      files.slice(i, i + 5).map(async (name) => {
        const url = new URL("/battle-runtime/" + name, origin);
        const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (
          !r.ok ||
          new URL(r.url).origin !== url.origin ||
          r.headers.get("x-frame-options")?.toUpperCase() === "DENY"
        )
          throw Error("Battle file unavailable: " + name);
        if (
          !Buffer.from(await r.arrayBuffer()).equals(
            await readFile("public/battle-runtime/" + name),
          )
        )
          throw Error("Unexpected battle file: " + name);
      }),
    );
  }
  console.log("Verified /battle and " + files.length + " static files.");
}
