// The rules of check-deploy.mjs that hold the configuration to the privacy page. The English text is the one source:
// the city it names sets fly.toml's region, and "kept for N days" sets how long Fly's volume snapshots and Litestream's
// snapshots are kept. The Russian text must name the same city and days. Connections must be forced to HTTPS, since
// the page says they are encrypted. The check reads the legal text and never changes it.
import { LITESTREAM, OPERATIONS, PRIVACY_EN, PRIVACY_RU } from "./check-deploy.context.mjs";

/** The Fly regions the privacy page may name, by the city's name in each language. */
const FLY_REGIONS = [{ code: "fra", en: "Frankfurt", ru: "Франкфурт" }];

/** Fails unless the Russian text names `expected`, the English text's word, where `pattern` finds it. */
function checkRussian({ text, source, fail }, pattern, what, quote, expected) {
  const found = source(PRIVACY_RU, text(PRIVACY_RU), pattern, what);
  if (found !== undefined && found !== expected) fail(`${PRIVACY_RU}: ${quote(found)} must be ${quote(expected)}, as the English text says`);
}

/** Fails unless fly.toml's region is the city the privacy page names. */
function checkRegion(c, english) {
  const city = c.source(PRIVACY_EN, english, /on a server of Fly\.io in ([^,]+),/, "the city of the server");
  if (city === undefined) return;
  const region = FLY_REGIONS.find((r) => r.en === city);
  if (!region) return c.fail(`${PRIVACY_EN}: ${city} is not the city of a Fly region the check knows`);
  c.expect("", "primary_region", JSON.stringify(region.code));
  checkRussian(c, /на сервере Fly\.io: ([^,]+),/, "the city of the server", (name) => name, region.ru);
}

/** Fails unless Litestream keeps its snapshots for `days`, written in hours. */
function checkLitestreamRetention({ text, source, fail }, days) {
  const hours = source(LITESTREAM, text(LITESTREAM), /^\s+retention: (\d+)h$/m, "the snapshots' retention");
  if (hours !== undefined && Number(hours) !== 24 * days) {
    fail(`${LITESTREAM}: retention: ${hours}h must be ${24 * days}h, the ${days} days the privacy page names`);
  }
}

/** Fails unless every `fly volumes create` of OPERATIONS.md keeps snapshots for `days`: the flag, not fly.toml, sets a volume made by hand. */
function checkVolumeCommands({ text, required, fail }, days) {
  const flags = [...text(OPERATIONS).matchAll(/--snapshot-retention (\d+)/g)].map((m) => m[1]);
  required(OPERATIONS, flags[0], "the volume commands' --snapshot-retention");
  for (const flag of flags.filter((n) => Number(n) !== days)) {
    fail(`${OPERATIONS}: --snapshot-retention ${flag} must be --snapshot-retention ${days}, the days the privacy page names`);
  }
}

/** Fails unless the backups are kept, everywhere they are made, for the days the privacy page names. */
function checkRetention(c, english) {
  const days = c.source(PRIVACY_EN, english, /kept for (\d+) days/, "the days the backups are kept");
  if (days === undefined) return;
  c.expect("mounts", "snapshot_retention", days);
  checkLitestreamRetention(c, Number(days));
  checkVolumeCommands(c, Number(days));
  checkRussian(c, /хранятся (\d+) дней/, "the days the backups are kept", (n) => `хранятся ${n} дней`, days);
}

export function checkPrivacyFacts(c) {
  const english = c.text(PRIVACY_EN);
  checkRegion(c, english);
  checkRetention(c, english);
  c.expect("http_service", "force_https", "true");
}
