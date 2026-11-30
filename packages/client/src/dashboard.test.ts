import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "./api.js";
import { BROWSER_NOT_OPENED, BrowserError } from "./browser.js";
import { boundConfig, SERVER } from "./config.fixture.js";
import { loadConfig, saveConfig } from "./config.js";
import { DASHBOARD_ADMINS_ONLY, dashboardLink, NO_DASHBOARD_LINKS, openDashboard, type DashboardDeps } from "./dashboard.js";
import { SYNC_ERRORS } from "./errors.js";
import { makeConfigHome, removeConfigHome } from "./sync.fixture.js";

const LINK = `/open#${"ab".repeat(32)}`;

/** A set-up machine whose server hands out a link that works for 300 seconds, and a browser that opens it. */
const world = (over: Partial<DashboardDeps> = {}): DashboardDeps => ({
  env: {},
  loadConfig: () => boundConfig(),
  requestLink: async () => ({ path: LINK, expiresIn: 300 }),
  open: async () => {},
  ...over,
});
const refusedWith = (error: Error) => world({ requestLink: async () => Promise.reject(error) });

let home: string;
beforeEach(() => {
  home = makeConfigHome();
});
afterEach(() => {
  vi.unstubAllEnvs();
  removeConfigHome(home);
});

test("the 403 and 404 messages are the fixed texts", () => {
  expect(DASHBOARD_ADMINS_ONLY).toBe("this team's dashboard is open only to its owner, admins and viewers; your own numbers are available with `teamusage stats`");
  expect(NO_DASHBOARD_LINKS).toBe(
    "this server has no dashboard links; it is older than teamusage 0.4.0, so open its address in a browser and sign in with the invite code",
  );
});

test("the client opens the path on its own server, whatever the server answers", async () => {
  const opened: string[] = [];
  const deps = world({ requestLink: async () => ({ path: `/open#${"ab".repeat(32)}`, expiresIn: 300 }), open: async (u) => void opened.push(u) });
  expect(await openDashboard(deps)).toEqual({ serverUrl: SERVER, expiresIn: 300 });
  expect(opened).toEqual([`${SERVER}/open#${"ab".repeat(32)}`]);
});

test.each(["https://evil.example/open#" + "ab".repeat(32), "//evil.example/open#" + "ab".repeat(32), "/open#short", "/open?next=//x#" + "ab".repeat(32), "/teams", ""])(
  "a path that is not /open# and 64 hex characters opens nothing: %s",
  async (path) => {
    const open = vi.fn();
    await expect(openDashboard(world({ requestLink: async () => ({ path, expiresIn: 300 }), open }))).rejects.toThrow("the server sent an unexpected response");
    expect(open).not.toHaveBeenCalled();
  },
);

test.each([
  ["upper-case hex", `/open#${"AB".repeat(32)}`],
  ["65 hex characters", `/open#${"ab".repeat(32)}a`],
  ["a trailing newline", `/open#${"ab".repeat(32)}\n`],
])("a path with %s opens nothing", async (_what, path) => {
  const open = vi.fn();
  await expect(openDashboard(world({ requestLink: async () => ({ path, expiresIn: 300 }), open }))).rejects.toThrow("the server sent an unexpected response");
  expect(open).not.toHaveBeenCalled();
});

test("a server address with a path keeps it: the link opens under that path", async () => {
  const open = vi.fn(async () => {});
  await openDashboard(world({ loadConfig: () => boundConfig("https://host.example/usage"), open }));
  expect(open).toHaveBeenCalledExactlyOnceWith(`https://host.example/usage${LINK}`);
});

test("a server address saved with a trailing slash gives one slash before open", async () => {
  saveConfig({ ...boundConfig("https://host.example/usage/"), tokenServerUrl: "https://host.example/usage" });
  const open = vi.fn(async () => {});
  const requestLink = vi.fn(async () => ({ path: LINK, expiresIn: 300 }));
  await openDashboard(world({ loadConfig, requestLink, open }));
  expect(requestLink).toHaveBeenCalledExactlyOnceWith("https://host.example/usage", "tok-SECRET-bound");
  expect(open).toHaveBeenCalledExactlyOnceWith(`https://host.example/usage${LINK}`);
});

test.each([0, 3601, 1.5, -300, Number.NaN, "300"])("a link that works for %s seconds is refused and opens nothing", async (expiresIn) => {
  const open = vi.fn();
  const requestLink = async () => ({ path: LINK, expiresIn: expiresIn as number });
  await expect(openDashboard(world({ requestLink, open }))).rejects.toThrow("the server sent an unexpected response");
  expect(open).not.toHaveBeenCalled();
});

test.each([1, 3600])("a link that works for %s seconds is accepted", async (expiresIn) => {
  expect(await dashboardLink(world({ requestLink: async () => ({ path: LINK, expiresIn }) }))).toEqual({ url: `${SERVER}${LINK}`, serverUrl: SERVER, expiresIn });
});

test.each([
  ["no configuration", () => null, SYNC_ERRORS.notSetUp],
  ["no token", () => ({ ...boundConfig(), token: undefined }), SYNC_ERRORS.notSetUp],
  ["a token bound to no server", () => ({ ...boundConfig(), tokenServerUrl: undefined }), SYNC_ERRORS.tokenUnbound],
  ["a token bound to another server", () => ({ ...boundConfig(), tokenServerUrl: "https://other.example" }), SYNC_ERRORS.identityChanged],
  ["a token bound to another email", () => ({ ...boundConfig(), tokenEmail: "bob@example.com" }), SYNC_ERRORS.identityChanged],
])("%s: the token is never sent and nothing opens", async (_what, loadConfig, message) => {
  const requestLink = vi.fn();
  const open = vi.fn();
  await expect(openDashboard(world({ loadConfig, requestLink, open }))).rejects.toThrow(message);
  expect(requestLink).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
});

test.each([
  [401, SYNC_ERRORS.tokenRejected],
  [403, DASHBOARD_ADMINS_ONLY],
  [404, NO_DASHBOARD_LINKS],
])("a %i from the server is its fixed message", async (status, message) => {
  const failure = await openDashboard(refusedWith(new ApiError(status, `server responded ${status}: refused`))).catch((e: unknown) => e);
  expect((failure as Error).message).toBe(message);
});

test.each([
  ["a 429", new ApiError(429, "server responded 429: too many requests", 30)],
  ["a 500", new ApiError(500, "server responded 500")],
  ["no answer", new ApiError(0, "could not reach the server")],
])("%s is the ApiError as it is", async (_what, original) => {
  await expect(openDashboard(refusedWith(original))).rejects.toBe(original);
});

test("a browser that cannot be opened is the BrowserError with its fixed message", async () => {
  const failure = await openDashboard(world({ open: async () => Promise.reject(new BrowserError()) })).catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(BrowserError);
  expect((failure as Error).message).toBe(BROWSER_NOT_OPENED);
});

test("dashboardLink gives the link and opens nothing", async () => {
  const open = vi.fn();
  expect(await dashboardLink(world({ open }))).toEqual({ url: `${SERVER}${LINK}`, serverUrl: SERVER, expiresIn: 300 });
  expect(open).not.toHaveBeenCalled();
});
