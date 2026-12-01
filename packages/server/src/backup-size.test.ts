import { afterEach, beforeEach, expect, test } from "vitest";
import { MAX_BACKUP_BYTES } from "./backup-size.js";
import { watchBackup, type BackupWatch, type Every } from "./backup-watch.js";
import { openDb, type Db } from "./db.js";
import type { BackupFile, BackupListing } from "./litestream-listing.js";

const MINUTE = 60_000;
const START = Date.parse("2026-11-30T09:00:00.000Z");
const TOO_LARGE = "teamusage: the backup copy is larger than its ceiling";
const WITHIN_CEILING = "teamusage: the backup copy is within its ceiling again";

let db: Db;
let lines: string[];
let timer: (() => void) | undefined;
let watches: BackupWatch[];
let t: number;

const every: Every = (_ms, tick) => {
  timer = tick;
  return () => {};
};

beforeEach(() => {
  db = openDb(":memory:");
  lines = [];
  watches = [];
  t = START;
});
afterEach(() => {
  for (const w of watches) w.stop();
  db.close();
});

const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A listing whose answer the test sets: the files it gives, or "fail". */
function scripted() {
  let next: BackupFile[] | "fail" = [];
  const list: BackupListing = async () => {
    if (next === "fail") throw new Error("listing failed");
    return next;
  };
  const w = watchBackup({ db, list, now: () => t, every, log: (line) => lines.push(line) });
  watches.push(w);
  /** Sets the answer and lets the watch list the copy once (at the first step after a heartbeat). */
  const listing = async (answer: BackupFile[] | "fail") => {
    next = answer;
    for (let i = 0; i < 10; i++) {
      t += MINUTE;
      timer?.();
      await settle();
    }
  };
  return { w, listing };
}

const file = (size: number): BackupFile => ({ time: START, size });

test("the size is unknown before the first good listing", () => {
  expect(scripted().w.bytes()).toBeUndefined();
});

test("the size is the total of a good listing, and 0 for an empty one", async () => {
  const { w, listing } = scripted();
  await listing([file(100), file(2_000), file(30_000)]);
  expect(w.bytes()).toBe(32_100);
  await listing([]);
  expect(w.bytes()).toBe(0);
});

test("a failed listing keeps the total of the last good one; the next good one replaces it", async () => {
  const { w, listing } = scripted();
  await listing([file(5), file(7)]);
  await listing("fail");
  expect(w.bytes()).toBe(12);
  await listing([file(40)]);
  expect(w.bytes()).toBe(40);
});

test("a total above the ceiling logs one line when it starts and one when it ends, and no figure", async () => {
  const { w, listing } = scripted();
  await listing([file(MAX_BACKUP_BYTES)]);
  expect(lines).toEqual([]);
  await listing([file(MAX_BACKUP_BYTES), file(1)]);
  await listing([file(MAX_BACKUP_BYTES + 5)]);
  expect(lines).toEqual([TOO_LARGE]);
  await listing([file(MAX_BACKUP_BYTES)]);
  expect(lines).toEqual([TOO_LARGE, WITHIN_CEILING]);
  expect(w.bytes()).toBe(MAX_BACKUP_BYTES);
});
