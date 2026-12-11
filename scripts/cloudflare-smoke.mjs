import { setTimeout as delay } from "node:timers/promises";

const url = new URL(
  "/states",
  "https://faenwald-wiki.stepadmitriev18.workers.dev",
);
const marker = 'data-schema="010_world_analytics.sql"';
const attempts = 24;

for (let attempt = 1; attempt <= attempts; attempt++) {
  url.searchParams.set("release-check", String(Date.now()));
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const version = response.headers.get("x-faenwald-worker-version");
    if (response.ok && version && (await response.text()).includes(marker)) {
      console.log(
        "Production /states is serving F-11 with Turso migration 010 applied.",
      );
      console.log("Active Worker version: " + version);
      process.exitCode = 0;
      break;
    }
    console.log(
      `Production smoke attempt ${attempt}: HTTP ${response.status}, release marker absent.`,
    );
  } catch {
    console.log(`Production smoke attempt ${attempt}: request failed.`);
  }
  process.exitCode = 1;
  if (attempt < attempts) await delay(5_000);
}
