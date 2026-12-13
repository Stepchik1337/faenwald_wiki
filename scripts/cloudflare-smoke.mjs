import { checkBattle } from "./check-battle.mjs";
import { setTimeout as delay } from "node:timers/promises";

const url = new URL(
  "/states",
  "https://faenwald-wiki.stepadmitriev18.workers.dev",
);
const marker = 'data-release="UX-05.2"';
const attempts = 24;

for (let attempt = 1; attempt <= attempts; attempt++) {
  url.searchParams.set("release-check", String(Date.now()));
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const version = response.headers.get("x-faenwald-worker-version");
    const html = await response.text();
    if (
      response.ok &&
      version &&
      html.includes(marker) &&
      html.includes('aria-label="FAENWALD WPG"')
    ) {
      const home = await fetch(new URL("/", url), {
        signal: AbortSignal.timeout(10000),
      });
      if (
        !home.ok ||
        !(await home.text()).includes('data-selection="featured"')
      )
        throw new Error("Missing homepage selection");
      const search = await fetch(
        new URL("/api/platform-search?q=экономика", url),
        { signal: AbortSignal.timeout(10000) },
      );
      if (
        !search.ok ||
        !(await search.json()).results.some(
          (item) => item.href === "/states/calculator",
        )
      )
        throw new Error("Missing public calculator");
      for (const path of ["/manage", "/admin", "/profile", "/states/new"]) {
        const response = await fetch(new URL(path, url), {
          redirect: "manual",
          signal: AbortSignal.timeout(10_000),
        });
        if (
          response.status < 300 ||
          response.status >= 400 ||
          new URL(response.headers.get("location") || "/", url).pathname !==
            "/login"
        )
          throw new Error(
            path + " did not redirect anonymous requests to login.",
          );
      }
      console.log(
        "Production management, profile and creation pages require authentication.",
      );
      console.log("Production /states is serving UX-05.2.");
      console.log("Active Worker version: " + version);
      await checkBattle(url);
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
