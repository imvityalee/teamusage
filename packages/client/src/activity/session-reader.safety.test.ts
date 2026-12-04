import { appendFileSync, chmodSync, statSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  at, bySubagent, copiedInto, createdAt, createdOn, day, edited, makeProjectsDir, owner, removeProjectsDir, said, SECRETS, writeLog, writeSubagentLog,
} from "./activity.fixture.js";
import { MAX_LINE_CHARS } from "./log-lines.js";
import { readSessionLog, readSubagentLog, type ReadOptions, type SessionReading } from "./session-reader.js";

// What a log proves by itself: an entry older than the file was copied into it; a line too long to hold is passed over.

const S = "sess-heron-0002";
let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

async function readingOf(file: string, options: Partial<ReadOptions> = {}): Promise<SessionReading> {
  const result = await readSessionLog(file, S, { createdAt, ...options });
  if (result.status !== "read") throw new Error(`the log was ${result.status}`);
  return result.reading;
}
const uuids = (reading: SessionReading) => [...reading.messages, ...reading.edits].map((e) => e.uuid);

describe("an entry older than the log file was copied into it and is not counted", () => {
  const copies = copiedInto(S, [said("sess-source", "m1", at(10, 9)), edited("sess-source", "e1", at(10, 9, 30), ["+a"])]);
  const own = [said(S, "m2", at(10, 15, 1)), edited(S, "e2", at(11, 9), ["+a"])];

  test("whatever the log's owner; the days of the log are those of all its entries, the copies' too", async () => {
    const got = await readingOf(createdOn(writeLog(dir, S, [owner(S, SECRETS.acme), ...copies, ...own]), at(10, 15)));
    expect(uuids(got)).toEqual(["m2", "e2"]);
    expect(got.days).toEqual([day(10), day(11)]);
    const later = await readingOf(createdOn(writeLog(dir, S, [owner(S, SECRETS.acme), ...copies, ...own]), at(10, 20)));
    expect(uuids(later)).toEqual(["e2"]);
    expect(later.days).toEqual([day(10), day(11)]);
  });
  test("an entry written at the moment the file was created is the log's own; a second earlier it is a copy", async () => {
    const entries = [owner(S, SECRETS.acme), edited(S, "e1", "2026-11-10T03:00:00.000Z", ["+a"]), edited(S, "e2", "2026-11-10T03:00:01.000Z", ["+a"])];
    expect(uuids(await readingOf(createdOn(writeLog(dir, S, entries), "2026-11-10T03:00:01.000Z")))).toEqual(["e2"]);
    expect(uuids(await readingOf(createdOn(writeLog(dir, S, entries), "2026-11-10T03:00:00.000Z")))).toEqual(["e1", "e2"]);
  });
  test("in a sub-agent's log too", async () => {
    const file = writeSubagentLog(dir, S, "one", [bySubagent(edited(S, "e1", at(10, 9), ["+a"])), bySubagent(edited(S, "e2", at(10, 16), ["+a"]))]);
    const result = await readSubagentLog(createdOn(file, at(10, 15)), S, { createdAt });
    expect(result).toMatchObject({ status: "read", reading: { edits: [{ uuid: "e2" }] } });
  });
  test("without a clock of the test's, the time is the file's own: an entry from before the file is a copy", async () => {
    const file = writeLog(dir, S, [owner(S, SECRETS.acme), said(S, "m1", "2001-01-01T12:00:00.000Z"), said(S, "m2", "2099-01-01T12:00:00.000Z")]);
    // On a file system that keeps no creation time nothing can be proven, so nothing is counted.
    const proven = statSync(file).birthtimeMs > 0 ? ["m2"] : [];
    expect(uuids(await readingOf(file, { createdAt: undefined }))).toEqual(proven);
    const farFuture = new Date("2100-01-01T00:00:00.000Z");
    utimesSync(file, farFuture, farFuture); // the time of the last change is not the time of creation
    expect(uuids(await readingOf(file, { createdAt: undefined }))).toEqual(proven);
  });
  test("a file changed after an entry was written is not younger for it: the entry still counts", async () => {
    const file = writeLog(dir, S, [owner(S, SECRETS.acme)]);
    await new Promise((done) => setTimeout(done, 20));
    appendFileSync(file, JSON.stringify(edited(S, "e1", new Date().toISOString(), ["+a"])) + "\n");
    await new Promise((done) => setTimeout(done, 20));
    chmodSync(file, 0o600); // a change of the file's status, later than the entry
    const { birthtimeMs, ctimeMs } = statSync(file);
    // A file system that keeps no creation time gives 0 or the time of that change: then nothing is proven.
    const proven = birthtimeMs > 0 && birthtimeMs < ctimeMs ? ["e1"] : [];
    expect(uuids(await readingOf(file, { createdAt: undefined }))).toEqual(proven);
  });
});

describe("a line longer than the reader holds", () => {
  const LIMIT = 300_000; // above a stream's chunk (65,536), so a long line spans several
  const padded = (uuid: string, chars: number) => JSON.stringify(said(S, uuid, at(10, 9), { padding: "x".repeat(chars) }));
  const read = (lines: string[], end = "\n") => {
    const file = path.join(dir, `${S}.jsonl`);
    writeFileSync(file, lines.join("\n") + end);
    return readingOf(file, { maxLineChars: LIMIT });
  };
  const first = JSON.stringify(owner(S, SECRETS.acme));
  const m = (uuid: string) => JSON.stringify(said(S, uuid, at(10, 9)));

  test("is passed over, and the lines before and after it are read", async () => {
    const long = padded("m-long", LIMIT);
    expect(long.length).toBeGreaterThan(LIMIT);
    expect(uuids(await read([first, m("m1"), long, m("m2"), long, long, m("m3")]))).toEqual(["m1", "m2", "m3"]);
  });
  test("is passed over as the first and as the last line, with or without a line end", async () => {
    expect(uuids(await read([padded("m-long", LIMIT), first, m("m1")]))).toEqual(["m1"]);
    expect(uuids(await read([first, m("m1"), padded("m-long", LIMIT)]))).toEqual(["m1"]);
    expect(uuids(await read([first, m("m1"), padded("m-long", LIMIT)], ""))).toEqual(["m1"]);
  });
  test("a line of exactly the limit is read, and one character more is not", async () => {
    const overhead = padded("m-edge", 0).length;
    const atLimit = padded("m-edge", LIMIT - overhead);
    expect(atLimit.length).toBe(LIMIT);
    expect(uuids(await read([first, atLimit, m("m2")]))).toEqual(["m-edge", "m2"]);
    expect(uuids(await read([first, padded("m-edge", LIMIT - overhead + 1), m("m2")]))).toEqual(["m2"]);
  });
  test("the limit is far above the longest line of a real log and far below what a text can hold", () =>
    expect(MAX_LINE_CHARS).toBe(64 * 1024 * 1024));
});
