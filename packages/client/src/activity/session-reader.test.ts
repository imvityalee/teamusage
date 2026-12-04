import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  answered, at, bySubagent, compacted, continuedIn, created, createdAt, day, edited, makeProjectsDir, notebookEdited, owner, ranShell, refused,
  removeProjectsDir, said, SECRETS, writeLog, writeSubagentLog,
} from "./activity.fixture.js";
import { readSessionLog, readSubagentLog, type SessionReading } from "./session-reader.js";

const S = "sess-heron-0001";
let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

type Line = Record<string, unknown> | string;
const read = (entries: Line[]) => readSessionLog(writeLog(dir, S, entries), S, { createdAt });
async function reading(entries: Line[]): Promise<SessionReading> {
  const result = await read(entries);
  if (result.status !== "read") throw new Error(`the log was ${result.status}`);
  return result.reading;
}
const ALL_COUNTED = { noCreationTime: false, beforeOwner: [], olderThanFile: [], linesTooLong: 0 };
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
    owners: [SECRETS.acme],
    continuedIn: [],
    messages: [{ uuid: "m1", day: day(10) }, { uuid: "m2", day: day(11) }],
    edits: [{ uuid: "e1", day: day(10), linesAdded: 2, linesAddedExisting: 2, linesRemoved: 1 }],
    days: [day(10), day(11)],
    notCounted: ALL_COUNTED,
  });
});

