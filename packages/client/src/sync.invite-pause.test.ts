import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { configFile, configPath, saveConfig } from "./config.js";
import { SYNC_ERRORS } from "./errors.js";
import { clearCodexNotice, noticePath } from "./notice.js";
import { setup, sync } from "./sync.js";
import { deps as baseDeps, envFor, INVITE, makeConfigHome, removeConfigHome, TOKEN } from "./sync.fixture.js";
import { startServer, type TestServer } from "./test-server.js";

const OLD_CODE = "an-old-code-0000";
const at = (time: string): Date => new Date(`2026-11-18T${time}:00Z`);
const pauseFile = () => configFile("invite-refused.json");
const syncLog = () => path.join(path.dirname(configPath()), "sync.log");

let home: string;
let srv: TestServer;
let fetchSpy: MockInstance<typeof fetch>;
const calls = (suffix: string) => fetchSpy.mock.calls.filter(([u]) => String(u).endsWith(suffix));
const registrations = () => calls("/api/register");

/** A sync at `time` whose environment holds `code`, the server's own code being `INVITE`. */
const deps = (time: string, code = OLD_CODE) =>
  baseDeps(srv.url, { env: envFor(srv.url, { TEAMUSAGE_INVITE_CODE: code }), now: () => at(time) });
const withEnv = (time: string, extra: Record<string, string>) =>
  baseDeps(srv.url, { env: envFor(srv.url, { TEAMUSAGE_INVITE_CODE: OLD_CODE, ...extra }), now: () => at(time) });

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

describe("a machine with no token", () => {
  test("a refused code is asked once and not again within the hour", async () => {
    await expect(sync({ deps: deps("12:00") })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
    for (const time of ["12:01", "12:30", "12:59"]) {
      await expect(sync({ deps: deps(time) })).rejects.toThrow(SYNC_ERRORS.invitePaused);
    }
    expect(registrations()).toHaveLength(1);
    await expect(sync({ deps: deps("13:00") })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
    expect(registrations()).toHaveLength(2);
  });

  test("within the hour the right code in the environment registers at once and the sync succeeds", async () => {
    await expect(sync({ deps: deps("12:00") })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
    await expect(sync({ deps: deps("12:10", INVITE) })).resolves.toMatchObject({ stored: 3 });
    expect(registrations()).toHaveLength(2);
  });

  test("another server is asked at once", async () => {
    await expect(sync({ deps: deps("12:00") })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
    const other = await startServer(INVITE);
    try {
      const d = baseDeps(other.url, { env: envFor(other.url, { TEAMUSAGE_INVITE_CODE: OLD_CODE }), now: () => at("12:10") });
      await expect(sync({ deps: d })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
      expect(registrations()).toHaveLength(2);
    } finally {
      await other.close();
    }
  });

  test("an answer that is not a refusal (a server that is down) starts no pause", async () => {
    const down = baseDeps("http://127.0.0.1:1", { env: envFor("http://127.0.0.1:1", { TEAMUSAGE_INVITE_CODE: OLD_CODE }), now: () => at("12:00") });
    await expect(sync({ deps: down })).rejects.toThrow();
    expect(existsSync(pauseFile())).toBe(false);
  });

  test("a 409 starts no pause", async () => {
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: "this machine belongs to another person" }), { status: 409 }));
    await expect(sync({ deps: deps("12:00", INVITE) })).rejects.toThrow(/409/);
    expect(existsSync(pauseFile())).toBe(false);
  });
});

describe("a token the server rejected", () => {
  /** A machine whose token the server does not know, and whose saved code is the old one. */
  const forgottenMachine = (inviteCode = OLD_CODE) =>
    saveConfig({
      serverUrl: srv.url, name: "Ann", email: "ann@example.com", token: TOKEN, tokenServerUrl: srv.url,
      tokenEmail: "ann@example.com", inviteCode,
    });
  const savedCodeDeps = (time: string) => baseDeps(srv.url, { env: {}, now: () => at(time) });

  test("one registration request an hour, however many syncs", async () => {
    forgottenMachine();
    await expect(sync({ deps: savedCodeDeps("12:00") })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
    for (const time of ["12:01", "12:59"]) {
      await expect(sync({ deps: savedCodeDeps(time) })).rejects.toThrow(SYNC_ERRORS.invitePaused);
    }
    expect(registrations()).toHaveLength(1);
    await expect(sync({ deps: savedCodeDeps("13:00") })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
    expect(registrations()).toHaveLength(2);
  });

  test("a new saved code is tried within the hour and the sync succeeds", async () => {
    forgottenMachine();
    await expect(sync({ deps: savedCodeDeps("12:00") })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
    forgottenMachine(INVITE);
    await expect(sync({ deps: savedCodeDeps("12:10") })).resolves.toMatchObject({ stored: 3 });
    expect(registrations()).toHaveLength(2);
  });
});

describe("setup", () => {
  const input = (inviteCode: string) => ({ serverUrl: srv.url, name: "Ann", email: "ann@example.com", inviteCode });

  test("asks the server even inside the hour, and a success removes the file", async () => {
    await expect(sync({ deps: deps("12:00") })).rejects.toThrow(SYNC_ERRORS.inviteRefused);
    expect(existsSync(pauseFile())).toBe(true);
    await expect(setup(input(OLD_CODE), {})).rejects.toThrow(/403/);
    expect(registrations()).toHaveLength(2);
    expect(existsSync(pauseFile())).toBe(true);
    await setup(input(INVITE), {});
    expect(registrations()).toHaveLength(3);
    expect(existsSync(pauseFile())).toBe(false);
  });
});

describe("what is written", () => {
  test("a quiet sync logs the pause and exits without an error", async () => {
    await expect(sync({ quiet: true, deps: deps("12:00") })).resolves.toMatchObject({ stored: 0 });
    await expect(sync({ quiet: true, deps: deps("12:10") })).resolves.toMatchObject({ stored: 0 });
    const log = readFileSync(syncLog(), "utf8");
    expect(log).toContain(`sync failed: ${SYNC_ERRORS.invitePaused}`);
    expect(log).toContain(`sync failed: ${SYNC_ERRORS.inviteRefused}`);
    expect(log).toContain("sync failed: the invite code was refused less than an hour ago");
  });

  test("under the Codex hook the first refusal writes the notice and the paused syncs write none", async () => {
    await sync({ quiet: true, deps: withEnv("12:00", { TEAMUSAGE_HOOK: "codex" }) });
    expect(readFileSync(noticePath(), "utf8")).toContain(SYNC_ERRORS.inviteRefused);
    clearCodexNotice();
    await sync({ quiet: true, deps: withEnv("12:10", { TEAMUSAGE_HOOK: "codex" }) });
    expect(existsSync(noticePath())).toBe(false);
  });

  test("nothing printed, logged, saved or thrown holds the code", async () => {
    const d = withEnv("12:00", { TEAMUSAGE_HOOK: "codex" });
    const first = await sync({ deps: d }).catch((e: unknown) => e);
    const second = await sync({ deps: deps("12:10") }).catch((e: unknown) => e);
    await sync({ quiet: true, deps: deps("12:20") });
    const everything = [String(first), String(second), JSON.stringify(d.log.mock.calls), readFileSync(syncLog(), "utf8"), readFileSync(pauseFile(), "utf8"), readFileSync(noticePath(), "utf8")];
    for (const text of everything) expect(text).not.toContain(OLD_CODE);
  });
});
