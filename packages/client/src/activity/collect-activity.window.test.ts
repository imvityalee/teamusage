import { utimesSync } from "node:fs";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  ACME, at, bySubagent, createdAt, day, edited, LOGINS, makeProjectsDir, NOW, owner, removeProjectsDir, said, SECRETS, writeLog, writeSubagentLog,
} from "./activity.fixture.js";
import { collectActivity } from "./collect-activity.js";

// What a sync asks of the reader besides the records: only the logs changed since a moment, the days of another
// login, and a way to stop it.

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

const collect = (ask: Parameters<typeof collectActivity>[0] = {}) => collectActivity({ projectsDir: dir, logins: LOGINS, now: NOW, createdAt, ...ask });
/** Sets when the file was last changed. */
const changedAt = (file: string, timestamp: string): string => {
  utimesSync(file, new Date(timestamp), new Date(timestamp));
  return file;
};
const acmeLog = (session: string, d: number) =>
  changedAt(writeLog(dir, session, [owner(session, SECRETS.acme), said(session, `uuid-${session}-m`, at(d, 9)), edited(session, `uuid-${session}-e`, at(d, 9), ["+a"])]), at(d, 10));
const counts = (d: number) => ({ date: day(d), agent: "claude", account: ACME, sessions: 1, edits: 1, linesAdded: 1, linesAddedExisting: 1, linesRemoved: 0 });

test("with `modifiedSince`, a log last changed before that moment is not read and one changed at it or after is", async () => {
  acmeLog("sess-old", 10);
  acmeLog("sess-edge", 12);
  acmeLog("sess-new", 14);
  const since = Date.parse(at(12, 10));
  const bounded = await collect({ modifiedSince: since });
  expect(bounded.records).toEqual([counts(12), counts(14)]);
  expect(bounded.files).toEqual({ read: 2, skipped: 0, unrecognised: 0 });
  expect((await collect()).records).toEqual([counts(10), counts(12), counts(14)]);
});

test("a session whose own log is older is still read when a sub-agent's log changed since", async () => {
  const s = "sess-old";
  acmeLog(s, 10);
  changedAt(writeSubagentLog(dir, s, "one", [bySubagent(edited(s, "uuid-sub-e", at(14, 9), ["+x", "+y"]))]), at(14, 9));
  const { records } = await collect({ modifiedSince: Date.parse(at(13, 0)) });
  expect(records).toEqual([counts(10), { ...counts(14), sessions: 0, linesAdded: 2, linesAddedExisting: 2 }]);
});

test("with `daysNotOf`, the days of the logs of another login come with the records; without it they do not", async () => {
  acmeLog("sess-acme", 10);
  writeLog(dir, "sess-globex", [owner("sess-globex", SECRETS.globex), said("sess-globex", "uuid-g", at(11, 9)), said("sess-globex", "uuid-g2", at(12, 9))]);
  writeLog(dir, "sess-home", [owner("sess-home", SECRETS.home), said("sess-home", "uuid-h", at(14, 9))]);
  const asked = await collect({ daysNotOf: SECRETS.acme });
  expect(asked.otherLoginDays).toEqual([day(11), day(12), day(14)]);
  expect(asked.oldestLogDay).toBe(day(10));
  expect(JSON.stringify(asked)).not.toContain(SECRETS.acme);
  const plain = await collect();
  expect(["otherLoginDays" in plain, "oldestLogDay" in plain]).toEqual([false, false]);
});

test("a reader that is stopped gives nothing: no record and no days", async () => {
  acmeLog("sess-acme", 10);
  const stopped = AbortSignal.abort();
  const result = await collect({ signal: stopped, daysNotOf: SECRETS.acme });
  expect(result.records).toEqual([]);
  expect(["otherLoginDays" in result, "oldestLogDay" in result]).toEqual([false, false]);
});
