import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { bySubagent, createdAt, createdOn, day, at, edited, makeProjectsDir, owner, removeProjectsDir, said, SECRETS, writeLog, writeSubagentLog } from "./activity.fixture.js";
import { FIRST_MESSAGE_GRACE_MS, readSessionLog, readSubagentLog, type ReadOptions, type SessionReading } from "./session-reader.js";

// The file's creation time against an entry's own: Claude Code creates the file just after the time it gives the first
// message, so that one message may be a little older than the file; and a file without a creation time proves nothing.

const S = "sess-heron-0003";
const CREATED = Date.parse("2026-11-10T03:00:10.000Z");
/** A moment so many milliseconds before the file was created, as a log writes it. */
const before = (ms: number) => new Date(CREATED - ms).toISOString();

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

type Entry = Record<string, unknown>;
async function readingOf(entries: Entry[], options: Partial<ReadOptions> = {}): Promise<SessionReading> {
  const file = createdOn(writeLog(dir, S, entries), new Date(CREATED).toISOString());
  const result = await readSessionLog(file, S, { createdAt, ...options });
  if (result.status !== "read") throw new Error(`the log was ${result.status}`);
  return result.reading;
}
const messages = async (entries: Entry[]) => (await readingOf(entries)).messages.map((m) => m.uuid);
const edits = async (entries: Entry[]) => (await readingOf(entries)).edits.map((e) => e.uuid);
const acme = owner(S, SECRETS.acme);

describe("the first message of a log may be a little older than the file", () => {
  test("the grace is 5 seconds", () => expect(FIRST_MESSAGE_GRACE_MS).toBe(5000));
  test.each([
    ["4 s older", 4000, ["m1"]],
    ["exactly 5 s older", 5000, ["m1"]],
    ["a millisecond more than 5 s older", 5001, []],
    ["6 s older", 6000, []],
  ])("%s", async (_name, ms, counted) => expect(await messages([acme, said(S, "m1", before(ms))])).toEqual(counted));

  test("a second message 4 s older than the file is a copy, as every later message is", async () => {
    expect(await messages([acme, said(S, "m1", before(4500)), said(S, "m2", before(4000)), said(S, "m3", before(1))])).toEqual(["m1"]);
    expect(await messages([acme, said(S, "m1", before(4000)), said(S, "m2", before(0))])).toEqual(["m1", "m2"]);
  });
  test("the first message is the first in the log, counted or not: a later one does not take its place", async () => {
    expect(await messages([acme, said(S, "m1", before(60_000)), said(S, "m2", before(4000))])).toEqual([]);
    expect(await messages([said(S, "m1", before(4000)), acme, said(S, "m2", before(3000))])).toEqual([]);
  });
  test("an edit 1 s older than the file is not counted, as the log's first entry or after the first message", async () => {
    expect(await edits([acme, edited(S, "e1", before(1000), ["+a"]), said(S, "m1", before(500))])).toEqual([]);
    expect(await messages([acme, edited(S, "e1", before(1000), ["+a"]), said(S, "m1", before(500))])).toEqual(["m1"]);
    expect(await edits([acme, said(S, "m1", before(4000)), edited(S, "e1", before(1000), ["+a"]), edited(S, "e2", before(0), ["+a"])])).toEqual(["e2"]);
  });
  test("an edit 1 s older than a sub-agent's log is not counted", async () => {
    const file = writeSubagentLog(dir, S, "one", [bySubagent(edited(S, "e1", before(1000), ["+a"])), bySubagent(edited(S, "e2", before(0), ["+a"]))]);
    const result = await readSubagentLog(createdOn(file, new Date(CREATED).toISOString()), S, { createdAt });
    expect(result).toMatchObject({ status: "read", reading: { edits: [{ uuid: "e2" }] } });
    expect(result.status === "read" && result.reading.edits).toHaveLength(1);
  });
});

describe("what was not counted is kept by its reason, an entry under one", () => {
  test("older than the file, before the owner entry, and nothing for what was counted", async () => {
    const got = await readingOf([said(S, "m0", before(90_000)), acme, said(S, "m1", before(60_000)), edited(S, "e1", before(1000), ["+a"]), said(S, "m2", before(0))]);
    expect(got.notCounted).toEqual({ noCreationTime: false, beforeOwner: ["m0"], olderThanFile: ["m1", "e1"], linesTooLong: 0 });
  });
});

describe("a file whose creation time the file system does not give", () => {
  const work = [acme, said(S, "m1", at(10, 9)), edited(S, "e1", at(11, 9), ["+a"])];
  test.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, undefined as unknown as number])(
    "(%d) gives no message and no edit; its owner and its days are still read",
    async (unknown) => {
      const got = await readingOf(work, { createdAt: async () => unknown });
      expect(got).toMatchObject({ owners: [SECRETS.acme], messages: [], edits: [], days: [day(10), day(11)] });
      expect(got.notCounted).toEqual({ noCreationTime: true, beforeOwner: [], olderThanFile: [], linesTooLong: 0 });
    },
  );
  test("with a creation time the same log is counted", async () => {
    const got = await readingOf(work, { createdAt: async () => 1 });
    expect(got).toMatchObject({ messages: [{ uuid: "m1" }], edits: [{ uuid: "e1" }] });
    expect(got.notCounted.noCreationTime).toBe(false);
  });
});
