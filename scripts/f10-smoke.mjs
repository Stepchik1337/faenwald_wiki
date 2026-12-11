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
    if (response.ok && version && html.includes('data-schema="009_administration_office.sql"')) {
      catalog = html;
      break;
    }
  } catch { /* Wait for the new Worker. */ }
  await delay(10000);
}
if (!catalog) throw new Error("F-10 rollout marker unavailable.");
console.log("GET /states serves F-10. Active Cloudflare Worker version: " + version);
if (!(await request("/")).ok) throw new Error("Homepage unavailable");
console.log("GET / returned success.");
const state = catalog.match(/href="(\/states\/[a-f0-9-]{36})"/)?.[1];
if (state) {
  if (!(await request(state)).ok) throw new Error("State page unavailable.");
  console.log("Public state page returned success.");
} else {
  console.log("No public state in catalog.");
}
for (const path of ["/manage", "/manage/states", "/manage/reports", "/manage/audit", "/manage/review/00000000-0000-4000-8000-000000000001"]) {
  const response = await request(path, { redirect: "manual" });
  if (response.status < 300 || response.status >= 400 ||
      new URL(response.headers.get("location") || "/", site).pathname !== "/login") {
    throw new Error(path + " did not require a session.");
  }
  console.log("GET " + path + " required a session.");
}
const rejected = await request("/api/manage/review/00000000-0000-4000-8000-000000000001", {
  method: "POST",
  headers: { origin: site, "content-type": "application/json" },
  body: "{}",
});
if (rejected.status !== 403) throw new Error("Unauthenticated report mutation was not rejected.");
console.log("POST /api/manage/review/[id] rejected anonymous access.");
