import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  ACME, at, bySubagent, continuedIn, copiedInto, createdAt, createdOn, day, edited, LOGINS, makeProjectsDir, NOW, owner, removeProjectsDir, said,
  SECRETS, writeLog, writeSubagentLog,
} from "./activity.fixture.js";
import { collectActivity } from "./collect-activity.js";

// Company accounts only, for what a continuation copied too: the copies of another login's work never count as the
// company's, whatever became of the log they were copied from.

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
const acmeDay = (d: number, sessions: number, edits: number) =>
  ({ date: day(d), agent: "claude", account: ACME, sessions, edits, linesAdded: edits * 3, linesAddedExisting: edits * 3, linesRemoved: 0 });

/** The other login's work, in the session `s`: a message and an edit on the 10th. */
const earlier = (s: string) => [said(s, "m1", at(10, 9)), edited(s, "e1", at(10, 9, 5), ["+a", "+b", "+c"])];
/** The company's continuation of `source`, made on the 10th at 15:00: the copies, then its own work on the 11th. */
function writeContinuation(id: string, source: string, project?: string): void {
  const own = [said(id, "m2", at(11, 9)), edited(id, "e2", at(11, 9), ["+a", "+b", "+c"])];
  createdOn(writeLog(dir, id, [owner(id, SECRETS.acme), ...copiedInto(id, earlier(source)), ...own], project), at(10, 15));
}
const onlyItsOwn = [acmeDay(11, 1, 1)];

describe("work a company continuation copied from a personal session stays personal", () => {
  const personal = (s: string, link?: string) => [owner(s, SECRETS.home), ...earlier(s), ...(link ? [continuedIn(s, link, at(10, 15))] : [])];

  test("when the personal log is there and names the continuation", async () => {
    writeLog(dir, "s1", personal("s1", "s0-next"));
    writeContinuation("s0-next", "s1");
    expect(await collect()).toEqual({ records: onlyItsOwn, files: { read: 1, skipped: 1, unrecognised: 0 } });
  });
  test("when the personal log was deleted", async () => {
    writeContinuation("s0-next", "s1");
    expect(await collect()).toEqual({ records: onlyItsOwn, files: { read: 1, skipped: 0, unrecognised: 0 } });
  });
  test("when the personal log is of an unknown shape", async () => {
    writeLog(dir, "s1", ["42", ...personal("s1", "s0-next")]);
    writeContinuation("s0-next", "s1");
    expect(await collect()).toEqual({ records: onlyItsOwn, files: { read: 1, skipped: 0, unrecognised: 1 } });
  });
  test("when the personal log is in another project's folder", async () => {
    writeLog(dir, "s1", personal("s1", "s0-next"), "-another-project");
    writeContinuation("s0-next", "s1");
    expect((await collect()).records).toEqual(onlyItsOwn);
  });
  test.each([
    ["after", "s9-personal"],
    ["before", "s0-personal"],
  ])("when nothing links the two logs and the personal one's name sorts %s the company's", async (_order, id) => {
    writeLog(dir, id, personal(id));
    writeContinuation("s5-company", id);
    expect((await collect()).records).toEqual(onlyItsOwn);
  });
});

test.each([
  ["an organisation this machine was never logged into", [owner("s1", SECRETS.stranger)]],
  ["a login without an organisation", [owner("s1")]],
  ["a session without an owner entry", []],
])("work a company continuation copied from %s is not the company's, with that log there or deleted", async (_name, ownerEntries) => {
  writeContinuation("s0-next", "s1");
  expect((await collect()).records).toEqual(onlyItsOwn);
  writeLog(dir, "s1", [...ownerEntries, ...earlier("s1"), continuedIn("s1", "s0-next", at(10, 15))]);
  expect((await collect()).records).toEqual(onlyItsOwn);
});

test("a sub-agent's log copied into a company continuation's folder adds nothing; one the continuation started counts", async () => {
  writeContinuation("s0-next", "s1");
  createdOn(writeSubagentLog(dir, "s0-next", "old", [bySubagent(edited("s0-next", "sub-e1", at(10, 9), ["+a", "+b", "+c"]))]), at(10, 15));
  createdOn(writeSubagentLog(dir, "s0-next", "new", [bySubagent(edited("s0-next", "sub-e2", at(11, 10), ["+a", "+b", "+c"]))]), at(11, 10));
  expect(await collect()).toEqual({ records: [acmeDay(11, 1, 2)], files: { read: 3, skipped: 0, unrecognised: 0 } });
});

test("what a session held before its log first named the company is not the company's", async () => {
  writeLog(dir, "s1", [...earlier("s1"), owner("s1", SECRETS.acme), said("s1", "m2", at(11, 9)), edited("s1", "e2", at(11, 9), ["+a", "+b", "+c"])]);
  expect((await collect()).records).toEqual(onlyItsOwn);
});

test("where the file system does not say when a log was created, nothing can be proven and nothing is counted", async () => {
  writeLog(dir, "s1", [owner("s1", SECRETS.acme), ...earlier("s1")]);
  writeSubagentLog(dir, "s1", "one", [bySubagent(edited("s1", "sub-e1", at(10, 9), ["+a"]))]);
  expect((await collect({ createdAt: async () => 0 })).records).toEqual([]);
  expect((await collect()).records).toEqual([{ ...acmeDay(10, 1, 1), edits: 2, linesAdded: 4, linesAddedExisting: 4 }]);
});
