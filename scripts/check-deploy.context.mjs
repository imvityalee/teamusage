// What every rule of check-deploy.mjs works with: the files it reads, fly.toml's settings, and how a rule reports.
import { readFileSync } from "node:fs";
import path from "node:path";

export const FLY = "fly.toml";
export const CONFIG = "packages/server/src/config.ts";
export const DOCKERFILE = "packages/server/Dockerfile";
export const LITESTREAM = "packages/server/hosted/litestream.yml";
export const START = "packages/server/hosted/start.sh";
export const MAIN = "packages/server/src/main.ts";
export const HOSTED = "packages/shared/src/hosted.ts";
export const PRIVACY_EN = "packages/server/web/src/legal/privacy.en.ts";
export const PRIVACY_RU = "packages/server/web/src/legal/privacy.ru.ts";
export const OPERATIONS = "OPERATIONS.md";
export const DEPLOY_SCRIPT = "scripts/fly-deploy.sh";
/** The files the check reads, relative to the repository root. */
export const DEPLOY_FILES = [FLY, HOSTED, CONFIG, MAIN, DOCKERFILE, LITESTREAM, START, PRIVACY_EN, PRIVACY_RU, OPERATIONS, DEPLOY_SCRIPT];

/** The file's text, or "" when it cannot be read; the setting it should hold is then reported as missing. */
function read(root, file) {
  try {
    return readFileSync(path.join(root, file), "utf8");
  } catch {
    return "";
  }
}

/** The table a TOML line opens (`{ name: "vm", array: true }` for `[[vm]]`, a trailing comment allowed), or undefined for another line. */
function tomlHeader(line) {
  const match = /^(\[\[)\s*([^[\]]+?)\s*\]\]\s*(#.*)?$/.exec(line) ?? /^(\[)\s*([^[\]]+?)\s*\]\s*(#.*)?$/.exec(line);
  return match ? { name: match[2], array: match[1] === "[[" } : undefined;
}

/** A `key = value` line with a bare key (letters, digits, `_` and `-`); a quoted key is not one. */
const ENTRY = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/;

/** A command line of `fly <words>`, also written `flyctl`: at the start of a line, after a `$ ` prompt, or after `;`, `&&`, `||` or `|`. */
export const flyCommand = (words) => new RegExp(`(^|[;&|]\\s*)(\\$\\s+)?fly(ctl)?\\s+${words}\\b`);

/** The trimmed lines of a TOML text. */
const tomlLines = (text) => text.split("\n").map((raw) => raw.trim());

/**
 * The `key = value` lines of a TOML text, each with its table (`http_service` for `[http_service]` and `[[http_service]]`)
 * and its scope: the keys of one scope must be different. A plain table is one scope however often it is opened; each
 * element of an array of tables, and the top of the file, is a scope of its own.
 */
export function tomlEntries(text) {
  const entries = [];
  let table = "";
  let scope = "top";
  let elements = 0;
  for (const line of tomlLines(text)) {
    const header = tomlHeader(line);
    if (header) {
      table = header.name;
      scope = header.array ? `element ${++elements}` : `table ${header.name}`;
    }
    const entry = ENTRY.exec(line);
    if (entry) entries.push({ table, scope, key: entry[1], value: entry[2].trim(), line });
  }
  return entries;
}

/** The entries (of tomlEntries) that set a key which an earlier entry of the same scope has set: TOML forbids it. */
export function tomlRepeated(entries) {
  const seen = new Set();
  return entries.filter(({ scope, key }) => {
    const id = `${scope}\n${key}`;
    const repeated = seen.has(id);
    seen.add(id);
    return repeated;
  });
}

/** The headers of a TOML text in order: `{ name: "vm", array: true }` for `[[vm]]`. */
export function tomlTables(text) {
  return tomlLines(text).map(tomlHeader).filter(Boolean);
}

/** The lines that are not blank, a comment, a header or a bare-key entry: a rule must not skip what it cannot read. */
export function tomlUnreadable(text) {
  return tomlLines(text).filter((line) => line !== "" && !line.startsWith("#") && !tomlHeader(line) && !ENTRY.test(line));
}

/** The string or number that `entries` (of tomlEntries) give `key` in `table`, or undefined when there is none or it is neither. */
export function tomlValue(entries, table, key) {
  const raw = entries.find((e) => e.table === table && e.key === key)?.value;
  try {
    const value = raw === undefined ? undefined : JSON.parse(raw);
    return ["string", "number"].includes(typeof value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** A TOML literal of `value` (`"hosted"` for hosted), or undefined when `value` is. */
export const literal = (value) => (value === undefined ? undefined : JSON.stringify(value));

/** The checking context of the repository at `root`: the rules report through `fail`, and `failures` collects them. */
export function deployContext(root) {
  const failures = [];
  const fail = (message) => failures.push(message);
  const text = (file) => read(root, file);
  const entries = tomlEntries(text(FLY));
  const tables = tomlTables(text(FLY));
  for (const line of tomlUnreadable(text(FLY))) fail(`${FLY}: cannot read the line "${line}"`);
  for (const { line } of tomlRepeated(entries)) fail(`${FLY}: the line "${line}" sets a key that its table already set`);

  /** `value`, read from `file`; when it is undefined, a failure naming `what` and the file. */
  const required = (file, value, what) => {
    if (value === undefined) fail(`${file}: cannot read ${what}`);
    return value;
  };
  /** The first match group of `pattern` in `content` (read from `file`), or undefined after a failure. */
  const source = (file, content, pattern, what) => required(file, pattern.exec(content)?.[1], what);
  /** fly.toml's entry for `key` in `table`, or undefined after a failure saying it must be set to `expected`. */
  const setting = (table, key, expected) => {
    const entry = entries.find((e) => e.table === table && e.key === key);
    if (!entry) fail(`${FLY}: ${table ? `[${table}] ` : ""}must set ${key} = ${expected}`);
    return entry;
  };
  /** Fails unless `table` sets `key` to exactly `expected` (a TOML literal such as `"off"` or `8787`); undefined was reported by `source`. */
  const expect = (table, key, expected) => {
    if (expected === undefined) return;
    const entry = setting(table, key, expected);
    if (entry && entry.value !== expected) fail(`${FLY}: ${entry.line} must be ${expected}`);
  };

  return { root, failures, fail, text, entries, tables, required, source, setting, expect };
}
