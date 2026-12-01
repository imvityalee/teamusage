// The rules of check-deploy.mjs that hold the configuration to the privacy page. The English text is the one source:
// the city it names sets fly.toml's region, and "kept for N days" sets how long Fly's volume snapshots and Litestream's
// snapshots are kept; the volume commands of OPERATIONS.md carry both, and the volume's size. The Russian text must name the same city and
// days. Connections must be forced to HTTPS, since the page says they are encrypted. The check reads the legal text and never changes it.
import { FLY, flyCommand, LITESTREAM, literal, OPERATIONS, PRIVACY_EN, PRIVACY_RU } from "./check-deploy.context.mjs";
import { VOLUME_GB } from "./fly-expected.mjs";

/** The Fly regions the privacy page may name, by the city's name in each language; the Russian text writes it after «в» or «во». */
const FLY_REGIONS = [{ code: "fra", en: "Frankfurt", ru: "Франкфурте" }];

/** Fails unless the Russian text names `expected`, the English text's word, where `pattern` finds it. */
function checkRussian({ text, source, fail }, pattern, what, quote, expected) {
  const found = source(PRIVACY_RU, text(PRIVACY_RU), pattern, what);
  if (found !== undefined && found !== expected) fail(`${PRIVACY_RU}: ${quote(found)} must be ${quote(expected)}, as the English text says`);
}

/** Fails unless fly.toml's region is the city the privacy page names; the region's code, or undefined after a failure. */
function checkRegion(c, english) {
  const city = c.source(PRIVACY_EN, english, /on a server of Fly\.io in ([^,]+),/, "the city of the server");
  if (city === undefined) return undefined;
  const region = FLY_REGIONS.find((r) => r.en === city);
  if (!region) {
    c.fail(`${PRIVACY_EN}: ${city} is not the city of a Fly region the check knows`);
    return undefined;
  }
  c.expect("", "primary_region", literal(region.code));
  checkRussian(c, /на сервере Fly\.io во? ([^ ]+) \(/, "the city of the server", (name) => name, region.ru);
  return region.code;
}

/** Fails unless Litestream keeps its snapshots for `days`, written in hours. */
function checkLitestreamRetention({ text, source, fail }, days) {
  const hours = source(LITESTREAM, text(LITESTREAM), /^\s+retention: (\d+)h$/m, "the snapshots' retention");
  if (hours !== undefined && Number(hours) !== 24 * days) {
    fail(`${LITESTREAM}: retention: ${hours}h must be ${24 * days}h, the ${days} days the privacy page names`);
  }
}

/**
 * Fails unless fly.toml, Litestream and the Russian text keep the backups for the days the privacy page names; the days,
 * or undefined after a failure.
 */
function checkRetention(c, english) {
  const days = c.source(PRIVACY_EN, english, /kept for (\d+) days/, "the days the backups are kept");
  if (days === undefined) return undefined;
  c.expect("mounts", "snapshot_retention", days);
  checkLitestreamRetention(c, Number(days));
  checkRussian(c, /хранятся (\d+) дней/, "the days the backups are kept", (n) => `хранятся ${n} дней`, days);
  return days;
}

/** The sizes a command gives with `-s`. */
const sizesOf = (command) => [...command.matchAll(/\s-s\s+(\S+)/g)];

/** The app a command names with `-a`, `--app` or `--app=`, or undefined when it names none. */
const appOf = (command) => /(?:^|\s)(?:-a|--app)(?:\s+|=)(\S+)/.exec(command)?.[1];

/**
 * Fails unless OPERATIONS.md holds a `fly volumes create` for fly.toml's app, each one carries the region's code, the
 * days and the volume's size (a volume made by hand takes these from its flags, not from fly.toml), and each names its
 * app. A command for another app is not held. An undefined `days` or `region` was reported.
 */
function checkVolumeCommands({ text, source, fail }, days, region) {
  const app = source(FLY, text(FLY), /^app = "([^"]+)"$/m, "the app's name");
  if (app === undefined) return;
  const create = flyCommand("volumes\\s+create");
  const creates = text(OPERATIONS).split("\n").map((line) => line.trim()).filter((line) => create.test(line));
  for (const command of creates.filter((c) => appOf(c) === undefined)) fail(`${OPERATIONS}: ${command} must name the app with -a ${app}`);
  const commands = creates.filter((c) => appOf(c) === app);
  if (commands.length === 0) return fail(`${OPERATIONS}: must hold a fly volumes create -a ${app} command`);
  const flags = [days && `--snapshot-retention ${days}`, region && `-r ${region}`, `-s ${VOLUME_GB}`].filter(Boolean);
  for (const command of commands) {
    const missing = flags.filter((flag) => !` ${command} `.includes(` ${flag} `));
    for (const flag of missing) fail(`${OPERATIONS}: ${command} must carry ${flag}`);
    if (sizesOf(command).length > 1) fail(`${OPERATIONS}: ${command} must carry -s ${VOLUME_GB} once`);
  }
}

export function checkPrivacyFacts(c) {
  const english = c.text(PRIVACY_EN);
  const region = checkRegion(c, english);
  const days = checkRetention(c, english);
  checkVolumeCommands(c, days, region);
  c.expect("http_service", "force_https", "true");
}
