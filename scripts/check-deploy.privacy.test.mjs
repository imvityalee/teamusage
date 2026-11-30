// Tests for the rules of check-deploy.mjs that hold the configuration to the privacy page: the region it names, how
// long backups are kept, encrypted connections. The page's text is the one source; the check never changes it.
// Run with: node --test scripts/check-deploy.privacy.test.mjs
import { test } from "node:test";
import { checkWith, expectFailure, flyWith } from "./check-deploy.fixture.mjs";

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

test("the first volume command of OPERATIONS.md with another retention", () =>
  expectFailure(
    checkWith(OPERATIONS, "--snapshot-retention 30", "--snapshot-retention 7"),
    /OPERATIONS\.md: --snapshot-retention 7 must be --snapshot-retention 30, the days the privacy page names/,
  ));

test("the last volume command of OPERATIONS.md with another retention", () =>
  expectFailure(
    checkWith(OPERATIONS, /--snapshot-retention 30(?![\s\S]*--snapshot-retention)/, "--snapshot-retention 7"),
    /OPERATIONS\.md: --snapshot-retention 7 must be --snapshot-retention 30, the days the privacy page names/,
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

test("a Russian text that names another city", () =>
  expectFailure(
    checkWith(PRIVACY_RU, "Fly.io: Франкфурт,", "Fly.io: Амстердам,"),
    /packages\/server\/web\/src\/legal\/privacy\.ru\.ts: Амстердам must be Франкфурт, as the English text says/,
  ));
