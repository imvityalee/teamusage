import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { saveConfig, updateConfigFile } from "./config.js";
import { handleTool, resetSyncThrottle } from "./mcp.js";
import { INVITE, deps as baseDeps, makeConfigHome, many, removeConfigHome, type DepsOverride } from "./sync.fixture.js";
import { ACME, reading, savedConfig as saved, work } from "./sync.work.fixture.js";
import { sync } from "./sync.js";
import { startServer, type TestServer } from "./test-server.js";

// The work counts of every day the logs hold are sent once for a config, by a sync that waits; after that a sync sends
// its window, and reads the logs only when one changed. Today is 2026-11-18 (the fixture's clock); the server is real.

const OLD = "2026-10-20";
const EDGE = "2026-11-14";
const FIRST = "2026-11-15"; // the first day of the window of a config that synced on the 17th
const TODAY = "2026-11-18";
const NOW = "2026-11-18T12:00:00.000Z";
const WINDOW_LOGS = new Date(2026, 10, 14).getTime();
const DAYS = [work(OLD), work(EDGE), work(FIRST), work(TODAY)];

let home: string;
let srv: TestServer;
let fetchSpy: MockInstance<typeof fetch>;
beforeEach(async () => {
  home = makeConfigHome();
  srv = await startServer(INVITE);
  fetchSpy = vi.spyOn(globalThis, "fetch");
  resetSyncThrottle();
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await srv.close();
  removeConfigHome(home);
});

const deps = (over: DepsOverride = {}) => baseDeps(srv.url, { collectActivity: vi.fn(async () => reading(DAYS)), logsChangedSince: vi.fn(async () => true), ...over });
const sentDays = () =>
  fetchSpy.mock.calls.filter(([url]) => String(url).endsWith("/api/usage")).flatMap(([, init]) => (JSON.parse(String(init?.body)).activity ?? []).map((a: { date: string }) => a.date));
const storedDays = () => srv.db.prepare("select date from activity order by date").pluck().all();
/** A machine that synced yesterday with the client before work counts: registered, its Claude history labelled by hand. */
async function syncedBeforeTheUpdate(): Promise<void> {
  await sync({ patient: false, deps: deps({ collectActivity: async () => reading() }) });
  updateConfigFile({ lastSuccessfulSync: "2026-11-17", historyLabelled: true, logsReadAt: undefined });
  fetchSpy.mockClear();
}

test("a config with its history labelled and its work counts never sent whole sends every day once; the next sync reads only its window", async () => {
  await syncedBeforeTheUpdate();
  expect(saved().workCountsBackfilled).toBeUndefined();
  const first = deps();
  await sync({ deps: first });
  expect(first.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ modifiedSince: undefined, daysNotOf: undefined }));
  expect(sentDays()).toEqual([OLD, EDGE, FIRST, TODAY]);
  expect(storedDays()).toEqual([OLD, EDGE, FIRST, TODAY]);
  expect([saved().workCountsBackfilled, saved().logsReadAt]).toEqual([true, NOW]);

  fetchSpy.mockClear();
  const second = deps();
  await sync({ deps: second });
  expect(second.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ modifiedSince: new Date(2026, 10, 15).getTime() }));
  expect(sentDays()).toEqual([TODAY]); // the window of a config that synced today starts on the 16th
});

test("the days sent once are marked only when the upload succeeded, and not when the logs could not be read", async () => {
  await syncedBeforeTheUpdate();
  fetchSpy.mockRejectedValueOnce(new Error("the network is down"));
  await expect(sync({ deps: deps() })).rejects.toThrow();
  expect([saved().workCountsBackfilled, saved().logsReadAt]).toEqual([undefined, undefined]);
  await sync({ deps: deps({ collectActivity: async () => { throw new Error("no"); } }) });
  expect([saved().workCountsBackfilled, saved().logsReadAt, saved().lastSuccessfulSync]).toEqual([undefined, undefined, TODAY]);
  await sync({ deps: deps() });
  expect([saved().workCountsBackfilled, storedDays()]).toEqual([true, [OLD, EDGE, FIRST, TODAY]]);
});

