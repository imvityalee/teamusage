// Tests for the hosted-address rules of check-plugin.mjs (check-plugin-address.mjs): the address is written once, in
// packages/shared/src/hosted.ts, and the files that cannot import it are held to it. Each rule is broken in a temporary
// copy and must be reported. Run with: node --test scripts/check-plugin.address.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { copy, expectFailure, replaced, repo } from "./check-plugin.fixture.mjs";

const MANIFEST = "plugin/.claude-plugin/plugin.json";
const SKILL = "plugin/skills/usage-stats/SKILL.md";
const C_SKILL = "codex-plugin/skills/usage-sync/SKILL.md";
const HOSTED = /HOSTED_SERVER_URL = "([^"]+)"/.exec(readFileSync(path.join(repo, "packages/shared/src/hosted.ts"), "utf8"))[1];
const ANOTHER = "https://teamusage.example";

test("the repository passes: the manifest and the README name the hosted address, and no file names another", () => assert.deepEqual(copy(), []));

test("the manifest's server_url is not required and has no default, so the client's constant is the one source", () => {
  const manifest = JSON.parse(readFileSync(path.join(repo, MANIFEST), "utf8"));
  assert.equal(manifest.userConfig.server_url.required, undefined);
  assert.equal("default" in manifest.userConfig.server_url, false);
});

test("server_url required again", () =>
  expectFailure(copy(({ json }) => json(MANIFEST, (m) => (m.userConfig.server_url.required = true))), /userConfig\.server_url must not be required/));

test("server_url with a default", () =>
  expectFailure(copy(({ json }) => json(MANIFEST, (m) => (m.userConfig.server_url.default = HOSTED))), /userConfig\.server_url must have no default/));

test("a server_url description that names another address", () =>
  expectFailure(
    copy(({ json }) => json(MANIFEST, (m) => (m.userConfig.server_url.description = m.userConfig.server_url.description.replace(HOSTED, ANOTHER)))),
    new RegExp(`${MANIFEST}: names ${ANOTHER}, not ${HOSTED}`),
  ));

test("a server_url description that names no hosted address", () =>
  expectFailure(
    copy(({ json }) => json(MANIFEST, (m) => (m.userConfig.server_url.description = "Address of your team's server."))),
    new RegExp(`${MANIFEST}: userConfig\\.server_url description must name ${HOSTED}`),
  ));

for (const file of [SKILL, C_SKILL, "README.md", "SELF-HOSTING.md"]) {
  test(`${file} naming another address of teamusage`, () =>
    expectFailure(copy(({ text }) => text(file, (s) => `${s}\nSign up at ${ANOTHER}/team.\n`)), new RegExp(`${file}: names ${ANOTHER}, not ${HOSTED}`)));
}

test("a README that does not name the hosted address", () =>
  expectFailure(
    copy(({ text }) => text("README.md", (s) => replaced(s, new RegExp(HOSTED.replace(/\./g, "\\."), "g"), "the hosted service"))),
    new RegExp(`README\\.md: must name ${HOSTED}`),
  ));

test("a hosted.ts that holds no address", () =>
  expectFailure(copy(({ text }) => text("packages/shared/src/hosted.ts", () => "export {};\n")), /packages\/shared\/src\/hosted\.ts: must define HOSTED_SERVER_URL/));