describe("the owner", () => {
  test("a log without an owner entry has none, and nothing in it is counted", async () =>
    expect(await reading([said(S, "m1", at(10, 9)), edited(S, "e1", at(10, 9), ["+a"])])).toMatchObject({ owners: [], messages: [], edits: [] }));
  test("an owner entry without an organisation is a login that has none", async () =>
    expect((await reading([owner(S), said(S, "m1", at(10, 9))])).owners).toEqual([null]));
  test("every organisation the owner entries name is kept, each once", async () => {
    const got = await reading([owner(S, SECRETS.acme), owner(S), owner(S, SECRETS.globex), owner(S, SECRETS.acme), owner(S)]);
    expect(got.owners).toEqual([SECRETS.acme, null, SECRETS.globex]);
  });
  test("what the log held before it first named its owner is not counted", async () => {
    const got = await reading([said(S, "m1", at(10, 9)), edited(S, "e1", at(10, 9), ["+a"]), owner(S, SECRETS.acme), said(S, "m2", at(10, 10)), edited(S, "e2", at(10, 10), ["+a"])]);
    expect(got.messages.map((m) => m.uuid)).toEqual(["m2"]);
    expect(got.edits.map((e) => e.uuid)).toEqual(["e2"]);
  });
});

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
    expect(await edits(twoHunks)).toEqual([{ uuid: "e1", day: day(10), linesAdded: 3, linesAddedExisting: 3, linesRemoved: 3 }]);
  });
  test("of a file written anew over an old one (a patch with hunks, type update) adds to a file that was there", async () =>
    expect(await edits(edited(S, "e1", at(10, 9), ["+a", "-b"], { type: "update", content: "a" }))).toEqual([
      { uuid: "e1", day: day(10), linesAdded: 1, linesAddedExisting: 1, linesRemoved: 1 },
    ]));
  // Claude Code's own total counts a new file as its content split on line ends: one more than its lines when the
  // content ends with a line end. The reader counts the same, so that linesAdded is that total.
  test.each([
    ["one\ntwo\r\nthree\n", 4],
    ["one\ntwo", 2],
    ["one", 1],
    ["\n", 2],
    ["", 0],
  ])("of a new file has an empty patch and adds the content's lines as Claude Code counts them (%j: %i)", async (content, lines) =>
    expect(await edits(created(S, "e1", at(10, 9), content))).toEqual([{ uuid: "e1", day: day(10), linesAdded: lines, linesAddedExisting: 0, linesRemoved: 0 }]));
  test.each(["replace", "insert", "delete"])("of a notebook cell (%s) is an edit of no lines: its result has no patch", async (edit_mode) =>
    expect(await edits(notebookEdited(S, "e1", at(10, 9), { edit_mode }))).toEqual([
      { uuid: "e1", day: day(10), linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 },
    ]));
  test.each([
    ["names an error", { error: "the cell was not found" }],
    ["names no known kind of change", { edit_mode: "rename" }],
    ["names no kind of change", { edit_mode: undefined }],
    ["names no kind of cell", { cell_type: undefined }],
  ])("a notebook result that %s is not one", async (_name, over) => expect(await edits(notebookEdited(S, "e1", at(10, 9), over))).toEqual([]));
  test("is not one when it was refused or failed", async () => expect(await edits(refused(S, "e1", at(10, 9)))).toEqual([]));
  test("is not one when the file was written with nothing changed", async () =>
    expect(await edits(edited(S, "e1", at(10, 9), [], { type: "update", structuredPatch: [] }))).toEqual([]));
  test("made by a sub-agent is read from the sub-agent's log", async () => {
    const file = writeSubagentLog(dir, S, "one", [bySubagent(said(S, "m1", at(10, 9))), bySubagent(edited(S, "e1", at(10, 9), ["+a"]))]);
    expect(await readSubagentLog(file, S, { createdAt })).toEqual({
      status: "read",
      reading: { owners: [], continuedIn: [], messages: [], edits: [{ uuid: "e1", day: day(10), linesAdded: 1, linesAddedExisting: 1, linesRemoved: 0 }], days: [], notCounted: ALL_COUNTED },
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
  expect(got).toMatchObject({ owners: [SECRETS.acme], continuedIn: [], messages: [], edits: [] });
});

describe("the days a log was written on", () => {
  test("are those of every entry, a turn of the model and a shell command's result too", async () => {
    const got = await reading([owner(S, SECRETS.acme), said(S, "m1", at(10, 23)), answered(S, "a1", at(11, 0, 5)), ...ranShell(S, "sh1", at(12, 9)), answered(S, "a2", at(12, 9))]);
    expect(got.days).toEqual([day(10), day(11), day(12)]);
  });
  test("are kept for a log without an owner entry too, and a line without a time adds none", async () =>
    expect((await reading([answered(S, "a1", at(10, 9)), { type: "mode", sessionId: S }, '{"uuid":"u1","timestamp":"not a time"}'])).days).toEqual([day(10)]));
});

describe("a log that is not whole", () => {
  test("a broken line and an empty line are skipped", async () => {
    const half = JSON.stringify(said(S, "m9", at(12, 9))).slice(0, 80);
    const got = await reading([owner(S, SECRETS.acme), half, "", "   ", "{not json, but it says \"human\"}", said(S, "m1", at(10, 9))]);
    expect(got.messages).toEqual([{ uuid: "m1", day: day(10) }]);
  });
  test("an empty log is read and holds nothing", async () =>
    expect(await reading([])).toEqual({ owners: [], continuedIn: [], messages: [], edits: [], days: [], notCounted: ALL_COUNTED }));
  test("a file that is missing is unreadable", async () =>
    expect(await readSessionLog(path.join(dir, "missing.jsonl"), S, { createdAt })).toEqual({ status: "unreadable" }));
});

describe("a file of a shape the reader does not know gives nothing", () => {
  const good = [owner(S, SECRETS.acme), said(S, "m1", at(10, 9)), edited(S, "e1", at(10, 9), ["+a"])];

  test("lines that are not entries", async () => {
    await unrecognised(['["an", "array"]', ...good]);
    await unrecognised(['{"no":"type","kind":"human"}', ...good]);
    await unrecognised(["42", ...good]);
  });
  test("an owner entry whose organisation is not an id", async () => {
    await unrecognised([...good, { ...owner(S, SECRETS.acme), organizationUuid: "" }]);
    await unrecognised([...good, { ...owner(S, SECRETS.acme), organizationUuid: 7 }]);
  });
  test("a patch that is not hunks of lines", async () => {
    await unrecognised([...good, edited(S, "e2", at(10, 9), [], { structuredPatch: [{ oldStart: 1, changes: "+a" }] })]);
    await unrecognised([...good, edited(S, "e2", at(10, 9), [], { structuredPatch: [{ lines: ["+a", 7] }] })]);
    await unrecognised([...good, edited(S, "e2", at(10, 9), [], { structuredPatch: ["+a"] })]);
    await unrecognised([...good, edited(S, "e2", at(10, 9), [], { type: "create", structuredPatch: [], content: undefined })]);
  });
  test("a message or an edit without its time or its id", async () => {
    await unrecognised([...good, said(S, "m2", "not a time")]);
    await unrecognised([...good, said(S, "m2", "2026-11-10T09:00:00.000")]); // no zone: the machine's would decide the moment
    await unrecognised([...good, edited(S, "e2", "2026-11-10", ["+a"])]);
    await unrecognised([...good, said(S, "m2", at(10, 9), { timestamp: Date.parse(at(10, 9)) })]);
    await unrecognised([...good, said(S, "m2", at(10, 9), { timestamp: undefined })]);
    await unrecognised([...good, { ...edited(S, "e2", at(10, 9), ["+a"]), uuid: undefined }]);
    await unrecognised([...good, { ...said(S, "m2", at(10, 9)), uuid: 7 }]);
  });
  test("a continuation that does not name its log", async () =>
    unrecognised([...good, { type: "continued-in", sessionId: S, timestamp: at(10, 9) }]));
});
