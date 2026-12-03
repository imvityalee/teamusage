import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  at, bySubagent, compacted, continuedIn, created, day, edited, makeProjectsDir, owner, ranShell, refused, removeProjectsDir, said,
  SECRETS, writeLog, writeSubagentLog,
} from "./activity.fixture.js";
import { readSessionLog, type SessionReading } from "./session-reader.js";

const S = "sess-heron-0001";
let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

type Line = Record<string, unknown> | string;
const read = (entries: Line[]) => readSessionLog(writeLog(dir, S, entries), S);
async function reading(entries: Line[]): Promise<SessionReading> {
  const result = await read(entries);
  if (result.status !== "read") throw new Error(`the log was ${result.status}`);
  return result.reading;
}
const unrecognised = async (entries: Line[]) => expect(await read(entries)).toEqual({ status: "unrecognised" });

test("a log gives its owner's organisation, the days of the person's messages and the applied edits", async () => {
  expect(
    await reading([
      owner(S, SECRETS.acme),
      said(S, "m1", at(10, 9)),
      edited(S, "e1", at(10, 9, 5), [" kept", "-old", "+new", "+more"]),
      owner(S, SECRETS.acme),
      said(S, "m2", at(11, 15)),
    ]),
  ).toEqual({
    organisationId: SECRETS.acme,
    continuedIn: [],
    messages: [{ uuid: "m1", day: day(10) }, { uuid: "m2", day: day(11) }],
    edits: [{ uuid: "e1", day: day(10), linesAdded: 2, linesRemoved: 1 }],
  });
});

test("a log without an owner entry has no organisation", async () =>
  expect((await reading([said(S, "m1", at(10, 9))])).organisationId).toBeNull());

describe("a person's message", () => {
  const messages = async (entry: Record<string, unknown>) => (await reading([owner(S, SECRETS.acme), entry])).messages;

  test("is told by its origin, or by the turn's origin where the log has no origin field", async () => {
    expect(await messages(said(S, "m1", at(10, 9)))).toHaveLength(1);
    expect(await messages(said(S, "m1", at(10, 9), { origin: undefined }))).toHaveLength(1);
  });
  test.each([
    ["an injected message", { isMeta: true }],
    ["a compaction summary", { isCompactSummary: true }],
    ["a task notification", { origin: { kind: "task-notification" } }],
    ["a message from another agent", { origin: { kind: "peer" }, turnOrigin: "peer" }],
    ["a prompt sent by a program", { origin: undefined, turnOrigin: "sdk" }],
    ["an entry that names no origin", { origin: undefined, turnOrigin: undefined }],
    ["an entry whose origin is not an object", { origin: "human", turnOrigin: undefined }],
    ["a sub-agent's entry", { isSidechain: true, agentId: "a1b2c3" }],
    ["an entry that carries a tool's result", { toolUseResult: { stdout: "" } }],
  ])("%s is not one", async (_name, over) => expect(await messages(said(S, "m1", at(10, 9), over))).toEqual([]));
  test("a compaction leaves no message of its own", async () =>
    expect(await messages(compacted(S, "c1", at(10, 9))[1]!)).toEqual([]));
});

describe("an applied edit", () => {
  const edits = async (...entries: Record<string, unknown>[]) => (await reading([owner(S, SECRETS.acme), ...entries])).edits;

  test("takes its lines from every hunk of the patch", async () => {
    const twoHunks = edited(S, "e1", at(10, 9), [], {
      structuredPatch: [
        { oldStart: 1, oldLines: 2, newStart: 1, newLines: 3, lines: ["+a", "+b", "-c", " d"] },
        { oldStart: 9, oldLines: 2, newStart: 10, newLines: 1, lines: ["-e", "-f", "+g", "\\ No newline at end of file"] },
      ],
    });
    expect(await edits(twoHunks)).toEqual([{ uuid: "e1", day: day(10), linesAdded: 3, linesRemoved: 3 }]);
  });
  test("of a new file has an empty patch and adds the lines of the file", async () =>
    expect(await edits(created(S, "e1", at(10, 9), "one\ntwo\r\nthree\n"))).toEqual([{ uuid: "e1", day: day(10), linesAdded: 4, linesRemoved: 0 }]));
  test("is not one when it was refused or failed", async () => expect(await edits(refused(S, "e1", at(10, 9)))).toEqual([]));
  test("is not one when the file was written with nothing changed", async () =>
    expect(await edits(edited(S, "e1", at(10, 9), [], { type: "update", structuredPatch: [] }))).toEqual([]));
  test("made by a sub-agent is read from the sub-agent's log", async () => {
    const file = writeSubagentLog(dir, S, "one", [bySubagent(said(S, "m1", at(10, 9))), bySubagent(edited(S, "e1", at(10, 9), ["+a"]))]);
    expect(await readSessionLog(file, S)).toEqual({
      status: "read",
      reading: { organisationId: null, continuedIn: [], messages: [], edits: [{ uuid: "e1", day: day(10), linesAdded: 1, linesRemoved: 0 }] },
    });
  });
});

