#!/usr/bin/env node
import { closeSync, openSync, readSync, statSync } from "node:fs";
import Database from "better-sqlite3";
import { join } from "node:path";
import { runHosted } from "./admin-hosted.js";
import { pauseBetweenSlices } from "./admin-removal.js";
import { runSelfHosted } from "./admin-self-hosted.js";
import { openDb, type Db } from "./db.js";
import { isHostedDatabase } from "./db-mode.js";
import { isMain } from "./entry.js";
import { NewerSchemaError, UpgradeFailedError } from "./migrate.js";
import { openFailureMessage } from "./open-failure.js";

/**
 * Runs one operator command: a hosted server's database gets the hosted commands, any other the self-hosted ones. Usage
 * is removed in slices with `pause` between full ones. Returns the process exit code: 0 done, 1 nothing done, 2 bad usage.
 */
export function runAdmin(
  db: Db,
  argv: string[],
  out: (line: string) => void,
  env: Record<string, string | undefined> = process.env,
  pause: () => void = pauseBetweenSlices,
): number {
  // Read before any command, so that no command on a hosted database can create the single team or an invite code.
  return isHostedDatabase(db) ? runHosted(db, argv, out, pause) : runSelfHosted(db, argv, out, env, pause);
}

/** True only for a non-empty file that already holds a teamusage schema. Opens read-only and changes nothing. */
export function isTeamusageDb(file: string): boolean {
  try {
    if (!statSync(file).isFile() || statSync(file).size === 0) return false;
    const fd = openSync(file, "r");
    const head = Buffer.alloc(16);
    readSync(fd, head, 0, 16, 0);
    closeSync(fd);
    if (head.toString("latin1") !== "SQLite format 3\0") return false;
    const ro = new Database(file, { readonly: true, fileMustExist: true });
    try {
      return ro.prepare("select 1 from sqlite_master where type = 'table' and name = 'members'").get() !== undefined;
    } finally {
      ro.close();
    }
  } catch {
    return false;
  }
}

/** The server's database at `file`, or null after printing why it cannot be used. */
export function openServerDb(file: string, printError: (line: string) => void): Db | null {
  if (!isTeamusageDb(file)) {
    printError(`teamusage-admin: no teamusage database at ${file}; is TEAMUSAGE_DATA_DIR the server's data directory?`);
    return null;
  }
  try {
    return openDb(file);
  } catch (err) {
    if (!(err instanceof NewerSchemaError || err instanceof UpgradeFailedError)) throw err;
    printError(openFailureMessage(err));
    return null;
  }
}

if (isMain(import.meta.url)) {
  const db = openServerDb(join(process.env.TEAMUSAGE_DATA_DIR || "/data", "teamusage.sqlite"), (l) => console.error(l));
  if (db === null) process.exit(1);
  const code = runAdmin(db, process.argv.slice(2), (l) => console.log(l));
  db.close();
  process.exit(code);
}
