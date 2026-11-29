import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SERVER } from "./config.fixture.js";
import { loadTokenConfig, saveConfig, updateConfigFile } from "./config.js";
import { dashboardDefaults, dashboardLink } from "./dashboard.js";
import { SYNC_ERRORS } from "./errors.js";
import { loadReport, reportDefaults } from "./report.js";
import { deps, makeConfigHome, removeConfigHome } from "./sync.fixture.js";
import { sync } from "./sync.js";

// The commands that only read with the token (`dashboard`, `stats` and their MCP tools) on a machine that registered
// from the plugin's settings: its file holds the token and its binding, and no name, email or server.

const TOKEN = "tok-SECRET-plugin";
const LINK = `/open#${"cd".repeat(32)}`;
const REPORT = { from: "2026-10-20", to: "2026-11-18", totals: { tokens: 0, costUsd: 0 }, members: [], models: [] };

/** What a sync that registered from the plugin's environment leaves in the file: the token and what it is bound to. */
const registeredByThePlugin = () => updateConfigFile({ token: TOKEN, tokenServerUrl: SERVER, tokenEmail: "ann@example.com" });

const link = (env: NodeJS.ProcessEnv, requestLink = vi.fn(async () => ({ path: LINK, expiresIn: 300 }))) =>
  dashboardLink({ ...dashboardDefaults(), env, requestLink, open: async () => {} });
const report = (env: NodeJS.ProcessEnv, fetchStats = vi.fn(async () => REPORT)) =>
  loadReport("me", "1m", { ...reportDefaults(), env, today: () => "2026-11-18", fetchStats });

let home: string;
beforeEach(() => {
  home = makeConfigHome();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  removeConfigHome(home);
});

test("with no name and email known, the token goes to the server it was issued for, not to the default address", async () => {
  registeredByThePlugin();
  const bound = { token: TOKEN, tokenServerUrl: SERVER, tokenEmail: "ann@example.com" };
  expect(loadTokenConfig({})).toEqual({ serverUrl: SERVER, email: "ann@example.com", ...bound });
  const requestLink = vi.fn(async () => ({ path: LINK, expiresIn: 300 }));
  expect((await link({}, requestLink)).serverUrl).toBe(SERVER);
  expect(requestLink).toHaveBeenCalledWith(SERVER, TOKEN);
  const fetchStats = vi.fn(async () => REPORT);
  await report({}, fetchStats);
  expect(fetchStats).toHaveBeenCalledWith(SERVER, TOKEN, expect.objectContaining({ member: "me" }));
});

test.each([
  ["a server", { TEAMUSAGE_SERVER_URL: "https://other.example" }],
  ["a server of the plugin's settings", { CLAUDE_PLUGIN_OPTION_SERVER_URL: "https://other.example" }],
  ["an email", { TEAMUSAGE_EMAIL: "bob@example.com" }],
])("%s in the environment other than the token's: the identity changed, and nothing is sent", async (_what, env) => {
  registeredByThePlugin();
  const requestLink = vi.fn();
  const fetchStats = vi.fn();
  await expect(link(env, requestLink)).rejects.toThrow(SYNC_ERRORS.identityChanged);
  await expect(report(env, fetchStats)).rejects.toThrow(SYNC_ERRORS.identityChanged);
  expect(requestLink).not.toHaveBeenCalled();
  expect(fetchStats).not.toHaveBeenCalled();
});

test("the same server in the environment, written another way, is the token's server", async () => {
  registeredByThePlugin();
  expect(loadTokenConfig({ TEAMUSAGE_SERVER_URL: `${SERVER}/` })?.serverUrl).toBe(SERVER);
});

test("a file with no token is not set up, and so is no file at all", async () => {
  await expect(link({})).rejects.toThrow(SYNC_ERRORS.notSetUp);
  updateConfigFile({ lastSuccessfulSync: "2026-11-17" });
  expect(loadTokenConfig({})).toBeNull();
  await expect(report({})).rejects.toThrow(SYNC_ERRORS.notSetUp);
});

test("a token missing its binding goes nowhere", async () => {
  updateConfigFile({ token: TOKEN, tokenEmail: "ann@example.com" });
  const requestLink = vi.fn();
  await expect(link({}, requestLink)).rejects.toThrow(SYNC_ERRORS.tokenUnbound);
  expect(requestLink).not.toHaveBeenCalled();
});

test("a sync does not run on the token alone: it may have to register, which needs a name and email", async () => {
  registeredByThePlugin();
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("this test has no network"));
  await expect(sync({ deps: deps(SERVER, { env: {} }) })).rejects.toThrow(SYNC_ERRORS.notSetUp);
  expect(fetch).not.toHaveBeenCalled();
});

test("with a name and email known, the configuration is the full one, as before", () => {
  saveConfig({ serverUrl: SERVER, name: "Ann", email: "ann@example.com", token: TOKEN, tokenServerUrl: SERVER, tokenEmail: "ann@example.com" });
  expect(loadTokenConfig({})).toMatchObject({ serverUrl: SERVER, name: "Ann", sources: { serverUrl: "file" } });
});
