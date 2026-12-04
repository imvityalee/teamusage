import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { configPath, type Config } from "./config.js";
import { deps as baseDeps, envFor, makeConfigHome, many, removeConfigHome } from "./sync.fixture.js";
import { ACME, reading } from "./sync.work.fixture.js";
import { sync } from "./sync.js";
import { startHostedServer, type HostedTestServer } from "./test-server.js";

// The history pass a first sync adds doubles its requests; it waits out the server's Retry-After as a plain sync does.

let home: string;
let srv: HostedTestServer;
let clock: number;
const advanceClock = vi.fn(async (ms: number) => {
  clock += ms;
});

beforeEach(async () => {
  home = makeConfigHome();
  clock = Date.parse("2026-11-18T12:00:00Z");
  advanceClock.mockClear();
  srv = await startHostedServer({ uploadsPerMinute: 2 }, () => clock);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await srv.close();
  removeConfigHome(home);
});

const deps = () =>
  baseDeps(srv.url, {
    env: envFor(srv.url, { TEAMUSAGE_INVITE_CODE: srv.members.code }),
    collect: async () => many(700).map((r) => ({ ...r, agent: "claude" })), // two requests a pass, two passes
    accounts: () => ({ claude: ACME, codex: null }),
    claudeOrganisationId: () => "org-current",
    collectActivity: async () => reading([], []),
    sleep: advanceClock,
  });
const labelled = () => srv.db.prepare("select count(*) from usage where account_kind = 'team'").pluck().get();
const saved = (): Config => JSON.parse(readFileSync(configPath(), "utf8"));

test("a first sync whose history pass meets the server's limit waits and finishes in one run", async () => {
  expect(await sync({ deps: deps() })).toMatchObject({ records: 700 });
  expect(advanceClock.mock.calls).toEqual([[61_000]]);
  expect([labelled(), saved().historyLabelled]).toEqual([700, true]);
});

test("a first sync that does not wait sends the plain pass only and is not refused", async () => {
  expect(await sync({ patient: false, deps: deps() })).toMatchObject({ records: 700, stored: 700 });
  expect(advanceClock).not.toHaveBeenCalled();
  expect([labelled(), saved().historyLabelled]).toEqual([0, undefined]);
});
