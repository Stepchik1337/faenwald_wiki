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
    if (response.ok && version && html.includes('data-release="F-12.04"')) {
      catalog = html;
      break;
    }
  } catch { /* Wait for the new Worker. */ }
  await delay(10000);
}
if (!catalog) throw new Error("F-12.04 rollout marker unavailable.");
console.log("GET /states serves F-12.04. Active Cloudflare Worker version: " + version);
if (!(await request("/")).ok) throw new Error("Homepage unavailable");
console.log("GET / returned success.");
const state = catalog.match(/href="(\/states\/[a-f0-9-]{36})"/)?.[1];
if (state) {
  if (!(await request(state)).ok) throw new Error("State page unavailable.");
  console.log("Public state page returned success.");
} else {
  console.log("No public state in catalog.");
}
for (const path of ["/login", "/register", "/states/calculator"]) {
  if (!(await request(path)).ok) throw new Error(path + " unavailable.");
  console.log("GET " + path + " returned success.");
}
const atlas = await request("/states/analytics");
if (!atlas.ok || !(await atlas.text()).includes("Мировая статистика")) {
  throw new Error("World analytics page unavailable.");
}
const api = await request("/api/analytics?metric=treasury");
const data = await api.json();
if (!api.ok || !api.headers.get("cache-control")?.includes("no-store") ||
    !Array.isArray(data.visible) || !Array.isArray(data.list) ||
    /verdictId|verdictRevision|modifier_revision|"modifiers"/.test(JSON.stringify(data))) {
  throw new Error("Public analytics policy verification failed.");
}
console.log("GET /states/analytics and GET /api/analytics passed anonymous checks.");
const missingOrder = await request("/states/00000000-0000-4000-8000-000000000001/orders/00000000-0000-4000-8000-000000000002");
if (missingOrder.status !== 404) throw new Error("Missing order did not return 404.");
console.log("GET /states/[id]/orders/[orderId] rejected an unknown order.");
for (const path of ["/manage/effects","/states/00000000-0000-4000-8000-000000000001/effects","/manage/reforms","/manage/reforms/criteria","/states/reforms"]) {
  const response = await request(path, { redirect: "manual" });
  if (response.status < 300 || response.status >= 400 ||
      new URL(response.headers.get("location") || "/", site).pathname !== "/login") {
    throw new Error(path + " did not require a session.");
  }
  console.log("GET " + path + " required a session.");
}
const rejected = await request("/api/manage/effects/economy", {
  method: "POST",
  headers: { origin: site, "content-type": "application/json" },
  body: "{}",
});
if (rejected.status !== 403 || !rejected.headers.get("cache-control")?.includes("no-store")) throw new Error("Unauthenticated reform settings mutation was not rejected.");
console.log("Modifier mutation required a session.");

const report = await request("/api/states/00000000-0000-4000-8000-000000000001/reports?turn=00000000-0000-4000-8000-000000000002");
if (report.status !== 403 || !report.headers.get("cache-control")?.includes("no-store")) throw new Error("Anonymous report context was not rejected.");
console.log("Draft modifier context required a session.");