test("a shell command and its result change nothing, whatever the command", async () => {
  const entries = [owner(S, SECRETS.acme), said(S, "m1", at(10, 9)), edited(S, "e1", at(10, 9), ["+a"])];
  expect(await reading([...entries, ...ranShell(S, "sh1", at(10, 10))])).toEqual(await reading(entries));
});

test("the day is this machine's day, on both sides of midnight", async () => {
  const { messages, edits } = await reading([
    owner(S, SECRETS.acme),
    said(S, "m1", at(10, 23, 59)),
    edited(S, "e1", at(10, 23, 59), ["+a"]),
    edited(S, "e2", at(11, 0, 1), ["+a"]),
    said(S, "m2", at(11, 0, 1)),
  ]);
  expect(messages.map((m) => m.day)).toEqual([day(10), day(11)]);
  expect(edits.map((e) => e.day)).toEqual([day(10), day(11)]);
});

test("the logs a session continues in are named", async () =>
  expect((await reading([owner(S, SECRETS.acme), continuedIn(S, "sess-next", at(10, 9))])).continuedIn).toEqual(["sess-next"]));

test("an entry under another session's id is left out", async () => {
  const other = "sess-other";
  const got = await reading([owner(S, SECRETS.acme), said(other, "m1", at(10, 9)), edited(other, "e1", at(10, 9), ["+a"]), owner(other, SECRETS.globex)]);
  expect(got).toEqual({ organisationId: SECRETS.acme, continuedIn: [], messages: [], edits: [] });
});

describe("a log that is not whole", () => {
  test("a broken line and an empty line are skipped", async () => {
    const half = JSON.stringify(said(S, "m9", at(12, 9))).slice(0, 80);
    const got = await reading([owner(S, SECRETS.acme), half, "", "   ", "{not json, but it says \"human\"}", said(S, "m1", at(10, 9))]);
    expect(got.messages).toEqual([{ uuid: "m1", day: day(10) }]);
  });
  test("an empty log is read and holds nothing", async () =>
    expect(await reading([])).toEqual({ organisationId: null, continuedIn: [], messages: [], edits: [] }));
  test("a file that is missing is unreadable", async () =>
    expect(await readSessionLog(path.join(dir, "missing.jsonl"), S)).toEqual({ status: "unreadable" }));
});

describe("a file of a shape the reader does not know gives nothing", () => {
  const good = [owner(S, SECRETS.acme), said(S, "m1", at(10, 9)), edited(S, "e1", at(10, 9), ["+a"])];

  test("lines that are not entries", async () => {
    await unrecognised(['["an", "array"]', ...good]);
    await unrecognised(['{"no":"type","kind":"human"}', ...good]);
    await unrecognised(["42", ...good]);
  });
  test("an owner entry without an organisation", async () => {
    await unrecognised([...good, { type: "session-owner", sessionId: S, accountUuid: SECRETS.account }]);
    await unrecognised([...good, { ...owner(S, SECRETS.acme), organizationUuid: "" }]);
  });
  test("owner entries that name two organisations", async () => unrecognised([...good, owner(S, SECRETS.globex)]));
  test("a patch that is not hunks of lines", async () => {
    await unrecognised([...good, edited(S, "e2", at(10, 9), [], { structuredPatch: [{ oldStart: 1, changes: "+a" }] })]);
    await unrecognised([...good, edited(S, "e2", at(10, 9), [], { structuredPatch: [{ lines: ["+a", 7] }] })]);
    await unrecognised([...good, edited(S, "e2", at(10, 9), [], { structuredPatch: ["+a"] })]);
    await unrecognised([...good, edited(S, "e2", at(10, 9), [], { type: "create", structuredPatch: [], content: undefined })]);
  });
  test("a message or an edit without its time or its id", async () => {
    await unrecognised([...good, said(S, "m2", "not a time")]);
    await unrecognised([...good, said(S, "m2", at(10, 9), { timestamp: undefined })]);
    await unrecognised([...good, { ...edited(S, "e2", at(10, 9), ["+a"]), uuid: undefined }]);
    await unrecognised([...good, { ...said(S, "m2", at(10, 9)), uuid: 7 }]);
  });
  test("a continuation that does not name its log", async () =>
    unrecognised([...good, { type: "continued-in", sessionId: S, timestamp: at(10, 9) }]));
});
