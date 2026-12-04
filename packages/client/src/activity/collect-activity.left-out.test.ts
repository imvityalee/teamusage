import { afterEach, beforeEach, expect, test } from "vitest";
import {
  at, bySubagent, continuedIn, copiedInto, createdAt, createdOn, edited, LOGINS, makeProjectsDir, NOW, owner, removeProjectsDir, said, SECRETS, writeLog,
  writeSubagentLog,
} from "./activity.fixture.js";
import { collectActivity } from "./collect-activity.js";
import { nothingLeftOut, type LeftOut } from "./left-out.js";

// The counts of what the reader left out, by reason: they show that the records are a lower bound.

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

const leftOut = async (over: Parameters<typeof collectActivity>[0] = {}): Promise<LeftOut> =>
  (await collectActivity({ projectsDir: dir, logins: LOGINS, now: NOW, createdAt, ...over })).leftOut;
const only = (counts: Partial<LeftOut>): LeftOut => ({ ...nothingLeftOut(), ...counts });
const work = (s: string, n = 1) => [said(s, `${s}-m${n}`, at(10 + n, 9)), edited(s, `${s}-e${n}`, at(10 + n, 9, 5), ["+a"])];

test("a company's log read whole leaves nothing out, and neither do no logs", async () => {
  expect(await leftOut()).toEqual({ filesWithoutOwner: 0, filesWithoutCreationTime: 0, entriesOlderThanFile: 0, entriesBeforeOwner: 0, linesTooLong: 0 });
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...work("s1")]);
  expect(await leftOut()).toEqual(nothingLeftOut());
});

test("each log without an owner entry is a file left out; a personal login's log is not", async () => {
  writeLog(dir, "s1", work("s1"));
  writeLog(dir, "s2", work("s2"), "-another-project");
  writeLog(dir, "s3", [owner("s3", SECRETS.home), ...work("s3")]);
  expect(await leftOut()).toEqual(only({ filesWithoutOwner: 2 }));
});

test("a company's log and its sub-agent's log without a creation time are files left out, and their entries are not told apart", async () => {
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...work("s1")]);
  writeSubagentLog(dir, "s1", "one", [bySubagent(edited("s1", "sub-e1", at(10, 9), ["+a"]))]);
  writeLog(dir, "s2", [owner("s2", SECRETS.home), ...work("s2")]);
  expect(await leftOut({ createdAt: async () => 0 })).toEqual(only({ filesWithoutCreationTime: 2 }));
});

test("the entries of a company's log older than their file are counted when no log counted them", async () => {
  const copies = copiedInto("s2", work("s1"));
  createdOn(writeLog(dir, "s2", [owner("s2", SECRETS.acme), ...copies, ...work("s2", 2)]), at(11, 15));
  createdOn(writeSubagentLog(dir, "s2", "one", [bySubagent(edited("s2", "sub-e1", at(10, 9), ["+a"]))]), at(11, 15));
  expect(await leftOut()).toEqual(only({ entriesOlderThanFile: 3 }));
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...work("s1"), continuedIn("s1", "s2", at(11, 15))]);
  expect(await leftOut()).toEqual(only({ entriesOlderThanFile: 1 })); // the two copies are counted from the log they were written in
});

test("the entries a company's log held before its owner entry are counted, under that reason alone", async () => {
  createdOn(writeLog(dir, "s1", [...work("s1"), owner("s1", SECRETS.acme), ...work("s1", 2)]), at(11, 15));
  expect(await leftOut()).toEqual(only({ entriesBeforeOwner: 2 }));
  createdOn(writeLog(dir, "s1", [...work("s1"), owner("s1", SECRETS.acme), ...work("s1", 2)]), at(13, 15));
  expect(await leftOut()).toEqual(only({ entriesBeforeOwner: 2, entriesOlderThanFile: 2 }));
});

test("the entries of a personal login's log and of an unknown organisation's are no part of the counts", async () => {
  createdOn(writeLog(dir, "s1", [said("s1", "m0", at(9, 9)), owner("s1", SECRETS.home), ...work("s1"), ...work("s1", 2)]), at(11, 15));
  createdOn(writeLog(dir, "s2", [said("s2", "m9", at(9, 9)), owner("s2", SECRETS.stranger), ...work("s2")]), at(11, 15));
  expect(await leftOut()).toEqual(nothingLeftOut());
});

test("each line too long to hold in a company's log or its sub-agent's is counted", async () => {
  const long = (s: string, uuid: string) => JSON.stringify(said(s, uuid, at(10, 9), { padding: "x".repeat(300_000) }));
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), long("s1", "m1"), ...work("s1"), long("s1", "m2")]);
  writeSubagentLog(dir, "s1", "one", [long("s1", "m3"), bySubagent(edited("s1", "sub-e1", at(10, 9), ["+a"]))]);
  writeLog(dir, "s2", [owner("s2", SECRETS.home), long("s2", "m4")]);
  expect(await leftOut({ maxLineChars: 200_000 })).toEqual(only({ linesTooLong: 3 }));
  expect(await leftOut()).toEqual(nothingLeftOut());
});

test("the counts are whole numbers under five names, with no id and no date; a failure gives zeros", async () => {
  writeLog(dir, "sess-echidna-4d2a", [said("sess-echidna-4d2a", "uuid-m0", at(9, 9)), owner("sess-echidna-4d2a", SECRETS.acme), said("sess-echidna-4d2a", "uuid-m1", at(10, 9))]);
  writeLog(dir, "sess-fossa-9b1c", work("sess-fossa-9b1c"));
  const counts = await leftOut();
  expect(Object.keys(counts).sort()).toEqual(["entriesBeforeOwner", "entriesOlderThanFile", "filesWithoutCreationTime", "filesWithoutOwner", "linesTooLong"]);
  for (const value of Object.values(counts)) expect(Number.isInteger(value) && value >= 0).toBe(true);
  expect(counts).toEqual(only({ filesWithoutOwner: 1, entriesBeforeOwner: 1 }));
  const failing = { get: () => { throw new Error("broken"); } } as unknown as typeof LOGINS;
  expect(await leftOut({ logins: failing })).toEqual(nothingLeftOut());
});
