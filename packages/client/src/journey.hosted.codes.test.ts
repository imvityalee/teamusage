import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { postFromPage, signIn } from "../../server/src/hosted.fixture.js";
import { SIGNED_OUT_AFTER_SETUP } from "./cli-dashboard.js";
import { configFile } from "./config.js";
import { SYNC_ERRORS } from "./errors.js";
import { browser, machineDeps, makeClock, openInBrowser, pluginEnv, readTeam, recent, sessionOf, setUp, T0, useTerminal } from "./journey.fixture.js";
import { rec } from "./sync.fixture.js";
import { countRows, startHostedServer, type HostedTestServer } from "./test-server.js";

// Whole journeys of client 0.4.0 against a hosted server: what happens to a machine when its team's code or its own
// registration changes on the server.

const terminal = useTerminal();
let srv: HostedTestServer;
let fetchSpy: MockInstance<typeof fetch>;

beforeEach(async () => {
  srv = await startHostedServer({}, makeClock().now);
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(() => srv.close());

const registrations = (): number => fetchSpy.mock.calls.filter(([address]) => String(address) === `${srv.url}/api/register`).length;

/** The Every-member team's owner's browser, signed in with GitHub. */
const ownerCookie = (): Promise<string> => signIn(srv.app, srv.members.ownerSignIn);
const ownerPost = (path: string, body: unknown, Cookie: string) => postFromPage(srv.app, path, body, { Cookie }, { origin: srv.origin });

/** The owner replaces the team's code; returns the new one. */
async function replaceCode(): Promise<string> {
  const rotated = await ownerPost(`/api/teams/${srv.members.publicId}/code/rotate`, {}, await ownerCookie());
  expect(rotated.status).toBe(200);
  return ((await rotated.json()) as { code: string }).code;
}

/** A machine that is not set up, holding `code` in its environment, running `sync` when the client's clock says `minutes` after the first moment. */
const syncWithCode = (code: string, minutes: number) =>
  terminal.run(["sync"], machineDeps(srv.url, { env: pluginEnv(srv.url, code, "bea@example.com"), now: () => new Date(T0 + minutes * 60_000) }));

test("a team whose code was replaced: its machines keep syncing, a new machine asks with the old code once, then the new code works at once", async () => {
  await setUp(terminal, srv.url, srv.members.code);
  const newCode = await replaceCode();
  for (let i = 0; i < 2; i++) expect(await terminal.run(["sync"], machineDeps(srv.url))).toMatchObject({ code: 0, err: "" });

  terminal.newMachine();
  const oldCode = srv.members.code;
  expect(await syncWithCode(oldCode, 0)).toMatchObject({ code: 1, err: `teamusage: ${SYNC_ERRORS.inviteRefused}\n` });
  expect(registrations()).toBe(2);   // Ann's setup and this refusal
  for (const minutes of [30, 59]) {
    expect(await syncWithCode(oldCode, minutes)).toMatchObject({ code: 1, err: `teamusage: ${SYNC_ERRORS.invitePaused}\n` });
  }
  expect(registrations()).toBe(2);

  expect(await syncWithCode(newCode, 59)).toMatchObject({ code: 0, err: "" });
  expect(registrations()).toBe(3);
});

test("an hour after the old code was refused, the server is asked with it again", async () => {
  const oldCode = srv.members.code;
  await replaceCode();
  expect((await syncWithCode(oldCode, 0)).err).toBe(`teamusage: ${SYNC_ERRORS.inviteRefused}\n`);
  expect(registrations()).toBe(1);
  expect((await syncWithCode(oldCode, 60)).err).toBe(`teamusage: ${SYNC_ERRORS.inviteRefused}\n`);
  expect(registrations()).toBe(2);
});

/** Ann's usage: 30 records of the day before the journeys' day, and 5 of an earlier day, which a sync since the last one leaves out. */
const EARLIER = Array.from({ length: 5 }, (_, i) => rec(100 + i, { date: "2026-11-05" }));
const EVERYTHING = [...recent(30), ...EARLIER];
const collectSince = async (since?: string) => (since === undefined ? EVERYTHING : EVERYTHING.filter((record) => record.date >= since));

test("an admin removes the member's machine: the next quiet sync is rejected, the code in the environment registers it again, sends everything again and the dashboard works", async () => {
  const plugin = (code?: string) => machineDeps(srv.url, { env: pluginEnv(srv.url, code), collect: collectSince });
  expect(await terminal.run(["sync"], plugin(srv.members.code))).toMatchObject({ code: 0 });
  const cookie = await ownerCookie();
  const listed = await srv.app.request(`/api/teams/${srv.members.publicId}/members`, { headers: { Cookie: cookie } });
  const machine = ((await listed.json()) as { members: { machines: { id: string }[] }[] }).members[0]!.machines[0]!;
  const removed = await ownerPost(`/api/teams/${srv.members.publicId}/removals`, { members: [], machines: [machine.id], rotateCode: false }, cookie);
  expect(removed.status).toBe(200);
  expect(countRows(srv.db, "usage")).toBe(0);

  expect(await terminal.run(["sync", "--quiet"], plugin())).toEqual({ code: 0, out: "", err: "" });
  expect(readFileSync(configFile("sync.log"), "utf8")).toContain(`sync failed: ${SYNC_ERRORS.tokenRejected}`);
  expect(await terminal.run(["sync"], plugin(srv.members.code))).toMatchObject({ code: 0, err: "" });
  expect(countRows(srv.db, "usage")).toBe(EVERYTHING.length);

  const open = browser();
  expect((await terminal.run(["dashboard"], { ...plugin(), open })).code).toBe(0);
  expect(open).toHaveBeenCalledOnce();
});

test("a second setup on the same machine signs out the browser the dashboard link opened, and says so", async () => {
  await setUp(terminal, srv.url, srv.members.code);
  const open = browser();
  await terminal.run(["dashboard"], machineDeps(srv.url, { open }));
  const opened = await openInBrowser(srv.url, srv.origin, open.mock.calls[0]![0]);
  const cookie = sessionOf(opened);
  expect((await readTeam(srv.url, cookie)).status).toBe(200);

  const second = await setUp(terminal, srv.url, srv.members.code);
  expect(second.out).toContain(SIGNED_OUT_AFTER_SETUP);
  expect((await readTeam(srv.url, cookie)).status).toBe(401);
});
