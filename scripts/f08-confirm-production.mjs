import { randomBytes } from "node:crypto";
import { createClient } from "@libsql/client";

const site = "https://faenwald-wiki.stepadmitriev18.workers.dev";
let client;
try {
  const url = new URL(process.env.TURSO_DATABASE_URL.replace(/^libsql:/, "https:"));
  if (url.protocol !== "https:" || !url.hostname.endsWith(".turso.io") || !process.env.TURSO_AUTH_TOKEN) {
    throw new Error("Missing Turso configuration.");
  }
  client = createClient({ url: url.href, authToken: process.env.TURSO_AUTH_TOKEN });
  const login = "f08probe_" + randomBytes(9).toString("hex");
  const lookup = () => client.execute({
    sql: "SELECT count FROM login_attempts WHERE key=? AND expires_at > strftime('%Y-%m-%dT%H:%M:%f','now')",
    args: ["login-id:" + login],
  });
  const signal = () => AbortSignal.timeout(15000);
  const csrfResponse = await fetch(site + "/api/auth/csrf", { signal: signal(), redirect: "error" });
  const { csrfToken } = await csrfResponse.json();
  const cookie = csrfResponse.headers.getSetCookie().map((entry) => entry.split(";")[0]).join("; ");
  if (!csrfResponse.ok || !csrfToken || !cookie || (await lookup()).rows.length) {
    throw new Error("Sign-in probe precondition failed.");
  }
  const callback = await fetch(site + "/api/auth/callback/credentials", {
    method: "POST",
    headers: { cookie, origin: site, "x-auth-return-redirect": "1" },
    body: new URLSearchParams({ login, password: randomBytes(24).toString("hex"), csrfToken, callbackUrl: site, json: "true" }),
    signal: signal(),
    redirect: "manual",
  });
  if (callback.status >= 500) throw new Error("Authentication endpoint failed.");
  for (let attempt = 0; attempt < 8; attempt++) {
    if ((await lookup()).rows.length) {
      console.log("The GitHub Turso connection is used by the production Worker.");
      process.exitCode = 0;
      break;
    }
    process.exitCode = 1;
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  if (process.exitCode) console.error("Production sign-in marker did not reach the GitHub Actions Turso database.");
} catch {
  console.error("Could not verify the production site and Turso database identity.");
  process.exitCode = 1;
} finally {
  client?.close();
}
