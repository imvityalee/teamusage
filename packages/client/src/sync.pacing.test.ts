import { readFileSync, statSync, utimesSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HOSTED_CAPS } from "../../server/src/team-limits.js";
import { configPath, type Config } from "./config.js";
import { handleTool, resetSyncThrottle } from "./mcp.js";
import { deps as baseDeps, envFor, makeConfigHome, many, removeConfigHome, type DepsOverride } from "./sync.fixture.js";
import { lockPath } from "./sync-lock.js";
import { sync, type SyncResult } from "./sync.js";
import { countRows, startHostedServer, type HostedTestServer } from "./test-server.js";

const TOO_MANY_UPLOADS = "server responded 429: too many uploads; try again in a minute";
const WAIT_LINE = "The server asked to wait 60 s before more is sent; waiting.";

let home: string;
let srv: HostedTestServer;
let clock: number;
/** The server's clock moves by the milliseconds a sync asks to wait; nothing waits for real. */
const advanceClock = vi.fn(async (ms: number) => {
  clock += ms;
});
const serverClock = () => clock;

/** The dependencies of a sync against `server`, whose "Every member" team its environment holds the code of. */
const depsFor = (server: HostedTestServer, over: DepsOverride = {}) =>
  baseDeps(server.url, { env: envFor(server.url, { TEAMUSAGE_INVITE_CODE: server.members.code }), ...over });
const deps = (over: DepsOverride = {}) => depsFor(srv, over);
const count = (table: string) => countRows(srv.db, table);
const readFile = (): Config => JSON.parse(readFileSync(configPath(), "utf8"));

beforeEach(async () => {
  home = makeConfigHome();
  clock = Date.parse("2026-11-18T12:00:00Z");
  advanceClock.mockClear();
  srv = await startHostedServer({ uploadsPerMinute: 2 }, serverClock);
});
afterEach(async () => {
  resetSyncThrottle();
  vi.unstubAllEnvs();
  await srv.close();
  removeConfigHome(home);
});

test("a first sync larger than a minute's uploads finishes in one run", async () => {
  const d = deps({ collect: async () => many(1700), sleep: advanceClock });   // 4 requests, 2 a minute
  expect(await sync({ deps: d })).toMatchObject({ records: 1700, stored: 1700, kept: 0 });
  expect(count("usage")).toBe(1700);
  expect(readFile().lastSuccessfulSync).toBe("2026-11-18");
});

test("a sync that is not quiet says that it waits, once for each wait", async () => {
  const d = deps({ collect: async () => many(1700), sleep: advanceClock });
  await sync({ deps: d });
  expect(advanceClock.mock.calls).toEqual([[61_000]]);
  expect(d.log.mock.calls.filter(([line]) => line === WAIT_LINE)).toHaveLength(1);
});

test("with patient: false the same collection ends at the first refusal", async () => {
  const d = deps({ collect: async () => many(1700), sleep: advanceClock });
  await expect(sync({ patient: false, deps: d })).rejects.toThrow(TOO_MANY_UPLOADS);
  expect(advanceClock).not.toHaveBeenCalled();
  expect(count("usage")).toBe(1000);
  expect(readFile().lastSuccessfulSync).toBeUndefined();
});

test("a quiet sync waits and logs nothing", async () => {
  const d = deps({ collect: async () => many(1700), sleep: advanceClock });
  expect(await sync({ quiet: true, deps: d })).toMatchObject({ stored: 1700 });
  expect(advanceClock).toHaveBeenCalledTimes(1);
  expect(d.log).not.toHaveBeenCalled();
});

test("a team over its day's rows ends the sync at once with the server's text", async () => {
  const team = { ...HOSTED_CAPS, rowsAddedPerDay: 1000, storageLow: () => false };
  const daily = await startHostedServer({ team }, serverClock);
  try {
    const d = depsFor(daily, { collect: async () => many(1700), sleep: advanceClock });
    await expect(sync({ deps: d })).rejects.toThrow("server responded 429: this team has added too many usage rows today; try again tomorrow");
    expect(advanceClock).not.toHaveBeenCalled();
    expect(countRows(daily.db, "usage")).toBe(1000);
  } finally {
    await daily.close();
  }
});

test("sync_usage over MCP does not wait", async () => {
  const d = deps({ collect: async () => many(1700), sleep: advanceClock });
  const r = await handleTool("sync_usage", {}, { ...d, nowMs: () => clock });
  expect(r).toEqual({ text: `server error: ${TOO_MANY_UPLOADS}`, isError: true });
  expect(advanceClock).not.toHaveBeenCalled();
  expect(count("usage")).toBe(1000);
});

test("a sync whose collection took nine minutes keeps its lock through its first wait", async () => {
  let secondSync: SyncResult | undefined;
  const collect = async () => {
    // The lock's age is measured on the real clock (acquireLock reads Date.now()), so the test ages the lock on it too.
    const nineMinutesAgo = new Date(Date.now() - 9 * 60 * 1000);
    utimesSync(lockPath(), nineMinutesAgo, nineMinutesAgo);
    return many(1700);
  };
  const sleep = vi.fn(async (ms: number) => {
    clock += ms;
    // This wait passes no real time, so the time it would take is shown by moving the lock's time back by it.
    const mtime = statSync(lockPath()).mtimeMs - ms;
    utimesSync(lockPath(), mtime / 1000, mtime / 1000);
    secondSync = await sync({ deps: deps({ sleep: advanceClock }) });
  });
  expect(await sync({ deps: deps({ collect, sleep }) })).toMatchObject({ stored: 1700 });
  expect(sleep).toHaveBeenCalledTimes(1);
  expect(secondSync).toMatchObject({ skipped: true });
});

test("while a sync waits a second sync is skipped, because each wait sets the lock's time to now", async () => {
  // 2,500 records: five requests, two a minute, so two waits. The second sync starts during the second wait.
  let atSecondWait = () => {};
  const secondWait = new Promise<void>((resolve) => (atSecondWait = resolve));
  let releaseFirst = () => {};
  const firstMayGoOn = new Promise<void>((resolve) => (releaseFirst = resolve));
  let lockAgeAtSecondWait = Number.NaN;
  const sleep = vi.fn(async (ms: number) => {
    clock += ms;
    if (sleep.mock.calls.length === 1) {
      // The lock's age is measured on the real clock (acquireLock reads Date.now()), so the test ages the lock on it too.
      const longAgo = new Date(Date.now() - 11 * 60 * 1000);   // as if this wait had lasted eleven minutes
      utimesSync(lockPath(), longAgo, longAgo);
      return;
    }
    lockAgeAtSecondWait = Date.now() - statSync(lockPath()).mtimeMs;
    atSecondWait();
    await firstMayGoOn;
  });
  const first = deps({ collect: async () => many(2500), sleep });
  const second = deps({ collect: vi.fn(async () => many(5)), sleep: advanceClock });
  const startSecond = async (): Promise<SyncResult> => {
    await secondWait;
    try {
      return await sync({ deps: second });
    } finally {
      releaseFirst();
    }
  };
  const [waited, skipped] = await Promise.all([sync({ deps: first }), startSecond()]);
  expect(skipped).toMatchObject({ skipped: true });
  expect(second.log).toHaveBeenCalledWith("Another sync is already running; skipped.");
  expect(second.collect).not.toHaveBeenCalled();
  expect(waited).toMatchObject({ records: 2500, stored: 2500 });
  expect(sleep).toHaveBeenCalledTimes(2);
  expect(lockAgeAtSecondWait).toBeLessThan(60_000);
  expect(count("usage")).toBe(2500);
});
