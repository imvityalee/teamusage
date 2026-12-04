import { chmodSync, writeFileSync } from "node:fs";
import type { AccountLabel } from "@teamusage/shared";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  ACME, at, bySubagent, created, createdAt, createdOn, day, edited, GLOBEX, LOGINS, makeProjectsDir, NOW, owner, refused, removeProjectsDir,
  said, SECRETS, writeLog, writeSubagentLog,
} from "./activity.fixture.js";
import { collectActivity } from "./collect-activity.js";

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

/** The records and the files' counts; what was left out has its own tests. */
async function collect(over: Parameters<typeof collectActivity>[0] = {}) {
  const { records, files } = await collectActivity({ projectsDir: dir, logins: LOGINS, now: NOW, createdAt, ...over });
  return { records, files };
}
const records = async () => (await collect()).records;
type Counts = { sessions: number; edits: number; linesAdded: number; linesRemoved: number; linesAddedExisting?: number };
/** A day of `account`; the lines added to files that were there already are all the added lines unless said. */
const dayOf = (account: AccountLabel, d: number, counts: Counts) =>
  ({ date: day(d), agent: "claude", account, linesAddedExisting: counts.linesAdded, ...counts });
const acmeDay = (d: number, counts: Counts) => dayOf(ACME, d, counts);

test("a company session gives its day one record: the session, its applied edits and their lines", async () => {
  writeLog(dir, "s1", [
    owner("s1", SECRETS.acme),
    said("s1", "m1", at(10, 9)),
    edited("s1", "e1", at(10, 9, 5), ["+a", "+b", "-c"]),
    created("s1", "e2", at(10, 9, 6), "x\ny"),
    refused("s1", "e3", at(10, 9, 7)),
    said("s1", "m2", at(10, 14)),
  ]);
  expect(await collect()).toEqual({
    records: [acmeDay(10, { sessions: 1, edits: 2, linesAdded: 4, linesAddedExisting: 2, linesRemoved: 1 })],
    files: { read: 1, skipped: 0, unrecognised: 0 },
  });
});

test("the lines added to files that were there already leave out new files, on each day", async () => {
  writeLog(dir, "s1", [
    owner("s1", SECRETS.acme),
    created("s1", "e1", at(10, 9), "x\ny\nz"),
    edited("s1", "e2", at(10, 10), ["+a", "+b", "-c"]),
    created("s1", "e3", at(11, 9), "x"),
  ]);
  writeSubagentLog(dir, "s1", "one", [bySubagent(created("s1", "sub-e1", at(11, 9), "x\ny")), bySubagent(edited("s1", "sub-e2", at(11, 9), ["+a"]))]);
  expect(await records()).toEqual([
    acmeDay(10, { sessions: 0, edits: 2, linesAdded: 5, linesAddedExisting: 2, linesRemoved: 1 }),
    acmeDay(11, { sessions: 0, edits: 3, linesAdded: 4, linesAddedExisting: 1, linesRemoved: 0 }),
  ]);
});

test("sessions of one day and account are added up; a day with a session and no applied edit has edits 0", async () => {
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(10, 9)), edited("s1", "e1", at(10, 9), ["+a"])]);
  writeLog(dir, "s2", [owner("s2", SECRETS.acme), said("s2", "m2", at(10, 11)), edited("s2", "e2", at(10, 11), ["-b"])], "-another-project");
  writeLog(dir, "s3", [owner("s3", SECRETS.acme), said("s3", "m3", at(12, 9)), refused("s3", "e3", at(12, 9))]);
  expect(await records()).toEqual([
    acmeDay(10, { sessions: 2, edits: 2, linesAdded: 1, linesRemoved: 1 }),
    acmeDay(12, { sessions: 1, edits: 0, linesAdded: 0, linesRemoved: 0 }),
  ]);
});

