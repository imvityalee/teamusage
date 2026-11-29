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
const MAIN = "packages/server/src/main.ts";
const HOSTED = "packages/shared/src/hosted.ts";
/** The files the check reads, relative to the repository root. */
export const DEPLOY_FILES = [FLY, HOSTED, CONFIG, MAIN, DOCKERFILE, LITESTREAM];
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

/** The Dockerfile's `hosted` stage: from its FROM line up to the next stage. */
const HOSTED_STAGE = /^FROM \S+ AS hosted$[\s\S]*?(?=^FROM |$(?![\s\S]))/m;

/** Fails unless Litestream's `database` is the file the server opens (`serverFile`) in the mount (`dataDir`); an undefined value was reported. */
function checkDatabase(database, dataDir, serverFile, fail) {
  if (dataDir !== undefined && path.posix.dirname(database) !== dataDir) {
    fail(`${LITESTREAM}: the database ${database} is not in the mount ${JSON.stringify(dataDir)}`);
  }
  if (serverFile !== undefined && path.posix.basename(database) !== serverFile) {
    fail(`${LITESTREAM}: the database file ${path.posix.basename(database)} is not the server's ${serverFile}`);
  }
}

export function checkDeploy(root) {
  const failures = [];
  const fail = (message) => failures.push(message);
  const entries = tomlEntries(read(root, FLY));

  /** `value`, read from `file`; when it is undefined, a failure naming `what` and the file. */
  const required = (file, value, what) => {
    if (value === undefined) fail(`${file}: cannot read ${what}`);
    return value;
  };
  /** The first match group of `pattern` in `text` (read from `file`), or undefined after a failure. */
  const source = (file, text, pattern, what) => required(file, pattern.exec(text)?.[1], what);
  /** Fails unless `table` sets `key` to exactly `expected` (a TOML literal such as `"off"` or `8787`); undefined was reported by `source`. */
  const expect = (table, key, expected) => {
    if (expected === undefined) return;
    const entry = entries.find((e) => e.table === table && e.key === key);
    if (!entry) return fail(`${FLY}: [${table}] must set ${key} = ${expected}`);
    if (entry.value !== expected) fail(`${FLY}: ${entry.line} must be ${expected}`);
  };

  const literal = (value) => (value === undefined ? undefined : JSON.stringify(value));
  const dockerfile = read(root, DOCKERFILE);

  expect("env", "TEAMUSAGE_PUBLIC_URL", literal(required(HOSTED, hostedAddress(root), "HOSTED_SERVER_URL")));
  expect("env", "TEAMUSAGE_MODE", '"hosted"');
  expect("http_service", "internal_port", source(CONFIG, read(root, CONFIG), /integer\(env\.PORT, (\d+),/, "the server's default port"));
  expect("http_service", "auto_stop_machines", '"off"');
  const hostedStage = HOSTED_STAGE.exec(dockerfile)?.[0] ?? "";
  expect("processes", "app", literal(source(DOCKERFILE, hostedStage, /^CMD \["([^"]+)"\]$/m, "the hosted stage's CMD")));
  const dataDir = source(DOCKERFILE, dockerfile, /TEAMUSAGE_DATA_DIR=(\S+)/, "TEAMUSAGE_DATA_DIR");
  expect("mounts", "destination", literal(dataDir));
  const database = source(LITESTREAM, read(root, LITESTREAM), /^\s*- path: (\S+)$/m, "the database's path");
  const serverFile = source(MAIN, read(root, MAIN), /join\(config\.dataDir, "([^"]+)"\)/, "the database file the server opens");
  if (database !== undefined) checkDatabase(database, dataDir, serverFile, fail);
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
