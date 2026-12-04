import type { ActivityRecord } from "@teamusage/shared";
import { afterEach, expect, test, vi } from "vitest";
import type { ActivityDeps, ActivityResult } from "./activity/collect-activity.js";
import { nothingLeftOut } from "./activity/left-out.js";
import { readWorkCounts, WORK_COUNTS_LEFT_OUT, WORK_COUNTS_TIMEOUT_MS } from "./work-counts.js";

const NOW = new Date("2026-11-18T12:00:00Z");
const work = (date: string, over: object = {}): ActivityRecord => ({
  date, agent: "claude", account: { kind: "team", org: "Acme" }, sessions: 1, edits: 2, linesAdded: 3, linesAddedExisting: 1, linesRemoved: 4, ...over,
});
const read = (records: ActivityRecord[], more: Partial<ActivityResult> = {}): ActivityResult => ({
  records, files: { read: 1, skipped: 0, unrecognised: 0 }, leftOut: { ...nothingLeftOut(), filesWithoutOwner: 7 }, ...more,
});
type Collect = (deps: Partial<ActivityDeps>) => Promise<ActivityResult>;
const depsWith = (collectActivity: Collect) => ({ collectActivity: vi.fn(collectActivity), now: () => NOW, log: vi.fn<(line: string) => void>() });

afterEach(() => vi.useRealTimers());

test("all history: every log is read and every day is given, with the reader's tally", async () => {
  const deps = depsWith(async () => read([work("2025-03-01"), work("2026-11-17")]));
  const counts = await readWorkCounts(deps, { since: undefined, quiet: false });
  expect(counts).toEqual({ activity: [work("2025-03-01"), work("2026-11-17")], leftOut: { ...nothingLeftOut(), filesWithoutOwner: 7 } });
  const asked = deps.collectActivity.mock.calls[0]![0];
  expect([asked.modifiedSince, asked.daysNotOf, asked.now]).toEqual([undefined, undefined, NOW]);
  expect(deps.log).not.toHaveBeenCalled();
});

test("from a day: only logs changed since the start of the day before it are read, and only that day and later are given", async () => {
  const deps = depsWith(async () => read([work("2026-11-15"), work("2026-11-16"), work("2026-11-18")]));
  const counts = await readWorkCounts(deps, { since: "2026-11-16", quiet: false });
  expect(counts.activity).toEqual([work("2026-11-16"), work("2026-11-18")]);
  expect(deps.collectActivity.mock.calls[0]![0].modifiedSince).toBe(new Date(2026, 10, 15).getTime());
});

test("the days of another login are asked for by its organisation and given as days", async () => {
  const deps = depsWith(async () => read([], { otherLoginDays: ["2026-11-02"] }));
  const counts = await readWorkCounts(deps, { since: undefined, daysNotOf: "org-current", quiet: false });
  expect(deps.collectActivity.mock.calls[0]![0].daysNotOf).toBe("org-current");
  expect(counts.otherLoginDays).toEqual(new Set(["2026-11-02"]));
});

test("only what the server would accept is given: a record with anything beside its eight fields is dropped whole", async () => {
  const leaky = { ...work("2026-11-17"), sessionId: "sess-1", cwd: "/Users/ann/work" } as ActivityRecord;
  const deps = depsWith(async () => read([leaky, work("2026-11-16", { account: { kind: "personal" } }), work("2026-11-15", { edits: -1 }), work("2026-11-14")]));
  expect((await readWorkCounts(deps, { since: undefined, quiet: false })).activity).toEqual([work("2026-11-14")]);
});

test("a reader that throws gives nothing and says so in one line, or in none when quiet", async () => {
  const failing = () => depsWith(async () => { throw new Error("/Users/ann/secret-path could not be read"); });
  const loud = failing();
  expect(await readWorkCounts(loud, { since: undefined, daysNotOf: "org", quiet: false })).toEqual({});
  expect(loud.log.mock.calls).toEqual([[WORK_COUNTS_LEFT_OUT]]);
  const quiet = failing();
  expect(await readWorkCounts(quiet, { since: undefined, quiet: true })).toEqual({});
  expect(quiet.log).not.toHaveBeenCalled();
});

test("a reader that takes too long is stopped and gives nothing", async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  const deps = depsWith((asked) => {
    signal = asked.signal;
    return new Promise(() => {});
  });
  const reading = readWorkCounts(deps, { since: undefined, quiet: false });
  await vi.advanceTimersByTimeAsync(WORK_COUNTS_TIMEOUT_MS - 1);
  expect(signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(await reading).toEqual({});
  expect(signal?.aborted).toBe(true);
  expect(deps.log.mock.calls).toEqual([[WORK_COUNTS_LEFT_OUT]]);
});

test("a reader that finishes in time leaves no timer behind", async () => {
  vi.useFakeTimers();
  await readWorkCounts(depsWith(async () => read([])), { since: undefined, quiet: false });
  expect(vi.getTimerCount()).toBe(0);
});
