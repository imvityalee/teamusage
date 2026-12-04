import { afterEach, beforeEach, expect, test } from "vitest";
import {
  answered, at, bySubagent, continuedIn, copiedInto, createdAt, createdOn, day, edited, makeProjectsDir, owner, removeProjectsDir, said, SECRETS,
  writeLog, writeSubagentLog,
} from "./activity.fixture.js";
import { oldestOwnedDay, otherLoginDays } from "./other-login-days.js";
import { readSessions } from "./read-sessions.js";

// The days on which this machine's logs show another login than the given organisation's.

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

async function days(organisationId = SECRETS.acme): Promise<string[]> {
  const sessions = await readSessions(dir, { read: 0, skipped: 0, unrecognised: 0 }, { createdAt });
  return [...otherLoginDays([...sessions.values()].map((s) => s.reading), organisationId)].sort();
}

test("the days of a log whose owner is another organisation or a login without one, and no day of the given organisation's logs", async () => {
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(10, 9)), said("s1", "m2", at(13, 9))]);
  writeLog(dir, "s2", [owner("s2", SECRETS.home), said("s2", "m3", at(11, 9)), edited("s2", "e1", at(12, 9), ["+a"])]);
  writeLog(dir, "s3", [owner("s3"), said("s3", "m4", at(14, 9))], "-another-project");
  writeLog(dir, "s4", [owner("s4", SECRETS.stranger), answered("s4", "a1", at(15, 9))]);
  expect(await days()).toEqual([day(11), day(12), day(14), day(15)]);
  expect(await days(SECRETS.home)).toEqual([day(10), day(13), day(14), day(15)]);
});

test("a day on which the model alone worked under the other login is one of them", async () => {
  writeLog(dir, "s1", [owner("s1", SECRETS.home), said("s1", "m1", at(10, 23, 50)), answered("s1", "a1", at(11, 0, 10))]);
  expect(await days()).toEqual([day(10), day(11)]);
});

test("a log without an owner entry says nothing about a day, and neither does a sub-agent's log", async () => {
  writeLog(dir, "s1", [said("s1", "m1", at(10, 9)), edited("s1", "e1", at(10, 9), ["+a"])]);
  writeLog(dir, "s2", [owner("s2", SECRETS.home), said("s2", "m2", at(11, 9))]);
  writeSubagentLog(dir, "s2", "one", [bySubagent(edited("s2", "sub-e", at(12, 9), ["+a"]))]);
  expect(await days()).toEqual([day(11)]);
});

test("a log that names the given organisation and another login has every one of its days", async () => {
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(10, 9)), owner("s1", SECRETS.home), said("s1", "m2", at(11, 9))]);
  writeLog(dir, "s2", [owner("s2", SECRETS.acme), said("s2", "m3", at(12, 9)), owner("s2"), said("s2", "m4", at(13, 9))]);
  expect(await days()).toEqual([day(10), day(11), day(12), day(13)]);
});

test("the days of what a personal continuation copied from the organisation's session are named too: the log does not say which entries are copies", async () => {
  const company = [said("s1", "m1", at(10, 9))];
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...company, continuedIn("s1", "s2", at(11, 9))]);
  createdOn(writeLog(dir, "s2", [owner("s2", SECRETS.home), ...copiedInto("s2", company), said("s2", "m2", at(11, 10))]), at(11, 9));
  expect(await days()).toEqual([day(10), day(11)]);
});

test.each([
  ["another organisation", SECRETS.globex],
  ["a personal login", SECRETS.home],
  ["a login without an organisation", undefined],
])("a log of %s that is wholly older than its file (restored or copied) still names every one of its days", async (_name, organisation) => {
  const entries = [owner("s1", organisation), said("s1", "m1", at(10, 9)), answered("s1", "a1", at(11, 9)), edited("s1", "e1", at(12, 9), ["+a"])];
  createdOn(writeLog(dir, "s1", entries), at(20, 9));
  expect(await days()).toEqual([day(10), day(11), day(12)]);
});

test("a log whose file has no creation time names its days as any other", async () => {
  writeLog(dir, "s1", [owner("s1", SECRETS.home), said("s1", "m1", at(10, 9))]);
  const sessions = await readSessions(dir, { read: 0, skipped: 0, unrecognised: 0 }, { createdAt: async () => 0 });
  expect([...otherLoginDays([...sessions.values()].map((s) => s.reading), SECRETS.acme)]).toEqual([day(10)]);
});

test("a day is named by an entry whose time is not beside its id, and by one without an id", async () => {
  const system = { type: "system", sessionId: "s1", uuid: "sys-1", level: "info", timestamp: at(12, 9) };
  writeLog(dir, "s1", [owner("s1", SECRETS.home), said("s1", "m1", at(10, 9)), continuedIn("s1", "s2", at(11, 9)), system]);
  expect(await days()).toEqual([day(10), day(11), day(12)]);
});

test("a log that could not be read or recognised says nothing, and no logs give no days", async () => {
  expect(await days()).toEqual([]);
  writeLog(dir, "s1", ["42", owner("s1", SECRETS.home), said("s1", "m1", at(10, 9))]);
  expect(await days()).toEqual([]);
});

test("only days leave it: no id of an organisation, a session or an entry", async () => {
  writeLog(dir, "sess-echidna-4d2a", [owner("sess-echidna-4d2a", SECRETS.home), said("sess-echidna-4d2a", "uuid-m1", at(10, 9))]);
  const found = otherLoginDays([...(await readSessions(dir, { read: 0, skipped: 0, unrecognised: 0 }, { createdAt })).values()].map((s) => s.reading), SECRETS.acme);
  expect([...found]).toEqual([day(10)]);
  for (const value of found) expect(value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

async function oldest(): Promise<string | undefined> {
  const sessions = await readSessions(dir, { read: 0, skipped: 0, unrecognised: 0 }, { createdAt });
  return oldestOwnedDay([...sessions.values()].map((s) => s.reading));
}

test("the oldest day of the logs is the first day of any log that names an owner, whoever it is", async () => {
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(12, 9)), said("s1", "m2", at(14, 9))]);
  expect(await oldest()).toBe(day(12));
  writeLog(dir, "s2", [owner("s2", SECRETS.home), answered("s2", "a1", at(11, 9))]);
  expect(await oldest()).toBe(day(11));
});

test("a log without an owner entry does not make the logs older, and no logs have no oldest day", async () => {
  expect(await oldest()).toBeUndefined();
  writeLog(dir, "s1", [said("s1", "m1", at(9, 9))]);
  expect(await oldest()).toBeUndefined();
  writeLog(dir, "s2", [owner("s2", SECRETS.acme), said("s2", "m2", at(13, 9))]);
  expect(await oldest()).toBe(day(13));
});
