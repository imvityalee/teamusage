import { statSync, utimesSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { acquireLock, lockPath, sleepHoldingLock } from "./sync-lock.js";
import { makeConfigHome, removeConfigHome } from "./sync.fixture.js";

let home: string;
beforeEach(() => {
  home = makeConfigHome();
});
afterEach(() => {
  vi.unstubAllEnvs();
  removeConfigHome(home);
});

// The lock's age is measured on the real clock (`Date.now()` against the file's time), so this test reads the real clock too.
test("a machine suspended during the wait wakes with an old lock, and the lock is fresh again when the wait is over", async () => {
  const release = acquireLock();
  expect(release).not.toBeNull();
  const elevenMinutesAgo = new Date(Date.now() - 11 * 60 * 1000);
  const sleep = async () => utimesSync(lockPath(), elevenMinutesAgo, elevenMinutesAgo);

  await sleepHoldingLock(sleep, 5_000);

  expect(Math.abs(Date.now() - statSync(lockPath()).mtimeMs)).toBeLessThan(5_000);
  release?.();
});
