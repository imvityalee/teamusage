import { afterEach, expect, test, vi } from "vitest";
import type { AccountLabel } from "@teamusage/shared";
import type { ActivityDeps, ActivityResult } from "./activity/collect-activity.js";
import type { Config } from "./config.js";
import { readSyncWork, type WorkOptions } from "./sync-work.js";
import { ACME, reading, work } from "./sync.work.fixture.js";
import { WORK_COUNTS_LEFT_OUT, WORK_COUNTS_QUICK_TIMEOUT_MS, WORK_COUNTS_TIMEOUT_MS } from "./work-counts.js";

// What a sync asks of the session logs: every log twice in a config's life, its window otherwise, nothing when no log
// changed. Today is 2026-11-18; a config that synced on the 17th has a window from the 15th.

const NOW = new Date("2026-11-18T12:00:00Z");
const TODAY = "2026-11-18";
const OLD = "2026-10-20";
const EDGE = "2026-11-14"; // the day before the window
const FIRST = "2026-11-15"; // the first day of the window
const DAYS = [work(OLD), work(EDGE), work(FIRST), work(TODAY)];
const WINDOW_LOGS = new Date(2026, 10, 14).getTime(); // logs changed since the start of the day before the window
const ORGANISATION = "org-current";
const HOME: AccountLabel = { kind: "personal", plan: "max_5x" };

type Collect = (asked: Partial<ActivityDeps>) => Promise<ActivityResult>;
const depsWith = (collectActivity: Collect = async () => reading(DAYS, ["2026-11-03"], OLD), logsChanged = true) => ({
  collectActivity: vi.fn(collectActivity),
  claudeOrganisationId: vi.fn(() => ORGANISATION as string | undefined),
  logsChangedSince: vi.fn(async (_since: number) => logsChanged),
  now: () => NOW,
  log: vi.fn<(line: string) => void>(),
});
const SYNCED: Partial<Config> = { lastSuccessfulSync: "2026-11-17", claudeHistoryLabelled: true, workCountsBackfilled: true };
const WAITS: WorkOptions = { history: false, patient: true, dryRun: false, quiet: false };
const read = (deps: ReturnType<typeof depsWith>, cfg: Partial<Config>, opts: Partial<WorkOptions> = {}, claude: AccountLabel | null = ACME) =>
  readSyncWork(deps, cfg, { logins: { claude, codex: null }, today: TODAY }, { ...WAITS, ...opts });
const asked = (deps: ReturnType<typeof depsWith>) => deps.collectActivity.mock.calls[0]![0];
const dates = (work_: { activity?: { date: string }[] }) => work_.activity?.map((a) => a.date);

afterEach(() => vi.useRealTimers());

test("a config whose work counts were never sent whole: a waiting sync reads every log once and gives every day", async () => {
  const deps = depsWith();
  const got = await read(deps, { ...SYNCED, workCountsBackfilled: undefined });
  expect([asked(deps).modifiedSince, asked(deps).daysNotOf]).toEqual([undefined, undefined]);
  expect(dates(got)).toEqual([OLD, EDGE, FIRST, TODAY]);
  expect(got.state).toEqual({ logsReadAt: NOW.toISOString(), workCountsBackfilled: true });
  expect(deps.logsChangedSince).not.toHaveBeenCalled();
});

test("once they were, a sync reads the logs changed inside its window and gives the window's days", async () => {
  const deps = depsWith();
  const got = await read(deps, SYNCED);
  expect(asked(deps).modifiedSince).toBe(WINDOW_LOGS);
  expect(dates(got)).toEqual([FIRST, TODAY]);
  expect(got.state).toEqual({ logsReadAt: NOW.toISOString() });
});

test.each<[string, Partial<WorkOptions>]>([
  ["a dry run", { patient: false, dryRun: true }],
  ["a quiet, detached sync", { quiet: true }],
])("%s reads every log for a config that needs it, as a waiting sync does", async (_name, opts) => {
  const deps = depsWith();
  expect(dates(await read(deps, { lastSuccessfulSync: "2026-11-17" }, opts))).toEqual([OLD, EDGE, FIRST, TODAY]);
  expect(asked(deps).modifiedSince).toBeUndefined();
});

test("a sync that does not wait reads its window only, whatever the config still needs, and marks nothing as done", async () => {
  const deps = depsWith();
  const got = await read(deps, { lastSuccessfulSync: "2026-11-17" }, { patient: false });
  expect([asked(deps).modifiedSince, asked(deps).daysNotOf]).toEqual([WINDOW_LOGS, undefined]);
  expect(dates(got)).toEqual([FIRST, TODAY]);
  expect(got.state).toEqual({ logsReadAt: NOW.toISOString() });
  expect(deps.claudeOrganisationId).not.toHaveBeenCalled();
});

test("a first sync that does not wait reads the window a sync of today has: the logs changed since the 15th", async () => {
  const deps = depsWith();
  const got = await read(deps, {}, { patient: false });
  expect(asked(deps).modifiedSince).toBe(new Date(2026, 10, 15).getTime());
  expect(dates(got)).toEqual([TODAY]);
});

