// Tests for the rules of check-deploy.mjs that keep fly.toml from costing more than it should: one machine of one
// size, one volume, and no table that would add a machine or an address. Run with: node --test scripts/check-deploy.cost.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCopy, expectFailure, flyWith } from "./check-deploy.fixture.mjs";

const VM = '[[vm]]\n  size = "shared-cpu-1x"\n  memory = "512mb"';
const MOUNT = '[[mounts]]\n  source = "teamusage_data"\n  destination = "/data"';

test("a machine of another size", () =>
  expectFailure(flyWith('size = "shared-cpu-1x"', 'size = "shared-cpu-2x"'), /fly\.toml: size = "shared-cpu-2x" must be "shared-cpu-1x"/));

test("a machine with another memory", () =>
  expectFailure(flyWith('memory = "512mb"', 'memory = "1gb"'), /fly\.toml: memory = "1gb" must be "512mb"/));

test("no [[vm]] table at all", () =>
  expectFailure(flyWith(/\[\[vm\]\][^[]*/, ""), /fly\.toml: must hold exactly one \[\[vm\]\], found 0/));

test("a second [[vm]] table", () =>
  expectFailure(flyWith(VM, `${VM}\n\n${VM}`), /fly\.toml: must hold exactly one \[\[vm\]\], found 2/));

test("a second [[mounts]] table", () =>
  expectFailure(flyWith(MOUNT, `${MOUNT}\n\n${MOUNT}`), /fly\.toml: must hold exactly one \[\[mounts\]\], found 2/));

test("no [[mounts]] table at all", () =>
  expectFailure(flyWith(/\[\[mounts\]\][^[]*/, ""), /fly\.toml: must hold exactly one \[\[mounts\]\], found 0/));

test("a [[services]] table, which can add a dedicated address", () =>
  expectFailure(
    flyWith(VM, `${VM}\n\n[[services]]\n  internal_port = 22`),
    /fly\.toml: \[\[services\]\] is not a table this check allows; it may add a machine or an address/,
  ));

test("a [deploy] table, whose release command starts a machine on each deploy", () =>
  expectFailure(
    flyWith(VM, `${VM}\n\n[deploy]\n  release_command = "true"`),
    /fly\.toml: \[deploy\] is not a table this check allows; it may add a machine or an address/,
  ));

test("a second process, which Fly runs on a machine of its own", () =>
  expectFailure(
    flyWith('app = "/app/packages/server/hosted/start.sh"', 'app = "/app/packages/server/hosted/start.sh"\n  worker = "/bin/true"'),
    /fly\.toml: \[processes\] must hold exactly one process, found 2/,
  ));

test("a comment in fly.toml is not a table", () =>
  assert.deepEqual(flyWith(VM, `${VM}\n\n# a comment is not a table`), []));

test("a header followed by a comment is still a header", () =>
  assert.deepEqual(flyWith("[[vm]]", "[[vm]] # the machine"), []));

test("a second [[vm]] whose header ends in a comment", () =>
  expectFailure(flyWith(VM, `${VM}\n\n[[vm]] # second\n  size = "shared-cpu-1x"`), /fly\.toml: must hold exactly one \[\[vm\]\], found 2/));

test("a second [[mounts]] whose header ends in a comment", () =>
  expectFailure(flyWith(MOUNT, `${MOUNT}\n\n[[mounts]] # second\n  source = "other"`), /fly\.toml: must hold exactly one \[\[mounts\]\], found 2/));

test("a [[services]] table whose header ends in a comment", () =>
  expectFailure(
    flyWith(VM, `${VM}\n\n[[services]] # extra\n  internal_port = 22`),
    /fly\.toml: \[\[services\]\] is not a table this check allows/,
  ));

test("a line that starts with [ and is not a header the check understands", () =>
  expectFailure(flyWith(VM, `${VM}\n\n[[vm]\n  size = "x"`), /fly\.toml: cannot read the line "\[\[vm\]"/));

const COST_KEYS = [
  ["vm", "cpus = 8", 'memory = "512mb"'],
  ["vm", 'cpu_kind = "performance"', 'memory = "512mb"'],
  ["vm", "memory_mb = 16384", 'memory = "512mb"'],
  ["mounts", 'initial_size = "500gb"', 'destination = "/data"'],
  ["mounts", 'auto_extend_size_limit = "500gb"', 'destination = "/data"'],
];
for (const [table, entry, after] of COST_KEYS) {
  test(`a key of [[${table}]] that raises the bill: ${entry}`, () =>
    expectFailure(
      flyWith(after, `${after}\n  ${entry}`),
      new RegExp(`fly\\.toml: ${entry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} is not a setting this check allows in \\[\\[${table}\\]\\]`),
    ));
}

test("a quoted key in [[vm]], which the key rule cannot read", () =>
  expectFailure(flyWith('memory = "512mb"', 'memory = "512mb"\n  "cpus" = 8'), /fly\.toml: cannot read the line ""cpus" = 8"/));

test("a quoted key in [[mounts]], which the key rule cannot read", () =>
  expectFailure(flyWith('destination = "/data"', 'destination = "/data"\n  \'initial_size\' = "500gb"'), /fly\.toml: cannot read the line "'initial_size' = "500gb""/));

for (const key of ["services", "statics"]) {
  test(`a top-level ${key} setting, which is a table written as a value`, () =>
    expectFailure(
      flyWith('primary_region = "fra"', `primary_region = "fra"\n${key} = [{ internal_port = 22 }]`),
      new RegExp(`fly\\.toml: ${key} = \\[\\{ internal_port = 22 \\}\\] is not a setting this check allows at the top of the file`),
    ));
}

test("blank lines and comments are readable", () =>
  assert.deepEqual(flyWith('primary_region = "fra"', 'primary_region = "fra"\n\n   # a comment\n'), []));

test("a key written twice in [[vm]]: the check must not read the first and ignore the second", () =>
  expectFailure(flyWith('memory = "512mb"', 'memory = "512mb"\n  memory = "8gb"'), /fly\.toml: the line "memory = "8gb"" sets a key that its table already set/));

test("a key written twice at the top of the file", () =>
  expectFailure(flyWith('primary_region = "fra"', 'primary_region = "fra"\nprimary_region = "ams"'), /fly\.toml: the line "primary_region = "ams"" sets a key that its table already set/));

test("the same keys in two elements of one array of tables are not a repeat", () => {
  const check = '    grace_period = "30s"';
  const failures = flyWith(check, `${check}\n\n  [[http_service.checks]]\n    method = "GET"\n    path = "/api/status"`);
  assert.deepEqual(failures.filter((f) => f.includes("already set")), []);
});

const REPEATED_TABLES = [
  ["[env] opened a second time", '[env]\n  TEAMUSAGE_MODE = "selfhost"', 'TEAMUSAGE_MODE = "selfhost"'],
  ["[ http_service ] opened a second time, with spacing", "[ http_service ]\n  internal_port = 9999", "internal_port = 9999"],
  ["[http_service] opened a second time, with a trailing comment", "[http_service] # again\n  internal_port = 9999", "internal_port = 9999"],
];
for (const [name, appended, line] of REPEATED_TABLES) {
  test(`a setting written twice because ${name}`, () =>
    expectFailure(checkCopy("fly.toml", (text) => `${text}\n${appended}\n`), new RegExp(`fly\\.toml: the line "${line}" sets a key that its table already set`)));
}
