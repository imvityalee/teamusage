// Test helpers only (not part of the CLI bundle): the data and the dependencies the sync tests share.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { vi, type Mock } from "vitest";
import type { UsageRecord } from "@teamusage/shared";
import { nothingLeftOut } from "./activity/left-out.js";
import type { Deps } from "./sync.js";

export const INVITE = "invite-SECRET-7f3a";
export const TOKEN = "tok-SECRET-91b2";
export const RECORD_KEYS = ["agent", "cacheCreate", "cacheRead", "costUsd", "date", "input", "model", "output", "total", "unpriced"];

export const rec = (i: number, over: Partial<UsageRecord> = {}): UsageRecord => ({
  date: `2026-10-${String((i % 28) + 1).padStart(2, "0")}`,
  agent: i % 2 ? "codex" : "claude",
  model: `model-${i}`,
  input: 1,
  output: 2,
  cacheCreate: 3,
  cacheRead: 4,
  total: 10,
  costUsd: 0.01,
  unpriced: false,
  ...over,
});
export const many = (n: number) => Array.from({ length: n }, (_, i) => rec(i));

export const envFor = (url: string, over: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  TEAMUSAGE_SERVER_URL: url,
  TEAMUSAGE_INVITE_CODE: INVITE,
  TEAMUSAGE_NAME: "Ann",
  TEAMUSAGE_EMAIL: "ann@example.com",
  ...over,
});

/** A temporary directory the client reads its configuration from, in place of the real one. */
export function makeConfigHome(): string {
  const home = mkdtempSync(path.join(tmpdir(), "teamusage-sync-"));
  vi.stubEnv("XDG_CONFIG_HOME", home);
  return home;
}
export const removeConfigHome = (home: string): void => rmSync(home, { recursive: true, force: true });

/** What a test may give `deps`: any dependency but the log, which stays the spy `deps` makes. */
export type DepsOverride = Partial<Omit<Deps, "log">>;

/**
 * The dependencies of one test sync against the server at `url`: a fixed day and clock, no logins, session logs that
 * hold nothing, a spy for the log, and a sleep that fails the sync, so a test that lets the sync wait gives its own.
 * Every dependency that would read the machine is given here, so no test reads the real login or the real logs.
 */
export function deps(url: string, over: DepsOverride = {}): Partial<Deps> & { log: Mock<Deps["log"]> } {
  return {
    collect: vi.fn(async () => many(3)),
    env: envFor(url),
    today: () => "2026-11-18",
    now: () => new Date("2026-11-18T12:00:00Z"),
    accounts: () => ({ claude: null, codex: null }),
    claudeOrganisationId: () => undefined,
    collectActivity: async () => ({ records: [], files: { read: 0, skipped: 0, unrecognised: 0 }, leftOut: nothingLeftOut() }),
    logsChangedSince: async () => true,
    log: vi.fn<Deps["log"]>(),
    sleep: async () => {
      throw new Error("this test does not expect the sync to wait");
    },
    ...over,
  };
}
