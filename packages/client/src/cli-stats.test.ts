import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { main } from "./cli.js";
import { TEAM_TOTAL_NOT_SHOWN } from "./cli-stats.js";
import { COST_NOTE } from "./report.js";
import { deps as baseDeps, INVITE, makeConfigHome, rec, removeConfigHome } from "./sync.fixture.js";
import { startServer, type TestServer } from "./test-server.js";

const realFetch = globalThis.fetch;
let home: string;
let srv: TestServer;
let fetchSpy: MockInstance<typeof fetch>;
let out: MockInstance<typeof process.stdout.write>;
let err: MockInstance<typeof process.stderr.write>;
const printed = (m: MockInstance<typeof process.stdout.write>) => m.mock.calls.map(([c]) => String(c)).join("");

const deps = (over: Parameters<typeof baseDeps>[1] = {}) =>
  baseDeps(srv.url, { collect: vi.fn(async () => [rec(1, { agent: "claude", model: "m", date: "2026-11-17" })]), ...over });
const SETUP = () => ["setup", "--server", srv.url, "--invite", INVITE, "--name", "Ann", "--email", "ann@example.com"];

beforeEach(async () => {
  home = makeConfigHome();
  srv = await startServer(INVITE);
  fetchSpy = vi.spyOn(globalThis, "fetch");
  out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await srv.close();
  removeConfigHome(home);
});

test("stats prints the member's models and a team total, with separators and two decimals", async () => {
  const d = deps();
  expect(await main(SETUP(), d)).toBe(0);
  srv.db.prepare("update usage set total = 1234567, cost_usd = 12.3").run();
  out.mockClear();
  expect(await main(["stats", "--range", "3m"], d)).toBe(0);
  const text = printed(out);
  expect(text).toContain("Agent");
  expect(text).toMatch(/claude\s+m\s+1,234,567\s+12\.30/);
  expect(text).toContain("Team total: 1,234,567 tokens, 12.30 USD");
  expect(text).toContain("Cost is an estimate from public API prices");
  expect(text).not.toContain("SECRET");
});

test("stats rejects a bad range and an unconfigured machine without sending anything", async () => {
  const d = baseDeps(srv.url, { env: { TEAMUSAGE_SERVER_URL: "" } });
  expect(await main(["stats", "--range", "2m"], d)).toBe(2);
  expect(await main(["stats"], d)).toBe(1);
  expect(printed(err)).toContain("teamusage setup");
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("stats refuses a response whose dates carry an escape sequence, printing only the fixed error", async () => {
  const d = deps();
  expect(await main(SETUP(), d)).toBe(0);
  out.mockClear();
  fetchSpy.mockImplementation(async () =>
    new Response(JSON.stringify({ from: "\u001b[2J2026-01-01", to: "2026-11-18", totals: { tokens: 1, costUsd: 1 }, models: [] }), { status: 200 }),
  );
  expect(await main(["stats"], d)).toBe(1);
  expect(printed(out)).toBe("");
  expect(printed(err)).toContain("the server sent an unexpected response");
  expect(printed(err)).not.toContain("\u001b");
  fetchSpy.mockImplementation(async () => new Response(JSON.stringify({ models: 5 }), { status: 200 }));
  expect(await main(["stats"], d)).toBe(1);
});

const TEAM_TEXT = JSON.stringify({ error: "this team's dashboard is limited to its admins; update teamusage to see your own numbers here" });

/** Registers the machine and gives the member one row, then answers the team's request (not `member=me`) with `status`. */
async function withTeamAnswering(status: number, body: string) {
  const d = deps();
  expect(await main(SETUP(), d)).toBe(0);
  srv.db.prepare("update usage set total = 1234567, cost_usd = 12.3").run();
  out.mockClear();
  fetchSpy.mockImplementation(async (input, init) =>
    String(input).includes("member=me") ? realFetch(input, init) : new Response(body, { status }),
  );
  return d;
}

test("stats prints the member's table, then says the team's numbers are not shown, when the team is limited to admins", async () => {
  const d = await withTeamAnswering(403, TEAM_TEXT);
  expect(await main(["stats"], d)).toBe(0);
  const text = printed(out);
  expect(text).toMatch(/claude\s+m\s+1,234,567\s+12\.30/);
  expect(text).toContain(`${TEAM_TOTAL_NOT_SHOWN}\n${COST_NOTE}\n`);
  expect(text.indexOf("Your usage")).toBeLessThan(text.indexOf(TEAM_TOTAL_NOT_SHOWN));
  expect(text).not.toContain("Team total: 1");
  expect(printed(err)).toBe("");
});

test("stats against a server that never refuses the team's numbers prints no limited line", async () => {
  const d = deps();
  expect(await main(SETUP(), d)).toBe(0);
  out.mockClear();
  expect(await main(["stats"], d)).toBe(0);
  expect(printed(out)).toContain("Team total: ");
  expect(printed(out)).not.toContain(TEAM_TOTAL_NOT_SHOWN);
});

test("stats prints nothing to stdout when the member's own request fails", async () => {
  const d = deps();
  expect(await main(SETUP(), d)).toBe(0);
  out.mockClear();
  fetchSpy.mockImplementation(async () => new Response(TEAM_TEXT, { status: 500 }));
  expect(await main(["stats"], d)).toBe(1);
  expect(printed(out)).toBe("");
});

test("stats keeps the member's table on stdout when the team's request fails with a 500, and exits 1", async () => {
  const d = await withTeamAnswering(500, "{}");
  expect(await main(["stats"], d)).toBe(1);
  expect(printed(out)).toMatch(/claude\s+m\s+1,234,567\s+12\.30/);
  expect(printed(out)).not.toContain("Team total");
  expect(printed(err)).toContain("500");
});
