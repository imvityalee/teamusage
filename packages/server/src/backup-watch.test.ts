import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HEARTBEAT_MS, intervalTimer, MAX_BACKUP_AGE_MS, watchBackup, type BackupWatch, type Every } from "./backup-watch.js";
import { getSetting, openDb, type Db } from "./db.js";
import type { BackupFile, BackupListing } from "./litestream-listing.js";

const MINUTE = 60_000;
const START = Date.parse("2026-11-30T09:00:00.000Z");
const LIST_FAILED = "teamusage: the backup copy could not be listed";
const LISTED_AGAIN = "teamusage: the backup copy is listed again";

let db: Db;
let t: number;
let lines: string[];
let ticks: { ms: number; tick: () => void; cancelled: boolean }[];
let watches: BackupWatch[];

/** A timer that the test fires by hand. */
const every: Every = (ms, tick) => {
  const timer = { ms, tick, cancelled: false };
  ticks.push(timer);
  return () => {
    timer.cancelled = true;
  };
};

beforeEach(() => {
  db = openDb(":memory:");
  t = START;
  lines = [];
  ticks = [];
  watches = [];
});
afterEach(() => {
  for (const w of watches) w.stop();
  db.close();
});

/** Lets the listing's promise settle. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function watch(list: BackupListing): BackupWatch {
  const w = watchBackup({ db, list, now: () => t, every, log: (line) => lines.push(line) });
  watches.push(w);
  return w;
}

/** Moves the clock on by `minutes`, firing the timer once a minute. */
async function minutes(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    t += MINUTE;
    for (const timer of ticks) if (!timer.cancelled) timer.tick();
    await settle();
  }
}

/** A listing whose answer the test sets: the times it gives (each file one byte), or "fail". */
function scripted() {
  let next: number[] | "fail" = [];
  const calls: number[] = [];
  const list: BackupListing = async () => {
    calls.push(t);
    if (next === "fail") throw new Error("listing failed");
    return next.map((time) => ({ time, size: 1 }));
  };
  return { list, calls, set: (answer: number[] | "fail") => void (next = answer) };
}

test("the intervals are ten minutes between heartbeats and thirty minutes of age", () => {
  expect(HEARTBEAT_MS).toBe(10 * MINUTE);
  expect(MAX_BACKUP_AGE_MS).toBe(30 * MINUTE);
});

test("the heartbeat is written at the start and every ten minutes, inside a transaction of its own", async () => {
  const inTransaction: boolean[] = [];
  db.function("observe", () => {
    inTransaction.push(db.inTransaction);
    return null;
  });
  db.exec("create trigger observe_heartbeat after insert on settings when new.key = 'backup_heartbeat' begin select observe(); end");
  db.exec("create trigger observe_heartbeat_again after update on settings when new.key = 'backup_heartbeat' begin select observe(); end");
  watch(scripted().list);
  expect(getSetting(db, "backup_heartbeat")).toBe("2026-11-30T09:00:00.000Z");
  await minutes(9);
  expect(getSetting(db, "backup_heartbeat")).toBe("2026-11-30T09:00:00.000Z");
  await minutes(1);
  expect(getSetting(db, "backup_heartbeat")).toBe("2026-11-30T09:10:00.000Z");
  expect(inTransaction).toEqual([true, true]);
});

test("the copy is listed one minute after each heartbeat and at no other time", async () => {
  const { list, calls } = scripted();
  watch(list);
  expect(ticks.map((timer) => timer.ms)).toEqual([MINUTE]);
  expect(calls).toEqual([]);
  await minutes(21);
  expect(calls).toEqual([START + MINUTE, START + 11 * MINUTE, START + 21 * MINUTE]);
});

test("the newest file of the listing decides: 29 minutes old is fresh, 31 is not", async () => {
  const { list, set } = scripted();
  const newest = START + MINUTE;
  set([newest - 20 * MINUTE, newest, newest - 5 * MINUTE]);
  const w = watch(list);
  await minutes(1);
  t = newest + 29 * MINUTE;
  expect(w.fresh()).toBe(true);
  t = newest + 30 * MINUTE;
  expect(w.fresh()).toBe(true);
  t = newest + 31 * MINUTE;
  expect(w.fresh()).toBe(false);
});

test("failed listings 30 minutes apart are not fresh, a later good one is fresh again, and each change is one line", async () => {
  const { list, set } = scripted();
  set([START + MINUTE]);
  const w = watch(list);
  await minutes(1);
  set("fail");
  await minutes(31); // failed at minutes 11, 21 and 31
  expect(w.fresh()).toBe(false);
  set([START + 41 * MINUTE]);
  await minutes(10); // listed at minute 41
  expect(w.fresh()).toBe(true);
  expect(lines).toEqual([LIST_FAILED, LISTED_AGAIN]);
});

test("for the first 15 minutes with nothing known it is fresh; then it is not", async () => {
  const { list, set } = scripted();
  set("fail");
  const w = watch(list);
  await minutes(14);
  t = START + 15 * MINUTE - 1;
  expect(w.fresh()).toBe(true);
  t = START + 15 * MINUTE;
  expect(w.fresh()).toBe(false);
});

test("a listing that names no file is not fresh once the first 15 minutes are over", async () => {
  const { list } = scripted();
  const w = watch(list);
  await minutes(1);
  expect(w.fresh()).toBe(true);
  await minutes(14);
  expect(w.fresh()).toBe(false);
});

test("a listing that never ends is not started again while it runs", async () => {
  let started = 0;
  const w = watch(() => {
    started++;
    return new Promise<BackupFile[]>(() => {});
  });
  await minutes(45);
  expect(started).toBe(1);
  expect(w.fresh()).toBe(false);
});

test("nothing of a failed listing's error, output or environment reaches a log line", async () => {
  const secret = "made-up-secret-7f3a91";
  const failure = Object.assign(new Error(`litestream: access denied for ${secret}`), { code: 1, stdout: secret, stderr: `key=${secret}` });
  watch(() => Promise.reject(failure));
  await minutes(2);
  expect(lines).toEqual([LIST_FAILED]);
});

test("a heartbeat that cannot be written logs one line when it starts failing and one when it is written again", async () => {
  watch(scripted().list);
  db.exec("create trigger refuse after update on settings when new.key = 'backup_heartbeat' begin select raise(abort, 'refused'); end");
  await minutes(20);
  db.exec("drop trigger refuse");
  await minutes(10);
  expect(lines).toEqual([
    "teamusage: the backup heartbeat could not be written (SQLITE_CONSTRAINT_TRIGGER)",
    "teamusage: the backup heartbeat is written again",
  ]);
  expect(getSetting(db, "backup_heartbeat")).toBe("2026-11-30T09:30:00.000Z");
});

test("stop() cancels the timer", () => {
  const w = watch(scripted().list);
  expect(ticks.map((timer) => timer.cancelled)).toEqual([false]);
  w.stop();
  expect(ticks.map((timer) => timer.cancelled)).toEqual([true]);
});

test("the real timer fires every period and leaves no timer once cancelled", () => {
  vi.useFakeTimers();
  try {
    let fired = 0;
    const cancel = intervalTimer(MINUTE, () => fired++);
    vi.advanceTimersByTime(3 * MINUTE);
    expect(fired).toBe(3);
    cancel();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
