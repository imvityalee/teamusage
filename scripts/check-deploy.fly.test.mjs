// Tests for the rules of check-deploy.mjs that read fly.toml alone: the settings [env] may hold, no secret's name
// anywhere, a machine that stays up and restarts, and the build. Run with: node --test scripts/check-deploy.fly.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { expectFailure, flyWith } from "./check-deploy.fixture.mjs";

// The ten Fly secrets of the hosted service (OPERATIONS.md, "The secrets").
const SECRET_NAMES = [
  "TEAMUSAGE_GITHUB_CLIENT_ID",
  "TEAMUSAGE_GITHUB_CLIENT_SECRET",
  "TEAMUSAGE_CODE_KEY",
  "TEAMUSAGE_OPERATOR_GITHUB_IDS",
  "TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS",
  "TEAMUSAGE_BETA_CONTACT",
  "TEAMUSAGE_BACKUP_BUCKET",
  "TEAMUSAGE_BACKUP_ENDPOINT",
  "TEAMUSAGE_BACKUP_ACCESS_KEY_ID",
  "TEAMUSAGE_BACKUP_SECRET_ACCESS_KEY",
];

/** fly.toml with `line` added under [env]. */
const withEnv = (line) => flyWith('TEAMUSAGE_MODE = "hosted"', `TEAMUSAGE_MODE = "hosted"\n  ${line}`);

for (const name of SECRET_NAMES) {
  test(`${name} under [env]`, () =>
    expectFailure(withEnv(`${name} = "x"`), new RegExp(`fly\\.toml: ${name} = "x" looks like a secret or an account id; it belongs in a Fly secret`)));

  test(`${name} in another table than [env]`, () =>
    expectFailure(
      flyWith("internal_port = 8787", `internal_port = 8787\n  ${name} = "x"`),
      new RegExp(`fly\\.toml: names ${name}; a secret belongs in a Fly secret, never in this file`),
    ));
}

test("a setting under [env] that is not one of its three", () =>
  expectFailure(withEnv('AN_API_TOKEN = "x"'), /fly\.toml: AN_API_TOKEN = "x" looks like a secret or an account id; it belongs in a Fly secret/));

test("a kill_timeout shorter than Litestream's last copy", () =>
  expectFailure(flyWith("kill_timeout = 45", "kill_timeout = 5"), /fly\.toml: kill_timeout = 5 must be at least 35/));

test("a kill_timeout of exactly 35 passes", () => assert.deepEqual(flyWith("kill_timeout = 45", "kill_timeout = 35"), []));

test("no machine kept running", () =>
  expectFailure(flyWith("min_machines_running = 1", "min_machines_running = 0"), /fly\.toml: min_machines_running = 0 must be 1/));

test("a service that names no process, which Fly refuses beside [processes]", () =>
  expectFailure(flyWith(/\n\s*processes = \["app"\]/, ""), /fly\.toml: \[http_service\] must set processes = \["app"\]/));

test("a build without the hosted target", () =>
  expectFailure(flyWith(/\n\s*build-target = "hosted"/, ""), /fly\.toml: \[build\] must set build-target = "hosted"/));

test("a restart policy that gives up", () =>
  expectFailure(flyWith('policy = "always"', 'policy = "on-failure"'), /fly\.toml: policy = "on-failure" must be "always"/));

test("the service names the process [processes] holds, whatever its key", () =>
  expectFailure(
    flyWith('app = "/app/packages/server/hosted/start.sh"', 'web = "/app/packages/server/hosted/start.sh"'),
    /fly\.toml: processes = \["app"\] must be \["web"\]/,
  ));
