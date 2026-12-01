// Tests for the rules of check-deploy.mjs that hold the configuration to the privacy page: the region it names, how
// long backups are kept, encrypted connections. The page's text is the one source; the check never changes it.
// Run with: node --test scripts/check-deploy.privacy.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCopy, checkWith, expectFailure, flyWith, replaced } from "./check-deploy.fixture.mjs";

const PRIVACY_EN = "packages/server/web/src/legal/privacy.en.ts";
const PRIVACY_RU = "packages/server/web/src/legal/privacy.ru.ts";
const LITESTREAM = "packages/server/hosted/litestream.yml";
const OPERATIONS = "OPERATIONS.md";

test("Litestream keeps snapshots for another time than the privacy page says", () =>
  expectFailure(
    checkWith(LITESTREAM, "retention: 720h", "retention: 168h"),
    /packages\/server\/hosted\/litestream\.yml: retention: 168h must be 720h, the 30 days the privacy page names/,
  ));

test("Fly keeps volume snapshots for another time than the privacy page says", () =>
  expectFailure(flyWith("snapshot_retention = 30", "snapshot_retention = 5"), /fly\.toml: snapshot_retention = 5 must be 30/));

test("a region other than the city the privacy page names", () =>
  expectFailure(flyWith('primary_region = "fra"', 'primary_region = "ams"'), /fly\.toml: primary_region = "ams" must be "fra"/));

test("connections that are not forced to HTTPS", () =>
  expectFailure(flyWith("force_https = true", "force_https = false"), /fly\.toml: force_https = false must be true/));

const VOLUME_COMMAND = "fly volumes create teamusage_data -a teamusage -r fra -s 1 --snapshot-retention 30 -y";

test("a volume command of the app without the retention flag", () =>
  expectFailure(
    checkWith(OPERATIONS, " --snapshot-retention 30", ""),
    /OPERATIONS\.md: fly volumes create teamusage_data -a teamusage -r fra -s 1 -y must carry --snapshot-retention 30/,
  ));

test("the last volume command of the app with another retention", () =>
  expectFailure(
    checkWith(OPERATIONS, /--snapshot-retention 30(?![\s\S]*--snapshot-retention)/, "--snapshot-retention 7"),
    /OPERATIONS\.md: fly volumes create teamusage_data -a teamusage -r fra -s 1 --snapshot-retention 7 -y must carry --snapshot-retention 30/,
  ));

test("a volume command of the app that is not 1 GB", () =>
  expectFailure(
    checkWith(OPERATIONS, "-r fra -s 1", "-r fra -s 3"),
    /OPERATIONS\.md: fly volumes create teamusage_data -a teamusage -r fra -s 3 --snapshot-retention 30 -y must carry -s 1/,
  ));

test("a volume command of the app without a size", () =>
  expectFailure(
    checkWith(OPERATIONS, " -s 1", ""),
    /OPERATIONS\.md: fly volumes create teamusage_data -a teamusage -r fra --snapshot-retention 30 -y must carry -s 1/,
  ));

test("a volume command of the app in another region", () =>
  expectFailure(
    checkWith(OPERATIONS, "-a teamusage -r fra", "-a teamusage -r ams"),
    /OPERATIONS\.md: fly volumes create teamusage_data -a teamusage -r ams -s 1 --snapshot-retention 30 -y must carry -r fra/,
  ));

test("no volume command of the app", () =>
  expectFailure(checkWith(OPERATIONS, /^fly volumes create .*\n/gm, ""), /OPERATIONS\.md: must hold a fly volumes create -a teamusage command/));

test("a volume command of another app with another retention passes", () =>
  assert.deepEqual(
    checkCopy(OPERATIONS, (s) => replaced(s, VOLUME_COMMAND, `${VOLUME_COMMAND}\nfly volumes create teamusage_data -a teamusage-rehearsal -r fra -s 1 --snapshot-retention 1 -y`)),
    [],
  ));