test("a dry run shows every day it would send and marks nothing", async () => {
  await syncedBeforeTheUpdate();
  const d = deps();
  await sync({ dryRun: true, deps: d });
  const body = JSON.parse(d.log.mock.calls.map(([line]) => line).find((line) => line.startsWith("{"))!);
  expect(body.activity.map((a: { date: string }) => a.date)).toEqual([OLD, EDGE, FIRST, TODAY]);
  expect([saved().workCountsBackfilled, fetchSpy.mock.calls.length]).toEqual([undefined, 0]);
});

test("the MCP tool's sync reads its window only and leaves the days of before to a sync that waits", async () => {
  await syncedBeforeTheUpdate();
  const tool = deps();
  expect((await handleTool("sync_usage", {}, tool)).isError).toBeUndefined();
  expect(tool.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ modifiedSince: WINDOW_LOGS, daysNotOf: undefined }));
  expect([sentDays(), saved().workCountsBackfilled]).toEqual([[FIRST, TODAY], undefined]);
  await sync({ quiet: true, deps: deps() }); // as the detached sync of a session start runs
  expect([storedDays(), saved().workCountsBackfilled]).toEqual([[OLD, EDGE, FIRST, TODAY], true]);
});

test("the MCP tool's first sync does not label the history or read every log, whatever the login", async () => {
  const tool = deps({ accounts: () => ({ claude: ACME, codex: null }), claudeOrganisationId: () => "org-current" });
  expect((await handleTool("sync_usage", {}, tool)).isError).toBeUndefined();
  expect(tool.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ modifiedSince: new Date(2026, 10, 15).getTime(), daysNotOf: undefined }));
  expect([sentDays(), saved().workCountsBackfilled, saved().claudeHistoryLabelled]).toEqual([[TODAY], undefined, undefined]);
});

test("--label-history after every day was sent sends the window's work counts only: older days keep what the server has", async () => {
  await syncedBeforeTheUpdate();
  await sync({ deps: deps() });
  updateConfigFile({ lastSuccessfulSync: "2026-11-17" });
  fetchSpy.mockClear();
  const partial = [work(OLD, { edits: 1 }), work(EDGE, { edits: 1 }), work(FIRST, { edits: 31 }), work(TODAY, { edits: 32 })];
  const explicit = deps({ collectActivity: vi.fn(async () => reading(partial)) });
  await sync({ labelHistory: true, deps: explicit });
  expect(explicit.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ modifiedSince: WINDOW_LOGS }));
  expect(sentDays()).toEqual([FIRST, TODAY]);
  expect(srv.db.prepare("select date, edits from activity order by date").all()).toEqual([
    { date: OLD, edits: 30 }, { date: EDGE, edits: 30 }, { date: FIRST, edits: 31 }, { date: TODAY, edits: 32 },
  ]);
});

test("a sync does not read the logs when none changed since the last read of a successful sync", async () => {
  await sync({ deps: deps() });
  expect(saved().logsReadAt).toBe(NOW);
  fetchSpy.mockClear();
  const unchanged = deps({ logsChangedSince: vi.fn(async () => false) });
  expect(await sync({ deps: unchanged })).toMatchObject({ records: 3 });
  expect(unchanged.collectActivity).not.toHaveBeenCalled();
  expect(unchanged.logsChangedSince).toHaveBeenCalledWith(Date.parse(NOW));
  expect(sentDays()).toEqual([]);
  const changed = deps();
  await sync({ deps: changed });
  expect(changed.collectActivity).toHaveBeenCalledTimes(1);
});

test("a sync whose token the server refuses registers again and sends all usage, with the work counts it read the first time", async () => {
  saveConfig({
    serverUrl: srv.url, name: "Ann", email: "ann@example.com", token: "tok-the-server-forgot", tokenServerUrl: srv.url, tokenEmail: "ann@example.com",
    inviteCode: INVITE, lastSuccessfulSync: "2026-11-17", workCountsBackfilled: true,
  });
  const collect = vi.fn(async (since?: string) => (since === undefined ? many(5) : many(2)));
  const d = deps({ env: {}, collect });
  expect(await sync({ deps: d })).toMatchObject({ records: 5, stored: 5 });
  expect(collect.mock.calls).toEqual([["2026-11-15"], [undefined]]);
  expect(d.collectActivity).toHaveBeenCalledTimes(1);
  expect(storedDays()).toEqual([FIRST, TODAY]);
});
