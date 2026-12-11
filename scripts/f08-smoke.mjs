import { setTimeout as delay } from "node:timers/promises";

const site = "https://faenwald-wiki.stepadmitriev18.workers.dev";
const marker = 'data-schema="007_game_turns.sql"';
const neutral = "Игровая кампания ещё не началась";
const stateLink = /href="(\/states\/[a-f0-9-]{36})"/;
const request = (path, options) => fetch(site + path, { signal: AbortSignal.timeout(12000), ...options });

async function publicSmoke() {
  let catalog;
  let version;
  for (let attempt = 0; attempt < 36; attempt++) {
    try {
      const result = await request("/states?release-check=" + Date.now());
      const html = await result.text();
      version = result.headers.get("x-faenwald-worker-version");
      if (result.ok && html.includes(marker) && html.includes(neutral) && version) {
        catalog = html;
        break;
      }
    } catch { /* Wait for the Cloudflare rollout. */ }
    await delay(10000);
  }
  if (!catalog) throw new Error("F-08 rollout marker unavailable.");
  console.log("GET /states serves F-08 with the neutral calendar.");
  console.log("Active Cloudflare Worker version: " + version);
  if (!(await request("/")).ok) throw new Error("The homepage failed.");
  console.log("GET / returned success.");
  const match = catalog.match(stateLink);
  if (match) {
    const response = await request(match[1]);
    if (!response.ok || !(await response.text()).includes(neutral)) throw new Error("State page failed.");
    console.log("GET " + match[1] + " showed the neutral calendar.");
  } else {
    console.log("No public state in the catalog.");
  }
  for (const route of ["/manage", "/manage/turns"]) {
    const response = await request(route, { redirect: "manual" });
    if (response.status < 300 || response.status >= 400 ||
        new URL(response.headers.get("location") || "/", site).pathname !== "/login") {
      throw new Error(route + " did not require a session.");
    }
    console.log("GET " + route + " required a session.");
  }
  const rejected = await request("/api/manage/turns", {
    method: "POST",
    headers: { origin: site, "content-type": "application/json" },
    body: "{}",
  });
  if (rejected.status !== 403) throw new Error("Unauthenticated mutation was not rejected.");
  console.log("POST /api/manage/turns denied unauthenticated access.");
}

async function authenticatedSmoke() {
  const cookies = new Map();
  const sessionRequest = async (path, options) => {
    const response = await request(path, {
      ...options,
      redirect: "manual",
      headers: { ...options?.headers, cookie: [...cookies.values()].join("; ") },
    });
    for (const entry of response.headers.getSetCookie()) {
      const pair = entry.split(";")[0];
      cookies.set(pair.split("=")[0], pair);
    }
    return response;
  };
  const csrf = await sessionRequest("/api/auth/csrf");
  if (!csrf.ok) throw new Error("Could not begin the read-only authenticated smoke.");
  const { csrfToken } = await csrf.json();
  await sessionRequest("/api/auth/callback/credentials", {
    method: "POST",
    headers: { origin: site, "x-auth-return-redirect": "1" },
    body: new URLSearchParams({ csrfToken, login: process.env.LOGIN, password: process.env.PASSWORD, callbackUrl: site, json: "true" }),
  });
  const turns = await sessionRequest("/manage/turns");
  if (!turns.ok || !(await turns.text()).includes(neutral)) throw new Error("Authenticated turn office was unavailable.");
  console.log("GET /manage/turns showed the neutral calendar to the test account.");
  const manage = await sessionRequest("/manage");
  if (!manage.ok) throw new Error("Management page was unavailable.");
  const match = (await manage.text()).match(/href="(\/manage\?state=[a-f0-9-]{36}#[^"]+)"/);
  if (match) {
    const panel = await sessionRequest(match[1]);
    if (!panel.ok || !(await panel.text()).includes(neutral)) throw new Error("State management panel failed.");
    console.log("GET /manage?state=… showed the neutral calendar.");
  } else {
    console.log("No state management link visible to the test account.");
  }
}

try {
  if (process.argv[2] === "authenticated") await authenticatedSmoke();
  else await publicSmoke();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Smoke failed.");
  process.exitCode = 1;
}