describe("company accounts only", () => {
  const work = (s: string) => [said(s, `${s}-m`, at(10, 9)), edited(s, `${s}-e`, at(10, 9), ["+a"])];

  test.each([
    ["a personal login", SECRETS.home],
    ["an organisation this machine was never logged into", SECRETS.stranger],
  ])("a session of %s gives nothing", async (_name, organisation) => {
    writeLog(dir, "s1", [owner("s1", organisation), ...work("s1")]);
    writeSubagentLog(dir, "s1", "one", [bySubagent(edited("s1", "sub-e", at(10, 9), ["+a"]))]);
    expect(await collect()).toEqual({ records: [], files: { read: 0, skipped: 2, unrecognised: 0 } });
  });
  test("a session without an owner entry gives nothing", async () => {
    writeLog(dir, "s1", work("s1"));
    expect(await collect()).toEqual({ records: [], files: { read: 0, skipped: 1, unrecognised: 0 } });
  });
  test("two logins on one machine give two labels", async () => {
    writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...work("s1")]);
    writeLog(dir, "s2", [owner("s2", SECRETS.globex), ...work("s2")]);
    writeLog(dir, "s3", [owner("s3", SECRETS.home), ...work("s3")]);
    const one = { sessions: 1, edits: 1, linesAdded: 1, linesRemoved: 0 };
    expect(await records()).toEqual([dayOf(GLOBEX, 10, one), acmeDay(10, one)]);
  });
  test("two companies of one kind give two labels, whether their names differ or their plans", async () => {
    const initech: AccountLabel = { kind: "team", org: "Initech", plan: "team_premium" };
    const acmeStandard: AccountLabel = { kind: "team", org: "Acme", plan: "team_standard" };
    writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...work("s1")]);
    writeLog(dir, "s2", [owner("s2", SECRETS.stranger), ...work("s2")]);
    writeLog(dir, "s3", [owner("s3", SECRETS.globex), ...work("s3"), edited("s3", "s3-e2", at(10, 9), ["+a"])]);
    const logins = new Map([[SECRETS.acme, ACME], [SECRETS.stranger, initech], [SECRETS.globex, acmeStandard]]);
    const one = { sessions: 1, edits: 1, linesAdded: 1, linesRemoved: 0 };
    expect((await collect({ logins })).records).toEqual([
      acmeDay(10, one),
      dayOf(acmeStandard, 10, { sessions: 1, edits: 2, linesAdded: 2, linesRemoved: 0 }),
      dayOf(initech, 10, one),
    ]);
  });
  test("a log whose owner entries name two organisations is of an unknown shape and gives nothing, with its sub-agents", async () => {
    writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...work("s1"), owner("s1", SECRETS.globex)]);
    writeSubagentLog(dir, "s1", "one", [bySubagent(edited("s1", "sub-e", at(10, 9), ["+a"]))]);
    expect(await collect()).toEqual({ records: [], files: { read: 0, skipped: 1, unrecognised: 1 } });
  });
  test("a log of a login without an organisation gives nothing", async () => {
    writeLog(dir, "s1", [owner("s1"), ...work("s1")]);
    expect(await collect()).toEqual({ records: [], files: { read: 0, skipped: 1, unrecognised: 0 } });
  });
  test("two organisations with one label are one account", async () => {
    writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...work("s1")]);
    writeLog(dir, "s2", [owner("s2", SECRETS.stranger), ...work("s2")]);
    const logins = new Map([...LOGINS, [SECRETS.stranger, ACME] as const]);
    expect((await collect({ logins })).records).toEqual([acmeDay(10, { sessions: 2, edits: 2, linesAdded: 2, linesRemoved: 0 })]);
  });
});

describe("sub-agents", () => {
  test("a sub-agent's log adds no session; its applied edits count for the session's account on their own day", async () => {
    writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(10, 9))]);
    writeSubagentLog(dir, "s1", "one", [
      bySubagent(said("s1", "sub-m", at(10, 9, 1))),
      bySubagent(edited("s1", "sub-e1", at(10, 9, 2), ["+a", "-b"])),
      bySubagent(refused("s1", "sub-e2", at(10, 9, 3))),
      bySubagent(said("s1", "sub-m2", at(11, 0, 30))),
      bySubagent(created("s1", "sub-e3", at(11, 0, 31), "x")),
    ]);
    expect(await collect()).toEqual({
      records: [
        acmeDay(10, { sessions: 1, edits: 1, linesAdded: 1, linesRemoved: 1 }),
        acmeDay(11, { sessions: 0, edits: 1, linesAdded: 1, linesAddedExisting: 0, linesRemoved: 0 }),
      ],
      files: { read: 2, skipped: 0, unrecognised: 0 },
    });
  });
  test("an edit a sub-agent's log holds under the id of one already counted is counted once", async () => {
    writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(10, 9)), edited("s1", "e1", at(10, 9), ["+a", "+b"])]);
    writeSubagentLog(dir, "s1", "one", [bySubagent(edited("s1", "e1", at(10, 9), ["+a", "+b"])), bySubagent(edited("s1", "sub-e", at(10, 9), ["-c"]))]);
    writeSubagentLog(dir, "s1", "two", [bySubagent(edited("s1", "sub-e", at(10, 9), ["-c"]))]);
    expect(await records()).toEqual([acmeDay(10, { sessions: 1, edits: 2, linesAdded: 2, linesRemoved: 1 })]);
  });
  test("a sub-agent's entry under another session's id is not counted", async () => {
    writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(10, 9))]);
    writeSubagentLog(dir, "s1", "one", [bySubagent(edited("s-other", "sub-e1", at(10, 9), ["+a"]))]);
    expect(await records()).toEqual([acmeDay(10, { sessions: 1, edits: 0, linesAdded: 0, linesRemoved: 0 })]);
  });
});

