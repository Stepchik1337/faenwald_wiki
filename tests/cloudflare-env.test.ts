import { afterEach, expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const script = path.resolve("scripts/cloudflare-env.mjs");
const directories: string[] = [];
function fixture(source: string) {
  const root = mkdtempSync(path.join(tmpdir(), "faenwald-env-"));
  directories.push(root);
  mkdirSync(path.join(root, ".open-next/cloudflare"), { recursive: true });
  writeFileSync(path.join(root, ".open-next/cloudflare/next-env.mjs"), source);
  return root;
}
afterEach(() => {
  for (const root of directories.splice(0)) {
    if (path.dirname(root) !== path.resolve(tmpdir())) throw new Error("Invalid test directory");
    rmSync(root, { recursive: true, force: true });
  }
});

test("Cloudflare output excludes private variables while preserving public values and source env", () => {
  const source = ["production", "development", "test"].map(mode =>
    `export const ${mode} = ${JSON.stringify({ TURSO_DATABASE_URL: "private-db", TURSO_AUTH_TOKEN: "private-token", NEXTAUTH_SECRET: "private-session", NEXT_PUBLIC_LABEL: "Вики" })};\n`,
  ).join("");
  const root = fixture(source);
  writeFileSync(path.join(root, ".env"), "NEXTAUTH_SECRET=source-kept\n");
  mkdirSync(path.join(root, ".open-next/server-functions/default"), { recursive: true });
  const copied = path.join(root, ".open-next/server-functions/default/.env");
  writeFileSync(copied, "NEXTAUTH_SECRET=private-copy\n");
  execFileSync(process.execPath, [script], { cwd: root });
  const output = readFileSync(path.join(root, ".open-next/cloudflare/next-env.mjs"), "utf8");
  expect(output).not.toContain("private-");
  expect(output).not.toContain("NEXTAUTH_SECRET");
  expect(output).toContain('"NEXT_PUBLIC_LABEL":"Вики"');
  expect(readFileSync(copied, "utf8")).not.toContain("private-copy");
  expect(readFileSync(path.join(root, ".env"), "utf8")).toContain("source-kept");
  execFileSync(process.execPath, [script], { cwd: root });
  expect(readFileSync(path.join(root, ".open-next/cloudflare/next-env.mjs"), "utf8")).toBe(output);
});

test("unexpected OpenNext environment format stops publication preparation", () => {
  const root = fixture("export const production = {};\n");
  expect(() => execFileSync(process.execPath, [script], { cwd: root, stdio: "pipe" })).toThrow();
});
