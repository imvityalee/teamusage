import { afterEach, beforeEach, expect, test } from "vitest";
import { DASHBOARD_ADMINS_ONLY } from "./dashboard.js";
import { browser, expectReadsWithTheTokenAlone, HEX_RUN, machineDeps, makeClock, openInBrowser, readTeam, recent, sessionOf, setUp, useTerminal } from "./journey.fixture.js";
import { TEAM_TOTAL_NOT_SHOWN } from "./cli-stats.js";
import { handleTool } from "./mcp.js";
import { TEAM_NUMBERS_LIMITED } from "./report.js";
import { countRows, startHostedServer, type HostedTestServer } from "./test-server.js";

// Whole journeys of client 0.4.0 against a hosted server whose machines may upload twice a minute.

const terminal = useTerminal();
let clock: ReturnType<typeof makeClock>;
let srv: HostedTestServer;

beforeEach(async () => {
  clock = makeClock();
  srv = await startHostedServer({ uploadsPerMinute: 2 }, clock.now);
});
afterEach(() => srv.close());

test("a member of the Every-member team sets up, opens the dashboard once, reads the stats and sends 1,700 records over the minute's limit", async () => {
  await setUp(terminal, srv.url, srv.members.code);
  const open = browser();
  expect((await terminal.run(["dashboard"], machineDeps(srv.url, { open }))).code).toBe(0);
  expect(open).toHaveBeenCalledOnce();
  const link = open.mock.calls[0]![0];
  expect(link.startsWith(`${srv.url}/open#`)).toBe(true);

  const opened = await openInBrowser(srv.url, srv.origin, link);
  expect(opened.status).toBe(204);
  const team = await readTeam(srv.url, sessionOf(opened));
  expect(team.status).toBe(200);
  expect(await team.json()).toMatchObject({ totals: { tokens: 300 } });
  expect((await openInBrowser(srv.url, srv.origin, link)).status).toBe(403);

  const stats = await terminal.run(["stats"], machineDeps(srv.url));
  expect(stats.code).toBe(0);
  expect(stats.out).toContain("Your usage, 2026-10-20 to 2026-11-18");
  expect(stats.out).toContain("Team total: 300 tokens, 0.30 USD");
  expect(stats.out).not.toMatch(HEX_RUN);

  clock.advance(61_000); // the setup's upload is now more than a minute old, so the big sync starts with the whole allowance of two uploads a minute
  const big = machineDeps(srv.url, { collect: async () => recent(1700), sleep: async (ms) => clock.advance(ms) });
  expect((await terminal.run(["sync"], big)).code).toBe(0);
  expect(countRows(srv.db, "usage")).toBe(1700);
});

test("the same member through the MCP tools gets four answers, none an error, none holding a secret", async () => {
  await setUp(terminal, srv.url, srv.members.code);
  const deps = { ...machineDeps(srv.url), nowMs: clock.now };
  const answers = {
    sync_usage: await handleTool("sync_usage", {}, deps),
    get_my_usage: await handleTool("get_my_usage", {}, deps),
    get_team_usage: await handleTool("get_team_usage", {}, deps),
    open_dashboard: await handleTool("open_dashboard", {}, deps),
  };
  for (const [tool, answer] of Object.entries(answers)) {
    expect(answer.isError, tool).toBeUndefined();
    expect(answer.text, tool).not.toMatch(HEX_RUN);
  }
  expect(JSON.parse(answers.get_team_usage.text)).toMatchObject({ totals: { tokens: 300 } });
  expect(deps.open).toHaveBeenCalledOnce();
});

/** The sum of the Tokens column of the member's own table in what `stats` prints: a row is "agent  model  tokens  cost". */
const ownTokens = (printed: string): number =>
  printed
    .split("\n")
    .slice(2)
    .map((line) => line.trim().split(/\s{2,}/))
    .filter((cells) => cells.length === 4)
    .reduce((sum, cells) => sum + Number(cells[2]!.replaceAll(",", "")), 0);

test("a member of the Admins-only team reads their own numbers, is told the team's are not shown, and gets no dashboard", async () => {
  await setUp(terminal, srv.url, srv.admins.code);
  const stats = await terminal.run(["stats"], machineDeps(srv.url));
  expect(stats.code).toBe(0);
  expect(stats.out).toContain("Your usage, 2026-10-20 to 2026-11-18");
  expect(stats.out).toContain(TEAM_TOTAL_NOT_SHOWN);
  expect(ownTokens(stats.out)).toBe(300);

  const deps = machineDeps(srv.url);
  expect(await handleTool("get_team_usage", {}, deps)).toEqual({ isError: true, text: TEAM_NUMBERS_LIMITED });

  const open = browser();
  const dashboard = await terminal.run(["dashboard"], machineDeps(srv.url, { open }));
  expect(dashboard).toEqual({ code: 1, out: "", err: `teamusage: ${DASHBOARD_ADMINS_ONLY}\n` });
  expect(open).not.toHaveBeenCalled();
});

test("a member set up by the plugin alone opens the dashboard link and reads the stats in a terminal without the plugin's settings", async () => {
  await expectReadsWithTheTokenAlone(terminal, srv.url, srv.members.code);
});