test("an entry a log holds twice under one id is counted once", async () => {
  const twice = edited("s1", "e1", at(10, 9), ["+a", "+b", "+c"]);
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(10, 9)), twice, twice, said("s1", "m1", at(11, 9))]);
  expect(await records()).toEqual([acmeDay(10, { sessions: 1, edits: 1, linesAdded: 3, linesRemoved: 0 })]);
});

describe("the reader fails safe", () => {
  const whole = () => writeLog(dir, "s1", [owner("s1", SECRETS.acme), said("s1", "m1", at(10, 9)), edited("s1", "e1", at(10, 9), ["+a"])]);
  const one = acmeDay(10, { sessions: 1, edits: 1, linesAdded: 1, linesRemoved: 0 });

  test("a broken line is skipped and the rest of the log counts", async () => {
    writeLog(dir, "s1", [owner("s1", SECRETS.acme), '{"type":"user","origin":{"kind":"human"', said("s1", "m1", at(10, 9)), edited("s1", "e1", at(10, 9), ["+a"])]);
    expect(await collect()).toEqual({ records: [one], files: { read: 1, skipped: 0, unrecognised: 0 } });
  });
  test("a file of an unknown shape gives no counts, with its sub-agents, and the other files still count", async () => {
    whole();
    writeLog(dir, "s2", [owner("s2", SECRETS.acme), said("s2", "m2", at(10, 9)), edited("s2", "e2", at(10, 9), [], { structuredPatch: [{ changes: 3 }] })]);
    writeSubagentLog(dir, "s2", "one", [bySubagent(edited("s2", "sub-e", at(10, 9), ["+a"]))]);
    expect(await collect()).toEqual({ records: [one], files: { read: 1, skipped: 1, unrecognised: 1 } });
  });
  test("a sub-agent's log of an unknown shape gives no counts and its session still counts", async () => {
    whole();
    writeSubagentLog(dir, "s1", "one", [bySubagent(edited("s1", "sub-e", at(10, 9), ["+a"])), bySubagent(edited("s1", "sub-e2", at(10, 9), [], { structuredPatch: [7] }))]);
    expect(await collect()).toEqual({ records: [one], files: { read: 1, skipped: 0, unrecognised: 1 } });
  });
  test.skipIf(process.getuid?.() === 0)("a file that cannot be opened is skipped", async () => {
    whole();
    chmodSync(writeLog(dir, "s2", [owner("s2", SECRETS.acme), said("s2", "m2", at(10, 9))]), 0o000);
    expect(await collect()).toEqual({ records: [one], files: { read: 1, skipped: 1, unrecognised: 0 } });
  });
  test("an empty directory, a missing one and a file in its place give an empty list", async () => {
    const nothing = { records: [], files: { read: 0, skipped: 0, unrecognised: 0 } };
    expect(await collect()).toEqual(nothing);
    expect(await collect({ projectsDir: path.join(dir, "missing") })).toEqual(nothing);
    writeFileSync(path.join(dir, "a-file"), "x");
    expect(await collect({ projectsDir: path.join(dir, "a-file") })).toEqual(nothing);
  });
  test("a failure inside the reader gives an empty answer and is not thrown", async () => {
    whole();
    const failing = { get: () => { throw new Error("boom"); } } as unknown as typeof LOGINS;
    expect(await collect({ logins: failing })).toEqual({ records: [], files: { read: 0, skipped: 0, unrecognised: 0 } });
  });
  test("a day the server would refuse is left out", async () => {
    whole();
    const longAgo = new Date(2023, 11, 31, 12).toISOString();
    createdOn(writeLog(dir, "s2", [owner("s2", SECRETS.acme), said("s2", "m2", longAgo), said("s2", "m3", at(11, 9))]), longAgo);
    expect(await records()).toEqual([one, acmeDay(11, { sessions: 1, edits: 0, linesAdded: 0, linesRemoved: 0 })]);
  });
});
