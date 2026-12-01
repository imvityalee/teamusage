import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { MAX_BACKUP_BYTES } from "./backup-size.js";
import type { Every } from "./backup-watch.js";
import { parseServerConfig } from "./config.js";
import { KEY } from "./hosted.fixture.js";
import type { RunFile } from "./litestream-listing.js";
import { github, roomy, tempDataDir } from "./main.fixture.js";
import { buildServer, startupLines } from "./main.js";
import type { DiskSpace } from "./storage-guard.js";

// The backup check through a real start: the setting comes from the environment, read by parseServerConfig.

const MINUTE = 60_000;
const START = Date.parse("2026-11-30T09:00:00.000Z");
const ON_LINE = "backup check: on (the copy is listed every 10 minutes)";
const OFF_LINE = "backup check: off (TEAMUSAGE_LITESTREAM_CONFIG is not set)";
/** A path no default could be: it reaches the listing only from the environment. */
const LITESTREAM_CONFIG = "/srv/rehearsal/litestream-7.yml";

/** A hosted environment on `dataDir`, with TEAMUSAGE_LITESTREAM_CONFIG set unless `litestream` is false. */
const hostedEnv = (dataDir: string, litestream = true) => ({
  TEAMUSAGE_MODE: "hosted",
  TEAMUSAGE_DATA_DIR: dataDir,
  TEAMUSAGE_PUBLIC_URL: "https://usage.example.org",
  TEAMUSAGE_GITHUB_CLIENT_ID: "github-client-id",
  TEAMUSAGE_GITHUB_CLIENT_SECRET: "github-secret-value-0123",
  TEAMUSAGE_CODE_KEY: KEY.toString("base64"),
  ...(litestream ? { TEAMUSAGE_LITESTREAM_CONFIG: LITESTREAM_CONFIG } : {}),
});

/**
 * Starts a server from `env` with a hand-fired timer, a clock and a Litestream whose newest file the test sets, unless
 * `over.run` replaces that Litestream; `over.measureDisk` replaces the roomy volume.
 */
