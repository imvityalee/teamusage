import { afterEach, expect, test } from "vitest";
import { NO_DASHBOARD_LINKS } from "./dashboard.js";
import { browser, expectReadsWithTheTokenAlone, HEX_RUN, machineDeps, openInBrowser, readTeam, sessionOf, setUp, useTerminal } from "./journey.fixture.js";
import { INVITE, RECORD_KEYS } from "./sync.fixture.js";
import { startServer, startServerBehind, type TestServer } from "./test-server.js";

// Whole journeys of client 0.4.0 against a self-hosted server: today's, and one older than the dashboard links.

const terminal = useTerminal();
let srv: TestServer;
afterEach(() => srv.close());

test("against today's self-hosted server a member sets up, syncs, reads the stats and opens the dashboard as on a hosted one", async () => {
  srv = await startServer(INVITE);
  await setUp(terminal, srv.url, INVITE);
  expect((await terminal.run(["sync"], machineDeps(srv.url))).code).toBe(0);
  const stats = await terminal.run(["stats"], machineDeps(srv.url));
  expect(stats.code).toBe(0);
  expect(stats.out).toContain("Team total: 300 tokens, 0.30 USD");
  expect(stats.out).not.toMatch(HEX_RUN);

  const open = browser();
  expect((await terminal.run(["dashboard"], machineDeps(srv.url, { open }))).code).toBe(0);
  const link = open.mock.calls[0]![0];
  const opened = await openInBrowser(srv.url, srv.url, link);
  expect(opened.status).toBe(204);
  const team = await readTeam(srv.url, sessionOf(opened));
  expect(team.status).toBe(200);
  expect(await team.json()).toMatchObject({ totals: { tokens: 300 } });
});

const noLinks = (path: string) => (path === "/api/dashboard-link" ? Response.json({ error: "not found" }, { status: 404 }) : undefined);

test("against a server that has no dashboard links the dashboard says so, sync and stats work, and the bodies are 0.3.1's", async () => {
  const old = await startServerBehind(INVITE, noLinks);
  srv = old;
  await setUp(terminal, old.url, INVITE);
  expect((await terminal.run(["sync"], machineDeps(old.url))).code).toBe(0);
  expect((await terminal.run(["stats"], machineDeps(old.url))).code).toBe(0);

  const open = browser();
  const dashboard = await terminal.run(["dashboard"], machineDeps(old.url, { open }));
  expect(dashboard).toEqual({ code: 1, out: "", err: `teamusage: ${NO_DASHBOARD_LINKS}\n` });
  expect(open).not.toHaveBeenCalled();

  const bodies = (path: string) => old.seen.filter((r) => r.path === path).map((r) => JSON.parse(r.body) as Record<string, unknown>);
  expect(bodies("/api/register")).toHaveLength(1);
  for (const body of bodies("/api/register")) expect(Object.keys(body).sort()).toEqual(["email", "inviteCode", "machineId", "machineLabel", "name"]);
  const uploads = bodies("/api/usage");
  expect(uploads.length).toBeGreaterThan(0);
  for (const body of uploads) {
    expect(Object.keys(body)).toEqual(["records"]);
    for (const record of body.records as object[]) expect(Object.keys(record).sort()).toEqual(RECORD_KEYS);
  }
});

test("a server that answers a path other than the dashboard's own page is refused: nothing is opened", async () => {
  const faulty = await startServerBehind(INVITE, (path) => (path === "/api/dashboard-link" ? Response.json({ path: "/teams", expiresIn: 300 }) : undefined));
  srv = faulty;
  await setUp(terminal, faulty.url, INVITE);
  const open = browser();
  const dashboard = await terminal.run(["dashboard"], machineDeps(faulty.url, { open }));
  expect(dashboard).toEqual({ code: 1, out: "", err: "teamusage: the server sent an unexpected response\n" });
  expect(open).not.toHaveBeenCalled();
});

test("against today's self-hosted server a member set up by the plugin alone opens the dashboard link and reads the stats in a terminal", async () => {
  srv = await startServer(INVITE);
  await expectReadsWithTheTokenAlone(terminal, srv.url, INVITE);
});
