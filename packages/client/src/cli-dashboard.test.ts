import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { ApiError } from "./api.js";
import { BROWSER_NOT_OPENED, BrowserError } from "./browser.js";
import { SIGNED_OUT_AFTER_SETUP } from "./cli-dashboard.js";
import { main } from "./cli.js";
import { boundConfig, SERVER } from "./config.fixture.js";
import { DASHBOARD_ADMINS_ONLY, NO_DASHBOARD_LINKS, type DashboardDeps } from "./dashboard.js";
import { SYNC_ERRORS } from "./errors.js";
import { envFor, INVITE, makeConfigHome, many, removeConfigHome } from "./sync.fixture.js";
import { startServer, type TestServer } from "./test-server.js";

const LINK = `/open#${"ab".repeat(32)}`;
const HEX_RUN = /[a-f0-9]{64}/;

let home: string;
let out: MockInstance<typeof process.stdout.write>;
let err: MockInstance<typeof process.stderr.write>;
const printed = (m: MockInstance<typeof process.stdout.write>) => m.mock.calls.map(([c]) => String(c)).join("");

beforeEach(() => {
  home = makeConfigHome();
  out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  removeConfigHome(home);
});

const dashboard = (over: Partial<DashboardDeps> = {}): Partial<DashboardDeps> => ({
  env: {},
  loadConfig: () => boundConfig(),
  requestLink: async () => ({ path: LINK, expiresIn: 300 }),
  open: vi.fn(async () => {}),
  ...over,
});

test("dashboard opens the link and says where, that it works once, and within how long", async () => {
  const open = vi.fn(async () => {});
  expect(await main(["dashboard"], dashboard({ open }))).toBe(0);
  expect(open).toHaveBeenCalledExactlyOnceWith(`${SERVER}${LINK}`);
  expect(printed(out)).toBe(`Opened the team dashboard in your browser (${SERVER}). The link works once, within 5 minutes.\n`);
  expect(printed(err)).toBe("");
});

test("dashboard --print writes the link alone to stdout, the warning to stderr, and opens nothing", async () => {
  const open = vi.fn(async () => {});
  expect(await main(["dashboard", "--print"], dashboard({ open }))).toBe(0);
  expect(printed(out)).toBe(`${SERVER}${LINK}\n`);
  expect(printed(err)).toBe("Open this link within 5 minutes. It signs a browser in as you: do not share it.\n");
  expect(open).not.toHaveBeenCalled();
});

test.each([["--bogus"], ["now"], ["--print=yes"]])("dashboard %s is a usage error (exit 2) and asks for nothing", async (arg) => {
  const requestLink = vi.fn();
  expect(await main(["dashboard", arg], dashboard({ requestLink }))).toBe(2);
  expect(requestLink).not.toHaveBeenCalled();
  expect(printed(out)).toBe("");
});

test.each([
  ["not set up", { loadConfig: () => null }, SYNC_ERRORS.notSetUp],
  ["a token bound elsewhere", { loadConfig: () => ({ ...boundConfig(), tokenServerUrl: "https://other.example" }) }, SYNC_ERRORS.identityChanged],
  ["a 401", { requestLink: async () => Promise.reject(new ApiError(401, "server responded 401: unauthorized")) }, SYNC_ERRORS.tokenRejected],
  ["a 403", { requestLink: async () => Promise.reject(new ApiError(403, "server responded 403: limited")) }, DASHBOARD_ADMINS_ONLY],
  ["a 404", { requestLink: async () => Promise.reject(new ApiError(404, "server responded 404")) }, NO_DASHBOARD_LINKS],
  ["a 500", { requestLink: async () => Promise.reject(new ApiError(500, "server responded 500")) }, "server responded 500"],
  ["no browser", { open: async () => Promise.reject(new BrowserError()) }, BROWSER_NOT_OPENED],
] as [string, Partial<DashboardDeps>, string][])("dashboard with %s exits 1 with its message on stderr and no link anywhere", async (_what, over, message) => {
  expect(await main(["dashboard"], dashboard(over))).toBe(1);
  expect(printed(err)).toBe(`teamusage: ${message}\n`);
  expect(printed(out)).toBe("");
  expect(printed(err)).not.toMatch(HEX_RUN);
});

test("dashboard --print with a refusal prints its message and no link", async () => {
  const requestLink = async () => Promise.reject(new ApiError(403, "server responded 403: limited"));
  expect(await main(["dashboard", "--print"], dashboard({ requestLink }))).toBe(1);
  expect(printed(out)).toBe("");
  expect(printed(err)).toBe(`teamusage: ${DASHBOARD_ADMINS_ONLY}\n`);
});

test("the usage text lists the dashboard command", async () => {
  expect(await main(["--help"])).toBe(0);
  expect(printed(out)).toContain("  dashboard [--print]\n      Open your team's dashboard in the browser, signed in as you.");
});

test("the signed-out line is the fixed text", () => {
  expect(SIGNED_OUT_AFTER_SETUP).toBe(
    "If the team dashboard was open in a browser from this machine, it is signed out now; open it again with `teamusage dashboard`.",
  );
});

const setupArgs = (url: string) => ["setup", "--server", url, "--invite", INVITE, "--name", "Ann", "--email", "ann@example.com", "--no-codex"];
const setupDeps = (url: string) => ({
  collect: vi.fn(async () => many(1)),
  env: envFor(url),
  today: () => "2026-11-18",
  now: () => new Date("2026-11-18T12:00:00Z"),
  accounts: () => ({ claude: null, codex: null }),
  log: vi.fn(),
  interactive: false,
});

test("a second setup prints the signed-out line; the first does not", async () => {
  const srv: TestServer = await startServer(INVITE);
  try {
    expect(await main(setupArgs(srv.url), setupDeps(srv.url))).toBe(0);
    expect(printed(out)).not.toContain(SIGNED_OUT_AFTER_SETUP);
    out.mockClear();
    expect(await main(setupArgs(srv.url), setupDeps(srv.url))).toBe(0);
    expect(printed(out)).toContain(`with ${srv.url}.\n${SIGNED_OUT_AFTER_SETUP}\n`);
  } finally {
    await srv.close();
  }
});

test("a second setup with another server prints no signed-out line: nothing was signed out on the first", async () => {
  const first: TestServer = await startServer(INVITE);
  const second: TestServer = await startServer(INVITE);
  try {
    expect(await main(setupArgs(first.url), setupDeps(first.url))).toBe(0);
    out.mockClear();
    expect(await main(setupArgs(second.url), setupDeps(second.url))).toBe(0);
    expect(printed(out)).toContain(`with ${second.url}.\n`);
    expect(printed(out)).not.toContain(SIGNED_OUT_AFTER_SETUP);
  } finally {
    await first.close();
    await second.close();
  }
});
