import { setTimeout as delay } from "node:timers/promises";

const site = "https://faenwald-wiki.stepadmitriev18.workers.dev";
const request = (path, options) => fetch(site + path, { signal: AbortSignal.timeout(12000), ...options });
let catalog;
let version;
for (let attempt = 0; attempt < 36; attempt++) {
  try {
    const response = await request("/states?release-check=" + Date.now());
    const html = await response.text();
    version = response.headers.get("x-faenwald-worker-version");
    if (response.ok && version && html.includes('data-schema="008_game_reports.sql"')) {
      catalog = html;
      break;
    }
  } catch { /* Wait for the new Worker. */ }
  await delay(10000);
}
if (!catalog) throw new Error("F-09 rollout marker unavailable.");
console.log("GET /states serves F-09. Active Cloudflare Worker version: " + version);
if (!(await request("/")).ok) throw new Error("Homepage unavailable");
console.log("GET / returned success.");
const state = catalog.match(/href="(\/states\/[a-f0-9-]{36})"/)?.[1];
if (state) {
  if (!(await request(state)).ok) throw new Error("State page unavailable.");
  console.log("Public state page returned success.");
} else {
  console.log("No public state in catalog.");
}
const management = await request("/manage/reports", { redirect: "manual" });
if (management.status < 300 || management.status >= 400 ||
    new URL(management.headers.get("location") || "/", site).pathname !== "/login") {
  throw new Error("Reporting office did not require a session.");
}
console.log("GET /manage/reports required a session.");
const rejected = await request("/api/states/00000000-0000-4000-8000-000000000001/reports", {
  method: "POST",
  headers: { origin: site, "content-type": "application/json" },
  body: "{}",
});
if (rejected.status !== 403) throw new Error("Unauthenticated report mutation was not rejected.");
console.log("POST /api/states/[id]/reports rejected anonymous access.");
