// The rules of check-deploy.mjs on fly.toml's own settings: the address and the mode, a machine that stays up and
// restarts, the build, and no secret: [env] holds only its three settings and no other TEAMUSAGE_ name is written.
import { hostedAddress } from "./check-plugin-address.mjs";
import { CONFIG, FLY, HOSTED, literal } from "./check-deploy.context.mjs";

/** The only settings fly.toml's [env] may hold; every other one is a Fly secret or is set by the image. */
const ENV_SETTINGS = ["TEAMUSAGE_MODE", "TEAMUSAGE_PUBLIC_URL", "TEAMUSAGE_TRUSTED_PROXIES"];
/** Litestream's last copy on shutdown may take 30 s (its shutdown-timeout); Fly must wait longer before it kills. */
const MIN_KILL_TIMEOUT = 35;

/** Fails for each [env] setting that is not one of ENV_SETTINGS, and for each other TEAMUSAGE_ name anywhere in the file. */
function checkNoSecret({ entries, text, fail }) {
  const env = entries.filter((e) => e.table === "env");
  for (const entry of env.filter((e) => !ENV_SETTINGS.includes(e.key))) {
    fail(`${FLY}: ${entry.line} looks like a secret or an account id; it belongs in a Fly secret`);
  }
  const envKeys = env.map((e) => e.key);
  const names = new Set(text(FLY).match(/TEAMUSAGE_[A-Z0-9_]+/g) ?? []);
  for (const name of [...names].filter((n) => !ENV_SETTINGS.includes(n) && !envKeys.includes(n))) {
    fail(`${FLY}: names ${name}; a secret belongs in a Fly secret, never in this file`);
  }
}

/** Fails unless kill_timeout gives Litestream's last copy its time. */
function checkKillTimeout({ setting, fail }) {
  const entry = setting("", "kill_timeout", `${MIN_KILL_TIMEOUT} or more`);
  if (entry && !(Number(entry.value) >= MIN_KILL_TIMEOUT)) fail(`${FLY}: ${entry.line} must be at least ${MIN_KILL_TIMEOUT}`);
}

/** Fails unless the service names the one process [processes] holds; no process, or more than one, is reported by checkCost. */
function checkServiceProcess({ entries, expect }) {
  const processes = entries.filter((e) => e.table === "processes");
  if (processes.length === 1) expect("http_service", "processes", JSON.stringify([processes[0].key]));
}

export function checkFlySettings(c) {
  c.expect("env", "TEAMUSAGE_PUBLIC_URL", literal(c.required(HOSTED, hostedAddress(c.root), "HOSTED_SERVER_URL")));
  c.expect("env", "TEAMUSAGE_MODE", '"hosted"');
  c.expect("http_service", "internal_port", c.source(CONFIG, c.text(CONFIG), /integer\(env\.PORT, (\d+),/, "the server's default port"));
  checkServiceProcess(c);
  c.expect("http_service", "auto_stop_machines", '"off"');
  c.expect("http_service", "min_machines_running", "1");
  c.expect("build", "build-target", '"hosted"');
  c.expect("restart", "policy", '"always"');
  checkKillTimeout(c);
  checkNoSecret(c);
}
