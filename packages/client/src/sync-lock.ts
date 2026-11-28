import { randomBytes } from "node:crypto";
import { closeSync, openSync, readFileSync, rmSync, statSync, utimesSync, writeSync } from "node:fs";
import { configFile, ensureConfigDir } from "./config.js";
import { SyncError } from "./errors.js";

const LOCK_FILE = "sync.lock";
const LOCK_STALE_MS = 10 * 60 * 1000;

/** Where the lock file is: in the config directory. */
export const lockPath = (): string => configFile(LOCK_FILE);

/**
 * Single-flight: a `wx`-created lock file in the config directory. Returns a release function, or null when
 * another sync holds a lock younger than 10 minutes. An older lock is treated as left by a crash and replaced.
 */
export function acquireLock(): (() => void) | null {
  ensureConfigDir();
  const file = lockPath();
  const mine = `${process.pid} ${randomBytes(8).toString("hex")}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const fd = openSync(file, "wx", 0o600);
      try {
        writeSync(fd, mine);
      } finally {
        closeSync(fd);
      }
      return () => {
        try {
          if (readFileSync(file, "utf8") === mine) rmSync(file, { force: true });
        } catch {
          // already gone
        }
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw new SyncError("lock");
    }
    let age: number;
    try {
      age = Date.now() - statSync(file).mtimeMs;
    } catch {
      continue; // released in the meantime: try again
    }
    if (age < LOCK_STALE_MS) return null;
    rmSync(file, { force: true });
  }
  return null;
}

/** Sets the lock file's time to now, so a sync that is still working is not taken for a crashed one; best effort. */
function refreshLock(): void {
  const now = new Date();
  try {
    utimesSync(lockPath(), now, now);
  } catch {
    // no lock file: nothing to keep fresh
  }
}

/**
 * Waits `ms` with `sleep`, holding the lock.
 * The refresh before the wait keeps the lock from being older than the wait while it lasts.
 * The refresh after it makes the lock fresh again on a machine that was suspended during the wait (a laptop's lid closed) and woke with an hours-old one, before more is sent.
 */
export async function sleepHoldingLock(sleep: (ms: number) => Promise<void>, ms: number): Promise<void> {
  refreshLock();
  await sleep(ms);
  refreshLock();
}
