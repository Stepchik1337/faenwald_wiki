import { setTimeout as delay } from "node:timers/promises";

const url = new URL(
  "/states",
  "https://faenwald-wiki.stepadmitriev18.workers.dev",
);
const marker = 'data-schema="008_game_reports.sql"';

for (let attempt = 1; attempt <= 8; attempt++) {
  url.searchParams.set("release-check", String(Date.now()));
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (response.ok && (await response.text()).includes(marker)) {
      console.log(
        "Production /states is serving F-09 with Turso migration 008 applied.",
      );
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
  if (attempt < 8) await delay(5_000);
}