test.each<[string, Partial<WorkOptions>, number]>([
  ["waits", {}, WORK_COUNTS_TIMEOUT_MS],
  ["does not wait", { patient: false }, WORK_COUNTS_QUICK_TIMEOUT_MS],
])("a sync that %s gives the reader its own time, then goes on without work counts", async (_name, opts, timeoutMs) => {
  vi.useFakeTimers();
  const deps = depsWith(() => new Promise(() => {}));
  const pending = read(deps, {}, opts);
  await vi.advanceTimersByTimeAsync(timeoutMs - 1);
  expect(asked(deps).signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(await pending).toEqual({ state: {} });
  expect(asked(deps).signal?.aborted).toBe(true);
  expect(deps.log.mock.calls).toEqual([[WORK_COUNTS_LEFT_OUT]]);
});

test("a reader that fails marks nothing as done: the next waiting sync reads every log again", async () => {
  const deps = depsWith(async () => { throw new Error("no"); });
  expect(await read(deps, {})).toEqual({ state: {} });
});

test("when no log changed since the last read, the reader is not called and nothing is given or marked", async () => {
  const deps = depsWith(undefined, false);
  const got = await read(deps, { ...SYNCED, logsReadAt: "2026-11-17T09:30:00.000Z" });
  expect(deps.collectActivity).not.toHaveBeenCalled();
  expect(deps.logsChangedSince.mock.calls).toEqual([[Date.parse("2026-11-17T09:30:00.000Z")]]);
  expect(got).toEqual({ activity: [], state: {} });
});

test.each<[string, Partial<Config>, boolean]>([
  ["a log changed since", { ...SYNCED, logsReadAt: "2026-11-17T09:30:00.000Z" }, true],
  ["no read is known, whatever the logs' times", SYNCED, false],
  ["the time of the last read cannot be read, whatever the logs' times", { ...SYNCED, logsReadAt: "yesterday" }, false],
])("the window is read when %s", async (_name, cfg, logsChanged) => {
  expect(dates(await read(depsWith(undefined, logsChanged), cfg))).toEqual([FIRST, TODAY]);
});

test.each<[string, Partial<Config>]>([
  ["every day is still to send", { ...SYNCED, workCountsBackfilled: undefined }],
  ["the Claude history is still to label", { ...SYNCED, claudeHistoryLabelled: undefined }],
])("unchanged logs are read all the same while %s", async (_name, cfg) => {
  const deps = depsWith(undefined, false);
  await read(deps, { ...cfg, logsReadAt: "2026-11-17T09:30:00.000Z" });
  expect(asked(deps).modifiedSince).toBeUndefined();
  expect(deps.logsChangedSince).not.toHaveBeenCalled();
});

test("under a company login whose history was never labelled, the days of other logins are asked of every log", async () => {
  const deps = depsWith();
  const got = await read(deps, { lastSuccessfulSync: "2026-11-17" });
  expect([asked(deps).daysNotOf, asked(deps).modifiedSince]).toEqual([ORGANISATION, undefined]);
  expect(got.labelling).toEqual({ otherLoginDays: new Set(["2026-11-03"]), oldestLogDay: OLD });
});

test.each<[string, AccountLabel | null]>([
  ["a personal login", HOME],
  ["an API key", { kind: "api" }],
  ["no login", null],
])("under %s nothing is asked for a labelling pass, and the organisation is not even read", async (_name, claude) => {
  const deps = depsWith();
  const got = await read(deps, { ...SYNCED, claudeHistoryLabelled: undefined }, {}, claude);
  expect([asked(deps).daysNotOf, asked(deps).modifiedSince]).toEqual([undefined, WINDOW_LOGS]);
  expect(got.labelling).toBeUndefined(); // whatever the reader returned
  expect(deps.claudeOrganisationId).not.toHaveBeenCalled();
});

test.each<[string, Partial<Config>]>([
  ["--label-history labelled it", { ...SYNCED, claudeHistoryLabelled: undefined, historyLabelled: true }],
  ["a sync labelled it by itself", SYNCED],
])("a history that %s is not labelled again", async (_name, cfg) => {
  const deps = depsWith();
  const got = await read(deps, cfg);
  expect([asked(deps).daysNotOf, got.labelling]).toEqual([undefined, undefined]);
});

test("when the logs give no days of other logins (they could not say), nothing is labelled", async () => {
  const got = await read(depsWith(async () => reading(DAYS)), { lastSuccessfulSync: "2026-11-17" });
  expect(got.labelling).toBeUndefined();
});

test("a labelling pass after every day was sent reads every log and still gives the window's days only", async () => {
  const deps = depsWith();
  const got = await read(deps, { ...SYNCED, claudeHistoryLabelled: undefined });
  expect([asked(deps).daysNotOf, asked(deps).modifiedSince]).toEqual([ORGANISATION, undefined]);
  expect(dates(got)).toEqual([FIRST, TODAY]);
  expect(got.state).toEqual({ logsReadAt: NOW.toISOString() });
});

test("--label-history after every day was sent reads and gives the window only: older counts are not replaced by partial ones", async () => {
  const deps = depsWith();
  const got = await read(deps, { ...SYNCED, claudeHistoryLabelled: undefined }, { history: true });
  expect([asked(deps).daysNotOf, asked(deps).modifiedSince]).toEqual([undefined, WINDOW_LOGS]);
  expect(dates(got)).toEqual([FIRST, TODAY]);
});

test("--label-history of a config whose work counts were never sent whole sends every day, as any waiting sync would", async () => {
  const deps = depsWith();
  const got = await read(deps, { lastSuccessfulSync: "2026-11-17" }, { history: true });
  expect(asked(deps).daysNotOf).toBeUndefined();
  expect(dates(got)).toEqual([OLD, EDGE, FIRST, TODAY]);
  expect(got.state.workCountsBackfilled).toBe(true);
});
