// Tests for the comparison of fly-inventory.mjs: what the Fly account holds against what fly.toml and the volume's
// size name, on fixture JSON in the shape `fly <command> --json` is expected to print. A field the comparison needs and
// does not find is a failure of its own. Run with: node --test scripts/fly-inventory.compare.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { inventoryProblems } from "./fly-inventory.compare.mjs";

const EXPECTED = { app: "teamusage", cpuKind: "shared", cpus: 1, memoryMb: 512, volumeGb: 1 };
const machine = (over = {}) => ({ id: "m1", config: { guest: { cpu_kind: "shared", cpus: 1, memory_mb: 512, ...over } } });
const FOUND = {
  apps: [{ Name: "teamusage" }],
  machines: [machine()],
  volumes: [{ id: "v1", size_gb: 1 }],
  ips: [
    { Address: "203.0.113.1", Type: "shared_v4" },
    { Address: "2001:db8::1", Type: "v6" },
  ],
};

/** The problems of EXPECTED against FOUND with the lists named in `over` replaced. */
const problems = (over) => inventoryProblems(EXPECTED, { ...FOUND, ...over });

function expectLine(lines, pattern) {
  assert.ok(lines.some((l) => pattern.test(l)), `no line matched ${pattern}:\n${lines.join("\n")}`);
}

test("one app, one machine of the size, one volume of 1 GB, a shared IPv4 and an IPv6: nothing to say", () =>
  assert.deepEqual(problems({}), []));

test("another app in the account", () =>
  expectLine(problems({ apps: [{ Name: "teamusage" }, { Name: "teamusage-rehearsal" }] }), /^unexpected app "teamusage-rehearsal"$/));

test("the app fly.toml names is not in the account", () =>
  expectLine(problems({ apps: [{ Name: "other" }] }), /^the app "teamusage" is not in the account$/));

test("an app whose name cannot be read", () => expectLine(problems({ apps: [{ Name: "teamusage" }, {}] }), /^could not read the name of an app$/));

test("a list of apps that is not a list", () => expectLine(problems({ apps: undefined }), /^could not read the list of apps$/));

test("a second machine", () =>
  expectLine(problems({ machines: [machine(), { ...machine(), id: "m2" }] }), /^expected 1 machine, found 2$/));

test("no machine", () => expectLine(problems({ machines: [] }), /^expected 1 machine, found 0$/));

test("a machine with more memory", () =>
  expectLine(problems({ machines: [machine({ memory_mb: 1024 })] }), /^machine m1 is shared-cpu-1x with 1024 MB; fly\.toml names shared-cpu-1x with 512 MB$/));

test("a machine with more cpus", () =>
  expectLine(problems({ machines: [machine({ cpus: 2 })] }), /^machine m1 is shared-cpu-2x with 512 MB; fly\.toml names shared-cpu-1x with 512 MB$/));

test("a performance machine", () =>
  expectLine(problems({ machines: [machine({ cpu_kind: "performance" })] }), /^machine m1 is performance-cpu-1x with 512 MB; fly\.toml/));

test("a machine without a memory figure", () =>
  expectLine(problems({ machines: [machine({ memory_mb: undefined })] }), /^could not read the size of machine m1$/));

test("a machine without a guest", () =>
  expectLine(problems({ machines: [{ id: "m1", config: {} }] }), /^could not read the size of machine m1$/));

test("a machine without an id is named by its place in the list", () =>
  expectLine(problems({ machines: [{ config: { guest: { cpu_kind: "shared", cpus: 1, memory_mb: 1024 } } }] }), /^machine #1 is shared-cpu-1x with 1024 MB;/));

test("a list of machines that is not a list", () => expectLine(problems({ machines: {} }), /^could not read the list of machines$/));

test("a second volume", () =>
  expectLine(problems({ volumes: [{ id: "v1", size_gb: 1 }, { id: "v2", size_gb: 1 }] }), /^expected 1 volume, found 2$/));

test("a volume of 3 GB", () => expectLine(problems({ volumes: [{ id: "v1", size_gb: 3 }] }), /^volume v1 is 3 GB; it must be 1 GB$/));

test("a volume whose size cannot be read", () =>
  expectLine(problems({ volumes: [{ id: "v1" }] }), /^could not read the size of volume v1$/));

test("a list of volumes that is not a list", () => expectLine(problems({ volumes: null }), /^could not read the list of volumes$/));

test("a dedicated IPv4 address", () =>
  expectLine(problems({ ips: [...FOUND.ips, { Address: "198.51.100.7", Type: "v4" }] }), /^dedicated IPv4 address 198\.51\.100\.7; only a shared one is expected$/));

test("an address whose type cannot be read", () =>
  expectLine(problems({ ips: [{ Address: "198.51.100.7" }] }), /^could not read the type of address 198\.51\.100\.7$/));

test("an address of a type nobody knows", () =>
  expectLine(problems({ ips: [{ Address: "198.51.100.7", Type: "anycast" }] }), /^could not read the type of address 198\.51\.100\.7$/));

test("a list of addresses that is not a list", () => expectLine(problems({ ips: "none" }), /^could not read the list of addresses$/));

test("an account with no address at all is not this script's business", () => assert.deepEqual(problems({ ips: [] }), []));

test("every problem has its own line", () => {
  const lines = problems({ apps: [{ Name: "x" }], machines: [], volumes: [], ips: [{ Address: "198.51.100.7", Type: "v4" }] });
  assert.equal(lines.length, 5, lines.join("\n"));
});

test("a listing whose fly call failed says so, with the exit status", () =>
  expectLine(problems({ volumes: { flyFailed: 3 } }), /^fly failed with exit status 3 when it listed the volumes$/));

test("a fly call that was killed has no exit status to name", () =>
  expectLine(problems({ volumes: { flyFailed: null } }), /^fly failed without an exit status when it listed the volumes$/));

test("an address with neither type nor address is named by its place", () =>
  expectLine(problems({ ips: [...FOUND.ips, {}] }), /^could not read the type of address #3$/));

test("a dedicated IPv4 with no address is named by its place", () =>
  expectLine(problems({ ips: [{ Type: "v4" }] }), /^dedicated IPv4 address #1; only a shared one is expected$/));
