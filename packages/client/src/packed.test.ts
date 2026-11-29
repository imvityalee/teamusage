import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// What `npm publish` would ship: the package as `pnpm build` leaves it. Nothing here builds: `--ignore-scripts` keeps
// `npm pack` from running the client's `prepack`, which would rebuild `dist` under the test files that run it.

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = path.join(clientDir, "dist", "cli.js");

/**
 * Every `https://` text in the bundle, and where it comes from. None is a teamusage server's address: the hosted
 * server's address is written into the client by a later change, and this list is what that change adds to.
 */
const BUNDLE_ADDRESSES = [
  // codex-account.ts: the key under which Codex's login token carries the plan; it is read, never requested.
  "https://api.openai.com/auth",
  // config.ts: the example in the message about a server address that cannot be used; a text, never requested.
  "https://host[:port][/path]",
];

const httpsAddresses = (text: string): string[] => [...new Set(text.match(/https:\/\/[^"'`\s)]+/g) ?? [])].sort();

test("the package lists package.json, README.md, LICENSE and files under dist/ only", () => {
  const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: clientDir, encoding: "utf8" });
  const files = (JSON.parse(out) as { files: { path: string }[] }[])[0]!.files.map((f) => f.path);
  expect(files).toEqual(expect.arrayContaining(["package.json", "README.md", "LICENSE", "dist/cli.js"]));
  expect(files.filter((f) => !["package.json", "README.md", "LICENSE"].includes(f) && !f.startsWith("dist/"))).toEqual([]);
});

test("the built command answers --help with the dashboard command among its commands", () => {
  const help = execFileSync(process.execPath, [bundle, "--help"], { cwd: clientDir, encoding: "utf8" });
  expect(help).toContain("dashboard [--print]");
});

test("the bundle holds no https address but the ones listed, so no server's address is baked in", () => {
  expect(httpsAddresses(readFileSync(bundle, "utf8"))).toEqual([...BUNDLE_ADDRESSES].sort());
});
