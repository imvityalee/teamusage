import { afterEach, beforeEach, expect, test } from "vitest";
import type { BackupWatch } from "./backup-watch.js";
import { openDb, type Db } from "./db.js";
import { reusableBytes } from "./db-space.js";
import { MAX_BACKUP_BYTES } from "./backup-size.js";
import { serviceStatus, STORAGE_ALERT_FRACTION } from "./service-status.js";
import type { DiskSpace } from "./storage-guard.js";

let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
});
afterEach(() => db.close());

const status = (space: () => DiskSpace, backup?: BackupWatch) => serviceStatus({ dataDir: "/data", db, measure: space, backup })();
const watchThatIs = (fresh: boolean, bytes?: number): BackupWatch => ({ fresh: () => fresh, bytes: () => bytes, stop: () => {} });

/** Rows written and deleted, so that the database file holds free pages. */
function withFreePages(): number {
  db.exec("create table filler (blob text)");
  const insert = db.prepare("insert into filler values (?)");
  for (let i = 0; i < 200; i++) insert.run("x".repeat(4000));
  db.exec("delete from filler");
  return reusableBytes(db);
}

test("the alert is at 70% of the volume", () => {
  expect(STORAGE_ALERT_FRACTION).toBe(0.7);
});

test("69% used passes; 70% used fails storage", () => {
  expect(reusableBytes(db)).toBe(0);
  expect(status(() => ({ free: 310, total: 1000 }))).toEqual([]);
  expect(status(() => ({ free: 300, total: 1000 }))).toEqual(["storage"]);
});

test("80% used passes when free pages of the database are 15% of the volume", () => {
  const reusable = withFreePages();
  expect(reusable).toBeGreaterThan(0);
  const total = (reusable * 100) / 15;
  expect(status(() => ({ free: total * 0.2, total }))).toEqual([]);
});

test("a volume that cannot be measured fails storage, and so does one of no size", () => {
  const unmeasurable = (): DiskSpace => {
    throw Object.assign(new Error("statfs failed"), { code: "ENOENT" });
  };
  expect(status(unmeasurable)).toEqual(["storage"]);
  expect(status(() => ({ free: 0, total: 0 }))).toEqual(["storage"]);
});

test("without a backup watch nothing fails backup; with one, a copy that is not fresh does", () => {
  const roomy = () => ({ free: 900, total: 1000 });
  expect(status(roomy)).toEqual([]);
  expect(status(roomy, watchThatIs(true))).toEqual([]);
  expect(status(roomy, watchThatIs(false))).toEqual(["backup"]);
  expect(status(() => ({ free: 100, total: 1000 }), watchThatIs(false))).toEqual(["storage", "backup"]);
});

test("each call measures again", () => {
  let free = 900;
  const check = serviceStatus({ dataDir: "/data", db, measure: () => ({ free, total: 1000 }) });
  expect(check()).toEqual([]);
  free = 100;
  expect(check()).toEqual(["storage"]);
});

const roomy = () => ({ free: 900, total: 1000 });

test("the copy's ceiling is 8 GiB", () => {
  expect(MAX_BACKUP_BYTES).toBe(8 * 1024 ** 3);
});

test("a copy exactly at the ceiling passes; one byte over fails backup-size", () => {
  expect(status(roomy, watchThatIs(true, MAX_BACKUP_BYTES))).toEqual([]);
  expect(status(roomy, watchThatIs(true, MAX_BACKUP_BYTES + 1))).toEqual(["backup-size"]);
});

test("backup-size is independent of backup: a stale copy and a large one fail together, in the order of the type", () => {
  expect(status(roomy, watchThatIs(false, MAX_BACKUP_BYTES + 1))).toEqual(["backup", "backup-size"]);
  expect(status(() => ({ free: 100, total: 1000 }), watchThatIs(false, MAX_BACKUP_BYTES + 1))).toEqual(["storage", "backup", "backup-size"]);
});

test("before the first good listing the size does not fail", () => {
  expect(status(roomy, watchThatIs(true, undefined))).toEqual([]);
});