function start(env: Record<string, string>, over: { measureDisk?: (dir: string) => DiskSpace; run?: RunFile } = {}) {
  let t = START;
  let newest = START;
  let bytes = 1;
  const runs: { file: string; args: string[]; timeoutMs: number }[] = [];
  const timers: { ms: number; tick: () => void; cancelled: boolean }[] = [];
  const every: Every = (ms, tick) => {
    const timer = { ms, tick, cancelled: false };
    timers.push(timer);
    return () => void (timer.cancelled = true);
  };
  const run: RunFile = async (file, args, timeoutMs) => {
    runs.push({ file, args, timeoutMs });
    if (over.run) return over.run(file, args, timeoutMs);
    return JSON.stringify([{ level: 0, timestamp: new Date(newest).toISOString(), size: bytes }]);
  };
  const config = parseServerConfig(env, []);
  const server = buildServer(config, { github: github(), measureDisk: over.measureDisk ?? roomy, now: () => t, backup: { run, every } });
  const minutes = async (n: number) => {
    for (let i = 0; i < n; i++) {
      t += MINUTE;
      for (const timer of timers) if (!timer.cancelled) timer.tick();
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  const status = async () => {
    const res = await server.app.request("/api/status");
    return { status: res.status, body: await res.json() };
  };
  return {
    server,
    lines: startupLines(config, server, 8787),
    runs,
    timers,
    minutes,
    status,
    setNewest: (minutesAgo: number) => void (newest = t - minutesAgo * MINUTE),
    setBytes: (n: number) => void (bytes = n),
  };
}

test("a hosted start with TEAMUSAGE_LITESTREAM_CONFIG says the check is on, steps once a minute and lists the copy of the database it opens, for at most 30 s", async () => {
  const dataDir = tempDataDir();
  const s = start(hostedEnv(dataDir));
  try {
    expect(s.lines).toContain(ON_LINE);
    expect(s.lines).not.toContain(OFF_LINE);
    expect(s.timers.map((timer) => timer.ms)).toEqual([MINUTE]);
    await s.minutes(1);
    const args = ["ltx", "-config", LITESTREAM_CONFIG, "-level", "all", "-json", join(dataDir, "teamusage.sqlite")];
    expect(s.runs).toEqual([{ file: "litestream", args, timeoutMs: 30_000 }]);
  } finally {
    s.server.close();
  }
});

test("buildServer wires the watch to the route: a stale copy turns it 503 backup, a fresh one back to 200", async () => {
  const s = start(hostedEnv(tempDataDir()));
  try {
    expect(await s.status()).toEqual({ status: 200, body: { ok: true } });
    s.setNewest(40);
    await s.minutes(1);
    expect(await s.status()).toEqual({ status: 503, body: { ok: false, failing: ["backup"] } });
    await s.minutes(9);
    s.setNewest(0);
    await s.minutes(1);
    expect(await s.status()).toEqual({ status: 200, body: { ok: true } });
  } finally {
    s.server.close();
  }
});

test("buildServer wires the copy's size to the route: one byte over the ceiling turns it 503 backup-size, and the answer holds no figure", async () => {
  const s = start(hostedEnv(tempDataDir()));
  try {
    s.setBytes(MAX_BACKUP_BYTES);
    await s.minutes(1);
    expect(await s.status()).toEqual({ status: 200, body: { ok: true } });
    s.setBytes(MAX_BACKUP_BYTES + 1);
    await s.minutes(10);
    const res = await s.server.app.request("/api/status");
    expect(await res.text()).toBe('{"ok":false,"failing":["backup-size"]}');
  } finally {
    s.server.close();
  }
});

test("buildServer measures the data volume for the route", async () => {
  const s = start(hostedEnv(tempDataDir()), { measureDisk: () => ({ free: 20e9, total: 100e9 }) });
  try {
    expect(await s.status()).toEqual({ status: 503, body: { ok: false, failing: ["storage"] } });
  } finally {
    s.server.close();
  }
});

test("a Litestream that fails with a secret in its output: the route and the log name only the failure", async () => {
  const secret = "made-up-secret-5c2e08";
  const failure = Object.assign(new Error(`Command failed: litestream ${secret}`), { code: 1, stdout: secret, stderr: `key=${secret}` });
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const s = start(hostedEnv(tempDataDir()), { run: () => Promise.reject(failure) });
  try {
    await s.minutes(15);
    const res = await s.server.app.request("/api/status");
    expect(await res.text()).toBe('{"ok":false,"failing":["backup"]}');
    expect(logged.mock.calls).toEqual([["teamusage: the backup copy could not be listed"]]);
  } finally {
    s.server.close();
    logged.mockRestore();
  }
});

test("close() stops the watch", () => {
  const s = start(hostedEnv(tempDataDir()));
  expect(s.timers.map((timer) => timer.cancelled)).toEqual([false]);
  s.server.close();
  expect(s.timers.map((timer) => timer.cancelled)).toEqual([true]);
});

test("a hosted start without the setting says the check is off, starts no timer and never fails backup", async () => {
  const s = start(hostedEnv(tempDataDir(), false));
  try {
    expect(s.lines).toContain(OFF_LINE);
    expect(s.lines).not.toContain(ON_LINE);
    await s.minutes(20);
    expect(s.timers).toEqual([]);
    expect(s.runs).toEqual([]);
    expect(await s.status()).toEqual({ status: 200, body: { ok: true } });
  } finally {
    s.server.close();
  }
});

test("a self-hosted start ignores the setting: no line, no timer, and /api/status is not found", async () => {
  const s = start({ TEAMUSAGE_DATA_DIR: tempDataDir(), TEAMUSAGE_LITESTREAM_CONFIG: LITESTREAM_CONFIG });
  try {
    expect(s.lines.join("\n")).not.toContain("backup check");
    expect(s.timers).toEqual([]);
    expect(await s.status()).toEqual({ status: 404, body: { error: "not found" } });
  } finally {
    s.server.close();
  }
});
