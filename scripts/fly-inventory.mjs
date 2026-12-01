#!/usr/bin/env node
// Lists what the Fly account holds that is not expected and exits 1 on any, with one line each: another app than the one
// fly.toml names, a machine other than one of fly.toml's size and memory, a volume other than one of fly-expected.mjs's
// size, a dedicated IPv4 address, and anything this script cannot read. Run it after every deploy and once a month.
// It only reads: `fly apps list`, and for the app `fly machines list`, `fly volumes list` and `fly ips list`, each --json.
// Not yet run against a live account: the field names it reads are in fly-inventory.compare.mjs, and a field that is
// not there makes a line, never a pass. Its first live run is the owner's, at the launch.
// Usage: node scripts/fly-inventory.mjs [repo-root]   (default: the repository this script lives in)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inventoryProblems } from "./fly-inventory.compare.mjs";
import { expectedFromToml } from "./fly-inventory.expected.mjs";

/**
 * What `fly <args> --json` printed, parsed; `{ flyFailed: <exit status> }` when fly failed (its stderr is dropped: it
 * may hold an account's detail); undefined when it printed something that is not JSON.
 */
function flyJson(args) {
  let output;
  try {
    output = execFileSync("fly", [...args, "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch (error) {
    return { flyFailed: error.status ?? null };
  }
  try {
    return JSON.parse(output);
  } catch {
    return undefined;
  }
}

/** What fly.toml must give, by the name of the expected value, as a reader of a failure line says it. */
const FROM_FLY_TOML = { app: "app's name", cpuKind: "machine's size", cpus: "machine's size", memoryMb: "machine's memory" };

const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const expected = expectedFromToml(readFileSync(path.join(root, "fly.toml"), "utf8"));
const lines = Object.entries(FROM_FLY_TOML)
  .filter(([key]) => expected[key] === undefined)
  .map(([, what]) => `fly.toml: cannot read the ${what}`);

if (lines.length === 0) {
  const inApp = ["-a", expected.app];
  lines.push(
    ...inventoryProblems(expected, {
      apps: flyJson(["apps", "list"]),
      machines: flyJson(["machines", "list", ...inApp]),
      volumes: flyJson(["volumes", "list", ...inApp]),
      ips: flyJson(["ips", "list", ...inApp]),
    }),
  );
}
for (const line of [...new Set(lines)]) process.stdout.write(`fly-inventory: ${line}\n`);
if (lines.length > 0) process.exit(1);
process.stdout.write("fly-inventory: ok\n");