test("the number of days is read from the English privacy text", () => {
  const failures = checkWith(PRIVACY_EN, "kept for 30 days", "kept for 14 days");
  expectFailure(failures, /fly\.toml: snapshot_retention = 30 must be 14/);
  expectFailure(failures, /packages\/server\/hosted\/litestream\.yml: retention: 720h must be 336h, the 14 days the privacy page names/);
  expectFailure(failures, /packages\/server\/web\/src\/legal\/privacy\.ru\.ts: хранятся 30 дней must be хранятся 14 дней, as the English text says/);
});

test("a Russian text that names another number of days", () =>
  expectFailure(
    checkWith(PRIVACY_RU, "хранятся 30 дней", "хранятся 14 дней"),
    /packages\/server\/web\/src\/legal\/privacy\.ru\.ts: хранятся 14 дней must be хранятся 30 дней, as the English text says/,
  ));

test("an English text without the days the backups are kept", () =>
  expectFailure(
    checkWith(PRIVACY_EN, "kept for 30 days", "kept for a month"),
    /packages\/server\/web\/src\/legal\/privacy\.en\.ts: cannot read the days the backups are kept/,
  ));

test("an English text that names a city with no Fly region the check knows", () =>
  expectFailure(
    checkWith(PRIVACY_EN, "Fly.io in Frankfurt,", "Fly.io in Amsterdam,"),
    /packages\/server\/web\/src\/legal\/privacy\.en\.ts: Amsterdam is not the city of a Fly region the check knows/,
  ));

const CITY_SENTENCE = "Fly.io во Франкфурте (";

test("a Russian text that names another city", () =>
  expectFailure(
    checkWith(PRIVACY_RU, CITY_SENTENCE, "Fly.io в Амстердаме ("),
    /packages\/server\/web\/src\/legal\/privacy\.ru\.ts: Амстердаме must be Франкфурте, as the English text says/,
  ));

for (const [what, replacement] of [
  ["names no city", "Fly.io ("],
  ["writes the city after a colon", "Fly.io: Франкфурт, Германия ("],
]) {
  test(`a Russian text that ${what}`, () =>
    expectFailure(
      checkWith(PRIVACY_RU, CITY_SENTENCE, replacement),
      /packages\/server\/web\/src\/legal\/privacy\.ru\.ts: cannot read the city of the server/,
    ));
}

test("a volume command that names the app with --app is held to the same flags", () =>
  expectFailure(
    checkCopy(OPERATIONS, (s) => replaced(s, VOLUME_COMMAND, `${VOLUME_COMMAND}\nfly volumes create teamusage_data --app teamusage -r fra -s 3 --snapshot-retention 30 -y`)),
    /OPERATIONS\.md: fly volumes create teamusage_data --app teamusage -r fra -s 3 --snapshot-retention 30 -y must carry -s 1/,
  ));

test("a volume command that names no app", () =>
  expectFailure(
    checkCopy(OPERATIONS, (s) => replaced(s, VOLUME_COMMAND, `${VOLUME_COMMAND}\nfly volumes create teamusage_data -r fra -s 3 -y`)),
    /OPERATIONS\.md: fly volumes create teamusage_data -r fra -s 3 -y must name the app with -a teamusage/,
  ));

for (const [what, command] of [
  ["indented", "  fly volumes create teamusage_data -a teamusage -r fra -s 3 --snapshot-retention 30 -y"],
  ["after a prompt", "$ fly volumes create teamusage_data -a teamusage -r fra -s 3 --snapshot-retention 30 -y"],
  ["written flyctl", "flyctl volumes create teamusage_data -a teamusage -r fra -s 3 --snapshot-retention 30 -y"],
]) {
  test(`a volume command ${what} is held to the same flags`, () =>
    expectFailure(
      checkCopy(OPERATIONS, (s) => replaced(s, VOLUME_COMMAND, `${VOLUME_COMMAND}\n${command}`)),
      /OPERATIONS\.md: .*fly(ctl)? volumes create teamusage_data -a teamusage -r fra -s 3 --snapshot-retention 30 -y must carry -s 1/,
    ));
}

test("a size given twice on one line", () =>
  expectFailure(
    checkCopy(OPERATIONS, (s) => replaced(s, VOLUME_COMMAND, `${VOLUME_COMMAND.replace("-s 1", "-s 1 -s 3")}`)),
    /OPERATIONS\.md: .* must carry -s 1 once/,
  ));
