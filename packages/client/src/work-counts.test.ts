import type { ActivityRecord } from "@teamusage/shared";
import { afterEach, expect, test, vi } from "vitest";
import type { ActivityDeps, ActivityResult } from "./activity/collect-activity.js";
import { nothingLeftOut } from "./activity/left-out.js";
import { work } from "./sync.work.fixture.js";
import { readWorkCounts, WORK_COUNTS_LEFT_OUT, WORK_COUNTS_QUICK_TIMEOUT_MS, WORK_COUNTS_TIMEOUT_MS, type Ask } from "./work-counts.js";

const NOW = new Date("2026-11-18T12:00:00Z");
const read = (records: ActivityRecord[], more: Partial<ActivityResult> = {}): ActivityResult => ({
  records, files: { read: 1, skipped: 0, unrecognised: 0 }, leftOut: { ...nothingLeftOut(), filesWithoutOwner: 7 }, ...more,
});
type Collect = (deps: Partial<ActivityDeps>) => Promise<ActivityResult>;
const depsWith = (collectActivity: Collect) => ({ collectActivity: vi.fn(collectActivity), now: () => NOW, log: vi.fn<(line: string) => void>() });

/** An ask for every log and every day, by a sync that waits, unless `over` says otherwise. */
const ask = (over: Partial<Ask> = {}): Ask => ({ readFrom: undefined, sendFrom: undefined, quiet: false, timeoutMs: WORK_COUNTS_TIMEOUT_MS, ...over });

afterEach(() => vi.useRealTimers());

test("all history: every log is read and every day is given, with the reader's tally", async () => {
  const deps = depsWith(async () => read([work("2025-03-01"), work("2026-11-17")]));
  const counts = await readWorkCounts(deps, ask());
  expect(counts).toEqual({ activity: [work("2025-03-01"), work("2026-11-17")], leftOut: { ...nothingLeftOut(), filesWithoutOwner: 7 } });
  const asked = deps.collectActivity.mock.calls[0]![0];
  expect([asked.modifiedSince, asked.daysNotOf, asked.now]).toEqual([undefined, undefined, NOW]);
  expect(deps.log).not.toHaveBeenCalled();
});

test("from a day: only logs changed since the start of the day before it are read, and only that day and later are given", async () => {
  const deps = depsWith(async () => read([work("2026-11-15"), work("2026-11-16"), work("2026-11-18")]));
  const counts = await readWorkCounts(deps, ask({ readFrom: "2026-11-16", sendFrom: "2026-11-16" }));
  expect(counts.activity).toEqual([work("2026-11-16"), work("2026-11-18")]);
  expect(deps.collectActivity.mock.calls[0]![0].modifiedSince).toBe(new Date(2026, 10, 15).getTime());
});

test("the days of another login are asked for by its organisation and given as days", async () => {
  const deps = depsWith(async () => read([], { otherLoginDays: ["2026-11-02"], oldestLogDay: "2026-10-20" }));
  const counts = await readWorkCounts(deps, ask({ daysNotOf: "org-current" }));
  expect(deps.collectActivity.mock.calls[0]![0].daysNotOf).toBe("org-current");
  expect(counts.otherLoginDays).toEqual(new Set(["2026-11-02"]));
  expect(counts.oldestLogDay).toBe("2026-10-20");
  expect("oldestLogDay" in (await readWorkCounts(depsWith(async () => read([], { otherLoginDays: [] })), ask({ daysNotOf: "org-current" })))).toBe(false);
});

test("every log may be read and only the later days given: the counts of the days before stay as they were sent", async () => {
  const deps = depsWith(async () => read([work("2026-10-01"), work("2026-11-15"), work("2026-11-16"), work("2026-11-18")]));
  const counts = await readWorkCounts(deps, ask({ sendFrom: "2026-11-16" }));
  expect(counts.activity).toEqual([work("2026-11-16"), work("2026-11-18")]);
  expect(deps.collectActivity.mock.calls[0]![0].modifiedSince).toBeUndefined();
});

test("only what the server would accept is given: a record with anything beside its eight fields is dropped whole", async () => {
  const leaky = { ...work("2026-11-17"), sessionId: "sess-1", cwd: "/Users/ann/work" } as ActivityRecord;
  const deps = depsWith(async () => read([leaky, work("2026-11-16", { account: { kind: "personal" } }), work("2026-11-15", { edits: -1 }), work("2026-11-14")]));
  expect((await readWorkCounts(deps, ask())).activity).toEqual([work("2026-11-14")]);
});

test("a reader that throws gives nothing and says so in one line, or in none when quiet", async () => {
  const failing = () => depsWith(async () => { throw new Error("/Users/ann/secret-path could not be read"); });
  const loud = failing();
  expect(await readWorkCounts(loud, ask({ daysNotOf: "org" }))).toEqual({});
  expect(loud.log.mock.calls).toEqual([[WORK_COUNTS_LEFT_OUT]]);
  const quiet = failing();
  expect(await readWorkCounts(quiet, ask({ quiet: true }))).toEqual({});
  expect(quiet.log).not.toHaveBeenCalled();
});

test.each([WORK_COUNTS_TIMEOUT_MS, WORK_COUNTS_QUICK_TIMEOUT_MS])("a reader that takes longer than the %i ms it was given is stopped and gives nothing", async (timeoutMs) => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  const deps = depsWith((asked) => {
    signal = asked.signal;
    return new Promise(() => {});
  });
  const reading = readWorkCounts(deps, ask({ timeoutMs }));
  await vi.advanceTimersByTimeAsync(timeoutMs - 1);
  expect(signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(await reading).toEqual({});
  expect(signal?.aborted).toBe(true);
  expect(deps.log.mock.calls).toEqual([[WORK_COUNTS_LEFT_OUT]]);
});

test("the two waits are the agreed ones: two minutes for a sync that waits, twenty seconds for one that does not", () => {
  expect([WORK_COUNTS_TIMEOUT_MS, WORK_COUNTS_QUICK_TIMEOUT_MS]).toEqual([120_000, 20_000]);
});

test("a reader that finishes in time leaves no timer behind", async () => {
  vi.useFakeTimers();
  await readWorkCounts(depsWith(async () => read([])), ask());
  expect(vi.getTimerCount()).toBe(0);
});
