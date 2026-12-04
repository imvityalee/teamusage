import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HOSTED_SERVER_URL } from "@teamusage/shared";
import { assertTokenBound, loadConfig, saveConfig } from "./config.js";
import { normalizeServerUrl } from "./server-url.js";
import { SYNC_ERRORS } from "./errors.js";

const PEOPLE = { name: "Ann", email: "ann@example.com" };
const PEOPLE_ENV = { TEAMUSAGE_NAME: "Ann", TEAMUSAGE_EMAIL: "ann@example.com" };

let home: string;
beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "teamusage-default-"));
  vi.stubEnv("XDG_CONFIG_HOME", home);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

test("the hosted address is an https origin that normalising leaves as it is", () => {
  expect(normalizeServerUrl(HOSTED_SERVER_URL)).toBe(HOSTED_SERVER_URL);
});

test("with no file and no address in the environment, the hosted address is the server, and its source is the default", () => {
  const cfg = loadConfig(PEOPLE_ENV);
  expect(cfg?.serverUrl).toBe(HOSTED_SERVER_URL);
  expect(cfg?.sources).toEqual({ serverUrl: "default" });
});

test("a file that holds the name and email but no address falls to the default too", () => {
  saveConfig({ serverUrl: "", ...PEOPLE });
  expect(loadConfig({})).toMatchObject({ serverUrl: HOSTED_SERVER_URL, sources: { serverUrl: "default" } });
});

test("the default never makes a configuration of its own: without a name and an email there is none", () => {
  expect(loadConfig({})).toBeNull();
  expect(loadConfig({ TEAMUSAGE_NAME: "Ann" })).toBeNull();
});

test("an address in the file wins over the default", () => {
  saveConfig({ serverUrl: "https://usage.example.com", ...PEOPLE });
  expect(loadConfig({})).toMatchObject({ serverUrl: "https://usage.example.com", sources: { serverUrl: "file" } });
});

test("an address in the environment wins over the default", () => {
  const cfg = loadConfig({ ...PEOPLE_ENV, TEAMUSAGE_SERVER_URL: "https://usage.example.com" });
  expect(cfg).toMatchObject({ serverUrl: "https://usage.example.com", sources: { serverUrl: "env" } });
});

test.each([["TEAMUSAGE_SERVER_URL"], ["CLAUDE_PLUGIN_OPTION_SERVER_URL"]])("an empty %s counts as not given", (key) => {
  expect(loadConfig({ ...PEOPLE_ENV, [key]: "" })?.sources).toEqual({ serverUrl: "default" });
  expect(loadConfig({ ...PEOPLE_ENV, [key]: "   " })?.sources).toEqual({ serverUrl: "default" });
});

test("a token bound to another server is refused with identityChanged: the default never moves a token", () => {
  saveConfig({ serverUrl: "https://usage.example.com", ...PEOPLE, token: "t", tokenServerUrl: "https://usage.example.com", tokenEmail: PEOPLE.email });
  expect(() => assertTokenBound(loadConfig({})!)).not.toThrow();
  saveConfig({ serverUrl: "", ...PEOPLE, token: "t", tokenServerUrl: "https://usage.example.com", tokenEmail: PEOPLE.email });
  expect(() => assertTokenBound(loadConfig({})!)).toThrow(SYNC_ERRORS.identityChanged);
});

test("a token bound to the hosted address is accepted when the default gives the address", () => {
  saveConfig({ serverUrl: "", ...PEOPLE, token: "t", tokenServerUrl: HOSTED_SERVER_URL, tokenEmail: PEOPLE.email });
  expect(() => assertTokenBound(loadConfig({})!)).not.toThrow();
});
