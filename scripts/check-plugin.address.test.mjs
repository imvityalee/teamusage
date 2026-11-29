// Tests for the hosted-address rules of check-plugin.mjs (check-plugin-address.mjs): the address is written once, in
// packages/shared/src/hosted.ts, and the files that cannot import it are held to it. Each rule is broken in a temporary
// copy and must be reported. Run with: node --test scripts/check-plugin.address.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { hostedAddress } from "./check-plugin-address.mjs";
import { copy, expectFailure, replaced, repo } from "./check-plugin.fixture.mjs";

const MANIFEST = "plugin/.claude-plugin/plugin.json";
const SKILL = "plugin/skills/usage-stats/SKILL.md";
const C_SKILL = "codex-plugin/skills/usage-sync/SKILL.md";
const HOSTED = hostedAddress(repo);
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

for (const file of [SKILL, C_SKILL, "README.md", "SELF-HOSTING.md", "packages/client/README.md"]) {
  test(`${file} naming another address of teamusage`, () =>
    expectFailure(copy(({ text }) => text(file, (s) => `${s}\nSign up at ${ANOTHER}/team.\n`)), new RegExp(`${file}: names ${ANOTHER}, not ${HOSTED}`)));
}

/** README.md with its first mention of the hosted address changed to `other`; the second mention still names it. */
const readmeMentioning = (other) => copy(({ text }) => text("README.md", (s) => replaced(s, HOSTED, other)));

test("a README that names a typo of the hosted address", () =>
  expectFailure(readmeMentioning("https://teamusge.dev"), /README\.md: names https:\/\/teamusge\.dev, not /));

test("a README that names a longer host that starts with the hosted address", () =>
  expectFailure(readmeMentioning(`${HOSTED}.example.com`), /README\.md: names https:\/\/teamusage\.dev\.example\.com, not /));

test("an address that is not teamusage's, such as the documented example, is allowed", () =>
  assert.deepEqual(copy(({ text }) => text("README.md", (s) => `${s}\nFor example https://usage.example.com, or https://usage.example.com/team.\n`)), []));

test("a README that does not name the hosted address", () =>
  expectFailure(
    copy(({ text }) => text("README.md", (s) => replaced(s, new RegExp(HOSTED.replace(/\./g, "\\."), "g"), "the hosted service"))),
    new RegExp(`README\\.md: must name ${HOSTED}`),
  ));

test("the npm page naming, as the hosted service, an address whose host does not hold teamus (mutant 72)", () =>
  expectFailure(
    copy(({ text }) => text("packages/client/README.md", (s) => replaced(s, `hosted service at ${HOSTED};`, "hosted service at https://temusage.dev;"))),
    /packages\/client\/README\.md: names https:\/\/temusage\.dev, not /,
  ));

test("a README naming, as the hosted service, an address whose host does not hold teamus (mutant 73)", () =>
  expectFailure(
    copy(({ text }) => text("README.md", (s) => replaced(s, `hosted service, ${HOSTED})`, "hosted service, https://team-usage.dev)"))),
    /README\.md: names https:\/\/team-usage\.dev, not /,
  ));

test("an npm page that does not name the hosted address", () =>
  expectFailure(
    copy(({ text }) => text("packages/client/README.md", (s) => replaced(s, new RegExp(HOSTED.replace(/\./g, "\\."), "g"), "the hosted service"))),
    new RegExp(`packages/client/README\\.md: must name ${HOSTED}`),
  ));

test("a hosted.ts that holds no address", () =>
  expectFailure(copy(({ text }) => text("packages/shared/src/hosted.ts", () => "export {};\n")), /packages\/shared\/src\/hosted\.ts: must define HOSTED_SERVER_URL/));
