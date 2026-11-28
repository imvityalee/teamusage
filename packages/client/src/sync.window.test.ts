import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import type { UsageRecord } from "@teamusage/shared";
import { configPath, saveConfig, type Config } from "./config.js";
import { INVITE, RECORD_KEYS, TOKEN, deps as baseDeps, many, makeConfigHome, rec, removeConfigHome, type DepsOverride } from "./sync.fixture.js";
import { sync } from "./sync.js";
import { startServer, type TestServer } from "./test-server.js";

const NOW = new Date("2026-11-18T12:00:00Z");
const LEFT_OUT_LINE = (n: number) => `Left out ${n} records dated outside 2024-01-01 to tomorrow; the server does not accept them.`;
const tooOld = (i: number) => rec(i, { date: "2023-12-31" });

let home: string;
let srv: TestServer;
let fetchSpy: MockInstance<typeof fetch>;
const deps = (over: DepsOverride = {}) => baseDeps(srv.url, { now: () => NOW, ...over });
const calls = (suffix: string) =>
  fetchSpy.mock.calls.filter(([u]) => String(u).endsWith(suffix)).map(([, init]) => JSON.parse(String(init?.body)));
const leftOutLines = (d: ReturnType<typeof deps>) => d.log.mock.calls.map(([line]) => line).filter((l) => l.startsWith("Left out"));
const sentDates = () => calls("/api/usage").flatMap((b) => b.records.map((r: UsageRecord) => r.date));

beforeEach(async () => {
  home = makeConfigHome();
  srv = await startServer(INVITE);
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await srv.close();
  removeConfigHome(home);
});

test("a record from before the window is not sent and the rest is", async () => {
  const d = deps({ collect: async () => [rec(0, { date: "2023-12-31" }), rec(1), rec(2)] });
  expect(await sync({ deps: d })).toMatchObject({ records: 2, stored: 2, outOfWindow: 1 });
  expect(sentDates()).not.toContain("2023-12-31");
  expect(d.log).toHaveBeenCalledWith(LEFT_OUT_LINE(1));
});

test("a record dated after tomorrow is left out and the day after the window's end is counted from the app's clock", async () => {
  const d = deps({ collect: async () => [rec(0, { date: "2026-11-19" }), rec(1, { date: "2026-11-20" })] });
  expect(await sync({ deps: d })).toMatchObject({ records: 1, outOfWindow: 1 });
  expect(sentDates()).toEqual(["2026-11-19"]);
});

test("the summary counts only what will be sent", async () => {
  const d = deps({ collect: async () => [tooOld(0), rec(1, { date: "2026-10-05" }), rec(2, { date: "2026-10-05" })] });
  expect(await sync({ deps: d })).toMatchObject({ days: 1, agents: ["claude", "codex"], records: 2, outOfWindow: 1 });
});

test("a dry run prints only the kept records", async () => {
  const d = deps({ collect: async () => [tooOld(0), rec(1), rec(2)] });
  expect(await sync({ dryRun: true, deps: d })).toMatchObject({ records: 2, stored: 0, outOfWindow: 1 });
  const printed = d.log.mock.calls.map(([line]) => String(line)).join("\n");
  expect(printed).not.toContain("2023-12-31");
  expect(printed).toContain(`"model": "model-1"`);
  expect(calls("/api/usage")).toEqual([]);
});

test("a quiet sync logs nothing and still leaves the record out", async () => {
  const d = deps({ collect: async () => [tooOld(0), rec(1)] });
  expect(await sync({ quiet: true, deps: d })).toMatchObject({ records: 1, outOfWindow: 1 });
  expect(d.log).not.toHaveBeenCalled();
  expect(sentDates()).not.toContain("2023-12-31");
});

test("when every record is left out nothing is uploaded and the sync succeeds", async () => {
  const d = deps({ collect: async () => [tooOld(0), tooOld(1), tooOld(2)] });
  expect(await sync({ deps: d })).toMatchObject({ records: 0, outOfWindow: 3, stored: 0, kept: 0 });
  expect(calls("/api/usage")).toEqual([]);
  expect((JSON.parse(readFileSync(configPath(), "utf8")) as Config).lastSuccessfulSync).toBe("2026-11-18");
  expect(d.log).toHaveBeenCalledWith(LEFT_OUT_LINE(3));
});

test("a normal sync answers outOfWindow 0 and logs no line about it", async () => {
  const d = deps();
  expect(await sync({ deps: d })).toMatchObject({ records: 3, outOfWindow: 0 });
  expect(leftOutLines(d)).toEqual([]);
});

test("the upload body keeps the same keys", async () => {
  await sync({ deps: deps({ collect: async () => [tooOld(0), ...many(2)] }) });
  const [body] = calls("/api/usage");
  expect(Object.keys(body)).toEqual(["records"]);
  for (const r of body.records) expect(Object.keys(r).sort()).toEqual(RECORD_KEYS);
});

test("after a 401 the line counts the records left out of the plan that was sent: all history", async () => {
  saveConfig({
    serverUrl: srv.url, name: "Ann", email: "ann@example.com", token: TOKEN, tokenServerUrl: srv.url,
    tokenEmail: "ann@example.com", inviteCode: INVITE, lastSuccessfulSync: "2026-11-10",
  });
  const d = deps({ env: {}, collect: async (since) => (since === undefined ? [tooOld(0), rec(1), rec(2)] : [rec(1)]) });
  expect(await sync({ deps: d })).toMatchObject({ records: 2, outOfWindow: 1 });
  expect(leftOutLines(d)).toEqual([LEFT_OUT_LINE(1)]);
});

describe("--label-history", () => {
  test("the count is the history pass's, and neither pass sends a record left out", async () => {
    const d = deps({
      collect: async (since) => (since === undefined ? [tooOld(0), tooOld(1), rec(2)] : [tooOld(3), rec(2)]),
    });
    expect(await sync({ labelHistory: true, deps: d })).toMatchObject({ records: 1, outOfWindow: 2 });
    expect(sentDates()).not.toContain("2023-12-31");
    expect(d.log).toHaveBeenCalledWith(LEFT_OUT_LINE(2));
  });
});
