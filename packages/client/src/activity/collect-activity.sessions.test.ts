import { afterEach, beforeEach, expect, test } from "vitest";
import {
  ACME, at, compacted, continuedIn, copiedInto, createdAt, createdOn, day, edited, LOGINS, makeProjectsDir, NOW, owner, removeProjectsDir, said,
  SECRETS, writeLog,
} from "./activity.fixture.js";
import { collectActivity } from "./collect-activity.js";

// What one session is: a cleared context is a new one; a compacted, resumed or continued one is the same.

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

const records = async () => (await collectActivity({ projectsDir: dir, logins: LOGINS, now: NOW, createdAt })).records;
const acmeDay = (d: number, sessions: number, edits = 0) =>
  ({ date: day(d), agent: "claude", account: ACME, sessions, edits, linesAdded: edits, linesAddedExisting: edits, linesRemoved: 0 });
const acme = (s: string) => owner(s, SECRETS.acme);

test("a session counts once on each day the person wrote in it, however many messages", async () => {
  writeLog(dir, "s1", [acme("s1"), said("s1", "m1", at(10, 9)), said("s1", "m2", at(10, 10)), said("s1", "m3", at(10, 17)), said("s1", "m4", at(12, 9))]);
  expect(await records()).toEqual([acmeDay(10, 1), acmeDay(12, 1)]);
});

test("a session that crosses midnight counts on both days, with each edit on the day it happened", async () => {
  writeLog(dir, "s1", [
    acme("s1"),
    said("s1", "m1", at(10, 23, 40)),
    edited("s1", "e1", at(10, 23, 50), ["+a"]),
    edited("s1", "e2", at(11, 0, 10), ["+a"]),
    edited("s1", "e3", at(11, 0, 20), ["+a"]),
    said("s1", "m2", at(11, 0, 30)),
  ]);
  expect(await records()).toEqual([acmeDay(10, 1, 1), acmeDay(11, 1, 2)]);
});

test("a day with work but no message of the person has the edits and no session", async () => {
  writeLog(dir, "s1", [acme("s1"), said("s1", "m1", at(10, 23, 40)), edited("s1", "e1", at(11, 0, 10), ["+a"])]);
  expect(await records()).toEqual([acmeDay(10, 1, 0), acmeDay(11, 0, 1)]);
});

test("a cleared context is a new session: it has its own log", async () => {
  writeLog(dir, "s1", [acme("s1"), said("s1", "m1", at(10, 9))]);
  writeLog(dir, "s2", [acme("s2"), said("s2", "m2", at(10, 10), { message: { role: "user", content: "<command-name>/clear</command-name>" } })]);
  writeLog(dir, "s3", [acme("s3"), said("s3", "m3", at(10, 11))]);
  expect(await records()).toEqual([acmeDay(10, 3)]);
});

test("a compacted session stays one session, and the summary is not a message of the person", async () => {
  writeLog(dir, "s1", [acme("s1"), said("s1", "m1", at(10, 9)), ...compacted("s1", "c1", at(10, 12)), said("s1", "m2", at(10, 13)), ...compacted("s1", "c2", at(11, 9))]);
  expect(await records()).toEqual([acmeDay(10, 1)]);
});

test("a session resumed in its own log is the same session", async () => {
  writeLog(dir, "s1", [acme("s1"), said("s1", "m1", at(10, 9)), acme("s1"), said("s1", "m2", at(10, 18)), edited("s1", "e1", at(10, 18), ["+a"])]);
  expect(await records()).toEqual([acmeDay(10, 1, 1)]);
});

test("a session continued in a new log is the same session, and what the new log copied is counted once", async () => {
  const before = [said("s1", "m1", at(10, 9)), edited("s1", "e1", at(10, 9, 5), ["+a"])];
  writeLog(dir, "s1", [acme("s1"), ...before, continuedIn("s1", "s0-next", at(10, 15))]);
  // The continuation's name sorts before its source's: the order of reading must not come from the names.
  const next = [acme("s0-next"), ...copiedInto("s0-next", before), said("s0-next", "m2", at(10, 16)), edited("s0-next", "e2", at(11, 9), ["+a"]), said("s0-next", "m3", at(11, 9))];
  createdOn(writeLog(dir, "s0-next", next), at(10, 15));
  expect(await records()).toEqual([acmeDay(10, 1, 1), acmeDay(11, 1, 1)]);
});

test("a continuation whose source is gone is a session of its own, with what was written in it", async () => {
  const before = [said("s1", "m1", at(10, 9)), edited("s1", "e1", at(10, 9, 5), ["+a"])];
  createdOn(writeLog(dir, "s2", [acme("s2"), ...copiedInto("s2", before), said("s2", "m2", at(11, 9)), edited("s2", "e2", at(11, 9), ["+a"])]), at(10, 15));
  expect(await records()).toEqual([acmeDay(11, 1, 1)]);
});

test("a chain of continuations is one session", async () => {
  writeLog(dir, "s3", [acme("s3"), said("s3", "m1", at(10, 9)), continuedIn("s3", "s2", at(10, 10))]);
  createdOn(writeLog(dir, "s2", [acme("s2"), ...copiedInto("s2", [said("s3", "m1", at(10, 9))]), said("s2", "m2", at(10, 11)), continuedIn("s2", "s1", at(10, 12))]), at(10, 10));
  createdOn(writeLog(dir, "s1", [acme("s1"), ...copiedInto("s1", [said("s3", "m1", at(10, 9)), said("s2", "m2", at(10, 11))]), said("s1", "m3", at(10, 13))]), at(10, 12));
  expect(await records()).toEqual([acmeDay(10, 1)]);
});

test("a continuation whose log is not there, or that names itself, changes nothing", async () => {
  writeLog(dir, "s1", [acme("s1"), said("s1", "m1", at(10, 9)), continuedIn("s1", "s-gone", at(10, 10)), continuedIn("s1", "s1", at(10, 11))]);
  expect(await records()).toEqual([acmeDay(10, 1)]);
});

test("two logs that name each other as continuations are still read (a state not seen in real logs)", async () => {
  writeLog(dir, "s1", [acme("s1"), said("s1", "m1", at(10, 9)), continuedIn("s1", "s2", at(10, 10))]);
  writeLog(dir, "s2", [acme("s2"), said("s2", "m2", at(10, 11)), continuedIn("s2", "s1", at(10, 12))]);
  expect(await records()).toEqual([acmeDay(10, 2)]);
});
