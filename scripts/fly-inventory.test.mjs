// Tests for fly-inventory.mjs: what it expects (read from fly.toml and the volume's one size) and the command itself,
// run against a stub `fly` that prints fixture JSON and records its arguments. Nothing here reaches Fly or the network.
// Run with: node --test scripts/fly-inventory.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { expectedFromToml } from "./fly-inventory.expected.mjs";
import { VOLUME_GB } from "./fly-expected.mjs";
import { repo } from "./check-plugin.fixture.mjs";

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

const FLY_TOML = readFileSync(path.join(repo, "fly.toml"), "utf8");

test("the expected values come from fly.toml and the volume's one size", () =>
  assert.deepEqual(expectedFromToml(FLY_TOML), { app: "teamusage", cpuKind: "shared", cpus: 1, memoryMb: 512, volumeGb: VOLUME_GB }));

test("a memory written in gigabytes is read as megabytes", () =>
  assert.equal(expectedFromToml(FLY_TOML.replace('memory = "512mb"', 'memory = "2gb"')).memoryMb, 2048));

test("the app's name is the one fly.toml names", () =>
  assert.equal(expectedFromToml(FLY_TOML.replace('app = "teamusage"', 'app = "another"')).app, "another"));

test("a size written as another kind of machine", () => {
  const expected = expectedFromToml(FLY_TOML.replace("shared-cpu-1x", "performance-cpu-4x"));
  assert.deepEqual([expected.cpuKind, expected.cpus], ["performance", 4]);
});

test("a fly.toml without a machine size gives no expected size", () => {
  const expected = expectedFromToml(FLY_TOML.replace(/size = "shared-cpu-1x"\n/, ""));
  assert.equal(expected.cpuKind, undefined);
  assert.equal(expected.cpus, undefined);
});

test("a memory in a form nobody writes gives no expected memory", () =>
  assert.equal(expectedFromToml(FLY_TOML.replace('memory = "512mb"', 'memory = "lots"')).memoryMb, undefined));

const GOOD = {
  "apps list --json": [{ Name: "teamusage" }],
  "machines list -a teamusage --json": [{ id: "m1", config: { guest: { cpu_kind: "shared", cpus: 1, memory_mb: 512 } } }],
  "volumes list -a teamusage --json": [{ id: "v1", size_gb: 1 }],
  "ips list -a teamusage --json": [{ Address: "203.0.113.1", Type: "shared_v4" }, { Address: "2001:db8::1", Type: "v6" }],
};

/** A repository root holding fly.toml and a stub `fly` that prints `answers` (a command's arguments to its JSON, or to raw text). */
function fixture(answers, { flyToml = FLY_TOML } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "fly-inventory-"));
  temps.push(dir);
  writeFileSync(path.join(dir, "fly.toml"), flyToml);
  writeFileSync(path.join(dir, "answers.json"), JSON.stringify(answers));
  writeFileSync(
    path.join(dir, "fly"),
    `#!/bin/sh
echo "$*" >> "${dir}/calls.log"
node -e 'const a = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))[process.argv[2]];
if (a === undefined) process.exit(1);
process.stdout.write(typeof a === "string" ? a : JSON.stringify(a));' "${dir}/answers.json" "$*"
`,
  );
  chmodSync(path.join(dir, "fly"), 0o755);
  return dir;
}

function run(dir) {
  const result = spawnSync("node", [path.join(repo, "scripts/fly-inventory.mjs"), dir], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
  });
  const log = path.join(dir, "calls.log");
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, calls: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [] };
}

test("an account that holds what is expected prints ok and exits 0", () => {
  const result = run(fixture(GOOD));
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout, "fly-inventory: ok\n");
});

test("it runs only the four read-only listing commands, each asking for JSON", () => {
  const result = run(fixture(GOOD));
  assert.deepEqual(result.calls.sort(), Object.keys(GOOD).sort());
});

test("a second app prints its line and exits 1", () => {
  const result = run(fixture({ ...GOOD, "apps list --json": [{ Name: "teamusage" }, { Name: "teamusage-rehearsal" }] }));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, 'fly-inventory: unexpected app "teamusage-rehearsal"\n');
});

test("a volume of another size prints its line and exits 1", () => {
  const result = run(fixture({ ...GOOD, "volumes list -a teamusage --json": [{ id: "v1", size_gb: 3 }] }));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "fly-inventory: volume v1 is 3 GB; it must be 1 GB\n");
});

test("a command that fails is a line of its own, with its exit status, never a pass", () => {
  const { "machines list -a teamusage --json": _omitted, ...rest } = GOOD;
  const result = run(fixture(rest));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "fly-inventory: fly failed with exit status 1 when it listed the machines\n");
});

test("an answer that is not JSON is a line of its own, never a pass", () => {
  const result = run(fixture({ ...GOOD, "ips list -a teamusage --json": "not json" }));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "fly-inventory: could not read the list of addresses\n");
});

test("a fly.toml without an app name stops before it calls fly", () => {
  const dir = fixture(GOOD, { flyToml: FLY_TOML.replace('app = "teamusage"\n', "") });
  const result = run(dir);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "fly-inventory: fly.toml: cannot read the app's name\n");
  assert.deepEqual(result.calls, []);
});

test("given no root it reads the fly.toml of the repository it lives in", () => {
  const dir = fixture(GOOD);
  const result = spawnSync("node", [path.join(repo, "scripts/fly-inventory.mjs")], { encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout, "fly-inventory: ok\n");
});
