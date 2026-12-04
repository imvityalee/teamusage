import { readFileSync } from "node:fs";
import { configFile, writePrivateFile } from "./config.js";

// A detached sync is skipped when the last attempt was a short while ago (`sync --throttle`).

const LAST_ATTEMPT_FILE = "last-attempt";

/** Milliseconds for `<n>m` (1-1440) or `<n>h` (1-24); anything else is undefined. */
export function parseThrottle(s: string): number | undefined {
  const m = /^([1-9]\d{0,3})([mh])$/.exec(s);
  if (!m) return undefined;
  const n = Number(m[1]);
  if (m[2] === "m") return n <= 1440 ? n * 60_000 : undefined;
  return n <= 24 ? n * 3_600_000 : undefined;
}

/** One ISO timestamp: when a real sync attempt last started (kept even when it failed). */
export function lastAttemptPath(): string {
  return configFile(LAST_ATTEMPT_FILE);
}

/** The stored attempt time, or undefined when there is none. */
export function readLastAttempt(): string | undefined {
  try {
    return readFileSync(lastAttemptPath(), "utf8").trim();
  } catch {
    return undefined;
  }
}

/** True when the last attempt is less than `throttleMs` before `now`. A missing or unreadable time never skips. */
export function shouldSkip(throttleMs: number, now: Date, readAttempt: () => string | undefined): boolean {
  const raw = readAttempt();
  if (!raw) return false;
  const at = Date.parse(raw);
  if (Number.isNaN(at)) return false;
  const age = now.getTime() - at;
  return age >= 0 && age < throttleMs;
}

/** Records that a sync attempt starts now; best effort. */
export function writeLastAttempt(): void {
  try {
    writePrivateFile(LAST_ATTEMPT_FILE, `${new Date().toISOString()}\n`);
  } catch {
    // the throttle is best effort; it must never make a sync fail
  }
}
