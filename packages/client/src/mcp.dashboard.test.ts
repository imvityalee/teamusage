import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "./api.js";
import { BROWSER_NOT_OPENED, BrowserError } from "./browser.js";
import { boundConfig, SERVER } from "./config.fixture.js";
import { DASHBOARD_ADMINS_ONLY, NO_DASHBOARD_LINKS, type DashboardDeps } from "./dashboard.js";
import { SYNC_ERRORS } from "./errors.js";
import { handleTool, TOOLS } from "./mcp.js";
import { makeConfigHome, removeConfigHome } from "./sync.fixture.js";

const LINK = `/open#${"ab".repeat(32)}`;
const HEX_RUN = /[a-f0-9]{64}/;

/** The tool's dependencies: a set-up machine, a server that hands out a link, and a browser spy. */
const world = (over: Partial<DashboardDeps> = {}) => ({
  env: {},
  loadConfig: () => boundConfig(),
  requestLink: async () => ({ path: LINK, expiresIn: 300 }),
  open: vi.fn(async () => {}),
  log: vi.fn(),
  ...over,
});
const refused = (error: Error) => world({ requestLink: async () => Promise.reject(error) });

let home: string;
beforeEach(() => {
  home = makeConfigHome();
});
afterEach(() => {
  vi.unstubAllEnvs();
  removeConfigHome(home);
});

test("TOOLS lists four tools; open_dashboard takes no property", () => {
  expect(TOOLS.map((t) => t.name)).toEqual(["sync_usage", "get_my_usage", "get_team_usage", "open_dashboard"]);
  const tool = TOOLS.find((t) => t.name === "open_dashboard")!;
  expect(tool.inputSchema).toEqual({ type: "object", properties: {}, additionalProperties: false });
  expect(tool.description).toBe(
    "Open the team dashboard in the user's browser, signed in as this machine's member, with a link that works once. Returns no link.",
  );
});

test("open_dashboard opens the link and answers the server and the seconds, exactly, with no link", async () => {
  const deps = world();
  const answer = await handleTool("open_dashboard", {}, deps);
  expect(answer).toEqual({ text: `{"opened":true,"server":"${SERVER}","expiresInSeconds":300}` });
  expect(deps.open).toHaveBeenCalledExactlyOnceWith(`${SERVER}${LINK}`);
});

test("open_dashboard with no arguments at all is the same call", async () => {
  expect(await handleTool("open_dashboard", undefined, world())).toEqual({ text: `{"opened":true,"server":"${SERVER}","expiresInSeconds":300}` });
});

test("an argument is invalid input and opens nothing", async () => {
  const deps = world();
  expect(await handleTool("open_dashboard", { print: true }, deps)).toEqual({ isError: true, text: "invalid input; see the tool's input schema" });
  expect(deps.open).not.toHaveBeenCalled();
});

const GENERIC = "the tool failed unexpectedly";
const boundElsewhere = () => ({ ...boundConfig(), tokenServerUrl: "https://other.example" });
const fromElsewhere = async () => ({ path: `https://evil.example${LINK}`, expiresIn: 300 });

test.each([
  ["not set up", world({ loadConfig: () => null }), SYNC_ERRORS.notSetUp],
  ["a token bound elsewhere", world({ loadConfig: boundElsewhere }), SYNC_ERRORS.identityChanged],
  ["a 401", refused(new ApiError(401, "server responded 401: unauthorized")), SYNC_ERRORS.tokenRejected],
  ["a 403", refused(new ApiError(403, "server responded 403: limited")), DASHBOARD_ADMINS_ONLY],
  ["a 404", refused(new ApiError(404, "server responded 404")), NO_DASHBOARD_LINKS],
  ["a 500", refused(new ApiError(500, "server responded 500")), "server error: server responded 500"],
  ["no answer", refused(new ApiError(0, "could not reach the server")), "server error: could not reach the server"],
  ["a path from another server", world({ requestLink: fromElsewhere }), "server error: the server sent an unexpected response"],
  ["no browser", world({ open: async () => Promise.reject(new BrowserError()) }), BROWSER_NOT_OPENED],
  ["an Error whose message holds the link", world({ open: async (url) => Promise.reject(new Error(`could not open ${url}`)) }), GENERIC],
  ["an error code whose text holds the link", world({ open: async (url) => Promise.reject(Object.assign(new Error(url), { code: "ENOENT" })) }), GENERIC],
])("%s: the tool's text is the error that says what to do, and holds no link", async (_what, deps, text) => {
  const answer = await handleTool("open_dashboard", {}, deps);
  expect(answer).toEqual({ isError: true, text });
  expect(answer.text).not.toMatch(HEX_RUN);
});
