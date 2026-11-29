// Tests for check-deploy.mjs: fly.toml agrees with the code. Each rule is broken in a temporary copy of the files the
// check reads and must be reported, naming the line. Run with: node --test scripts/check-deploy.test.mjs
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { checkDeploy, DEPLOY_FILES } from "./check-deploy.mjs";
import { expectFailure, replaced, repo } from "./check-plugin.fixture.mjs";

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** The check's result on a fresh copy of the files it reads, with `file` changed by `edit`. */
function checkCopy(file, edit) {
  const root = mkdtempSync(path.join(os.tmpdir(), "check-deploy-"));
  temps.push(root);
  for (const rel of DEPLOY_FILES) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    cpSync(path.join(repo, rel), path.join(root, rel));
  }
  const target = path.join(root, file);
  writeFileSync(target, edit(readFileSync(target, "utf8")));
  return checkDeploy(root);
}

/** The check's result on a copy of fly.toml with its first match of `from` replaced by `to`. */
const flyWith = (from, to) => checkCopy("fly.toml", (s) => replaced(s, from, to));

test("the repository passes", () => assert.deepEqual(checkDeploy(repo), []));

test("another public address", () =>
  expectFailure(
    flyWith('TEAMUSAGE_PUBLIC_URL = "https://teamusage.dev"', 'TEAMUSAGE_PUBLIC_URL = "https://teamusage.example"'),
    /fly\.toml: TEAMUSAGE_PUBLIC_URL = "https:\/\/teamusage\.example" must be "https:\/\/teamusage\.dev"/,
  ));

test("a mode other than hosted", () =>
  expectFailure(flyWith('TEAMUSAGE_MODE = "hosted"', 'TEAMUSAGE_MODE = "self-hosted"'), /fly\.toml: TEAMUSAGE_MODE = "self-hosted" must be "hosted"/));

test("machines that stop when idle", () =>
  expectFailure(flyWith('auto_stop_machines = "off"', 'auto_stop_machines = "stop"'), /fly\.toml: auto_stop_machines = "stop" must be "off"/));

test("an internal port that is not the server's default", () =>
  expectFailure(flyWith("internal_port = 8787", "internal_port = 8080"), /fly\.toml: internal_port = 8080 must be 8787/));

test("a mount that is not the image's data directory", () =>
  expectFailure(flyWith('destination = "/data"', 'destination = "/var/data"'), /fly\.toml: destination = "\/var\/data" must be "\/data"/));

test("a Litestream database outside the mount", () =>
  expectFailure(
    checkCopy("packages/server/hosted/litestream.yml", (s) => replaced(s, "path: /data/teamusage.sqlite", "path: /var/data/teamusage.sqlite")),
    /packages\/server\/hosted\/litestream\.yml: the database \/var\/data\/teamusage\.sqlite is not in the mount "\/data"/,
  ));

test("an image whose data directory is not the mount", () =>
  expectFailure(
    checkCopy("packages/server/Dockerfile", (s) => replaced(s, "TEAMUSAGE_DATA_DIR=/data", "TEAMUSAGE_DATA_DIR=/srv")),
    /fly\.toml: destination = "\/data" must be "\/srv"/,
  ));

test("a Litestream database file that is not the one the server opens", () =>
  expectFailure(
    checkCopy("packages/server/hosted/litestream.yml", (s) => replaced(s, "path: /data/teamusage.sqlite", "path: /data/usage.sqlite")),
    /packages\/server\/hosted\/litestream\.yml: the database file usage\.sqlite is not the server's teamusage\.sqlite/,
  ));

test("a server that opens another database file than Litestream copies", () =>
  expectFailure(
    checkCopy("packages/server/src/main.ts", (s) => replaced(s, 'join(config.dataDir, "teamusage.sqlite")', 'join(config.dataDir, "usage.sqlite")')),
    /packages\/server\/hosted\/litestream\.yml: the database file teamusage\.sqlite is not the server's usage\.sqlite/,
  ));

test("a Fly process that is not the hosted image's start command", () =>
  expectFailure(
    flyWith('app = "/app/packages/server/hosted/start.sh"', 'app = "/app/packages/server/start.sh"'),
    /fly\.toml: app = "\/app\/packages\/server\/start\.sh" must be "\/app\/packages\/server\/hosted\/start\.sh"/,
  ));

test("a hosted stage whose command is not Fly's process", () =>
  expectFailure(
    checkCopy("packages/server/Dockerfile", (s) => replaced(s, 'CMD ["/app/packages/server/hosted/start.sh"]', 'CMD ["/app/packages/server/hosted/run.sh"]')),
    /fly\.toml: app = "\/app\/packages\/server\/hosted\/start\.sh" must be "\/app\/packages\/server\/hosted\/run\.sh"/,
  ));

test("a one-element CMD in another stage than hosted is not taken for the hosted stage's command", () =>
  assert.deepEqual(
    checkCopy("packages/server/Dockerfile", (s) => replaced(s, 'CMD ["node", "dist/main.js"]', 'CMD ["/app/packages/server/other.sh"]')),
    [],
  ));

test("a default port the check cannot read names the file it reads it from", () => {
  const failures = checkCopy("packages/server/src/config.ts", (s) => replaced(s, "integer(env.PORT, 8787,", "integer(env.PORT, DEFAULT_PORT,"));
  expectFailure(failures, /packages\/server\/src\/config\.ts: cannot read the server's default port/);
  assert.ok(!failures.some((f) => f.includes("undefined")), failures.join("\n"));
});

for (const name of ["TEAMUSAGE_BACKUP_BUCKET", "TEAMUSAGE_BACKUP_ENDPOINT", "TEAMUSAGE_CODE_KEY", "TEAMUSAGE_GITHUB_CLIENT_SECRET", "AN_API_TOKEN"]) {
  test(`${name} under [env]`, () =>
    expectFailure(
      flyWith('TEAMUSAGE_MODE = "hosted"', `TEAMUSAGE_MODE = "hosted"\n  ${name} = "x"`),
      new RegExp(`fly\\.toml: ${name} = "x" looks like a secret or an account id; it belongs in a Fly secret`),
    ));
}

test("a setting the file does not hold is reported", () =>
  expectFailure(flyWith(/\n\s*auto_stop_machines = "off"/, ""), /fly\.toml: \[http_service\] must set auto_stop_machines/));
