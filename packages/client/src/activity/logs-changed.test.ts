import { chmodSync, utimesSync } from "node:fs";
import { afterEach, beforeEach, expect, test } from "vitest";
import { makeProjectsDir, owner, removeProjectsDir, said, at, writeLog, writeSubagentLog } from "./activity.fixture.js";
import { logsChangedSince } from "./logs-changed.js";

// Whether a sync has anything new to read: the files' modification times alone answer, and they are set here.

const READ_AT = Date.parse("2026-11-20T10:00:00.000Z");
const before = (ms: number) => new Date(READ_AT - ms);
const setChanged = (file: string, when: Date) => utimesSync(file, when, when);

let dir: string;
let files: string[];
beforeEach(() => {
  dir = makeProjectsDir();
  files = [
    writeLog(dir, "s1", [owner("s1"), said("s1", "m1", at(10, 9))]),
    writeLog(dir, "s2", [owner("s2"), said("s2", "m2", at(11, 9))], "-another-project"),
    writeSubagentLog(dir, "s2", "one", [said("s2", "m3", at(11, 9))], "-another-project"),
  ];
  for (const file of files) setChanged(file, before(60_000));
});
afterEach(() => {
  for (const file of files) chmodSync(file, 0o600);
  removeProjectsDir(dir);
});

test("no log changed since the moment: nothing to read", async () => {
  expect(await logsChangedSince(READ_AT, dir)).toBe(false);
});

test.each([0, 1, 2])("a log changed at the moment or after it is something to read (file %i: a session's, another project's, a sub-agent's)", async (i) => {
  setChanged(files[i]!, new Date(READ_AT));
  expect(await logsChangedSince(READ_AT, dir)).toBe(true);
  setChanged(files[i]!, before(1));
  expect(await logsChangedSince(READ_AT, dir)).toBe(false);
});

test("no file is opened: logs that cannot be read are answered for all the same", async () => {
  for (const file of files) chmodSync(file, 0o000);
  expect(await logsChangedSince(READ_AT, dir)).toBe(false);
  setChanged(files[1]!, new Date(READ_AT + 1));
  expect(await logsChangedSince(READ_AT, dir)).toBe(true);
});

test("a folder without logs, or none, has nothing to read", async () => {
  expect(await logsChangedSince(READ_AT, `${dir}/missing`)).toBe(false);
});
