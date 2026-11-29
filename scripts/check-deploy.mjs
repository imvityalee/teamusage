#!/usr/bin/env node
// Checks that fly.toml agrees with the code: the public address, the mode, the port, the data directory, machines that
// never stop, and no secret or account id under [env]. Prints one line per failure and exits 1 on any.
// Usage: node scripts/check-deploy.mjs [repo-root]   (default: the repository this script lives in)
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hostedAddress } from "./check-plugin-address.mjs";

const FLY = "fly.toml";
const CONFIG = "packages/server/src/config.ts";
const DOCKERFILE = "packages/server/Dockerfile";
const LITESTREAM = "packages/server/hosted/litestream.yml";
/** The files the check reads, relative to the repository root. */
export const DEPLOY_FILES = [FLY, "packages/shared/src/hosted.ts", CONFIG, DOCKERFILE, LITESTREAM];
// A name that holds a secret or names an account: these are Fly secrets, never committed.
const SECRET_NAME = /(KEY|SECRET|TOKEN|BUCKET|ENDPOINT)$/;

/** The file's text, or "" when it cannot be read; the setting it should hold is then reported as missing. */
function read(root, file) {
  try {
    return readFileSync(path.join(root, file), "utf8");
  } catch {
    return "";
  }
}

/** The `key = value` lines of a TOML text, each with its table (`http_service` for `[http_service]` and `[[http_service]]`). */
function tomlEntries(text) {
  const entries = [];
  let table = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const header = /^\[\[?([^\]]+)\]\]?$/.exec(line);
    if (header) table = header[1].trim();
    const entry = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (entry) entries.push({ table, key: entry[1], value: entry[2].trim(), line });
  }
  return entries;
}

/** The first match group of `pattern` in `file`, or undefined. */
const captured = (root, file, pattern) => pattern.exec(read(root, file))?.[1];

export function checkDeploy(root) {
  const failures = [];
  const fail = (message) => failures.push(message);
  const entries = tomlEntries(read(root, FLY));

  /** Fails unless `table` sets `key` to exactly `expected` (a TOML literal such as `"off"` or `8787`). */
  const expect = (table, key, expected) => {
    const entry = entries.find((e) => e.table === table && e.key === key);
    if (!entry) return fail(`${FLY}: [${table}] must set ${key} = ${expected}`);
    if (entry.value !== expected) fail(`${FLY}: ${entry.line} must be ${expected}`);
  };

  expect("env", "TEAMUSAGE_PUBLIC_URL", JSON.stringify(hostedAddress(root)));
  expect("env", "TEAMUSAGE_MODE", '"hosted"');
  expect("http_service", "internal_port", captured(root, CONFIG, /integer\(env\.PORT, (\d+),/));
  expect("http_service", "auto_stop_machines", '"off"');
  const dataDir = captured(root, DOCKERFILE, /TEAMUSAGE_DATA_DIR=(\S+)/);
  expect("mounts", "destination", JSON.stringify(dataDir));
  const database = captured(root, LITESTREAM, /^\s*- path: (\S+)$/m);
  if (database === undefined || path.posix.dirname(database) !== dataDir) {
    fail(`${LITESTREAM}: the database ${database} is not in the mount ${JSON.stringify(dataDir)}`);
  }
  for (const entry of entries.filter((e) => e.table === "env" && SECRET_NAME.test(e.key))) {
    fail(`${FLY}: ${entry.line} looks like a secret or an account id; it belongs in a Fly secret`);
  }
  return failures;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const failures = checkDeploy(root);
  for (const f of failures) process.stdout.write(`check-deploy: ${f}\n`);
  if (failures.length > 0) process.exit(1);
  process.stdout.write("check-deploy: ok\n");
}
