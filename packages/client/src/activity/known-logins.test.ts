import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { configFile } from "../config.js";
import { makeConfigHome, removeConfigHome } from "../sync.fixture.js";
import { ACME, GLOBEX, SECRETS } from "./activity.fixture.js";
import { readKnownLogins, rememberCurrentLogin } from "./known-logins.js";

let configHome: string;
let home: string;
beforeEach(() => {
  configHome = makeConfigHome();
  home = mkdtempSync(path.join(tmpdir(), "teamusage-home-"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  removeConfigHome(configHome);
  rmSync(home, { recursive: true, force: true });
});

/** Logs this machine's Claude Code into an account, as `.claude.json` records it. */
function logIn(oauthAccount: Record<string, unknown> | undefined): void {
  const account = oauthAccount && { accountUuid: SECRETS.account, emailAddress: SECRETS.email, displayName: "Ann", ...oauthAccount };
  writeFileSync(path.join(home, ".claude.json"), JSON.stringify({ numStartups: 7, oauthAccount: account }));
}
const acme = { organizationUuid: SECRETS.acme, organizationType: "claude_team", organizationName: "Acme", seatTier: "premium" };
const globex = { organizationUuid: SECRETS.globex, organizationType: "claude_enterprise", organizationName: "Globex" };
const personal = { organizationUuid: SECRETS.home, organizationType: "claude_max", userRateLimitTier: "default_claude_max_5x" };
const remember = () => rememberCurrentLogin({ env: {}, home });
const file = () => configFile("known-logins.json");

test("the current login is remembered under its organisation, with the label the token records carry", () => {
  logIn(acme);
  expect(remember()).toEqual(new Map([[SECRETS.acme, ACME]]));
  expect(readKnownLogins()).toEqual(new Map([[SECRETS.acme, ACME]]));
});

test("the file is readable by this user only and holds no e-mail, name or account id", () => {
  logIn(acme);
  remember();
  expect(statSync(file()).mode & 0o777).toBe(0o600);
  const text = readFileSync(file(), "utf8");
  expect(text).toContain(SECRETS.acme);
  for (const absent of [SECRETS.email, SECRETS.account, "Ann", "emailAddress", "accountUuid"]) expect(text).not.toContain(absent);
});

test("a second login on the same machine is added, and the first is kept", () => {
  logIn(acme);
  remember();
  logIn(globex);
  expect(remember()).toEqual(new Map([[SECRETS.acme, ACME], [SECRETS.globex, GLOBEX]]));
});

test("a login seen again takes its new label", () => {
  logIn(acme);
  remember();
  logIn({ ...acme, organizationName: "Acme Corp", seatTier: "standard" });
  expect(remember()).toEqual(new Map([[SECRETS.acme, { kind: "team", org: "Acme Corp", plan: "team_standard" }]]));
});

test.each([
  ["its organisation's name", { organizationName: "Acme Corp" }, { kind: "team", org: "Acme Corp", plan: "team_premium" }],
  ["its seat tier", { seatTier: "standard" }, { kind: "team", org: "Acme", plan: "team_standard" }],
])("a login seen again with only %s changed takes the new label, and the file has it", (_name, change, label) => {
  logIn(acme);
  remember();
  logIn({ ...acme, ...change });
  expect(remember()).toEqual(new Map([[SECRETS.acme, label]]));
  expect(readKnownLogins()).toEqual(new Map([[SECRETS.acme, label]]));
});

test("a personal login is remembered as personal", () => {
  logIn(personal);
  expect(remember()).toEqual(new Map([[SECRETS.home, { kind: "personal", plan: "max_5x" }]]));
});

test.each([
  ["an API key (no login)", undefined],
  ["a login without an organisation id", { organizationType: "claude_team", organizationName: "Acme" }],
  ["a login of an unknown kind", { organizationUuid: SECRETS.acme, organizationType: "claude_something" }],
  ["a login whose organisation id is not a short name", { ...acme, organizationUuid: "x".repeat(65) }],
])("%s adds nothing, and what was remembered stays", (_name, oauthAccount) => {
  logIn(globex);
  remember();
  const before = readFileSync(file(), "utf8");
  logIn(oauthAccount);
  expect(remember()).toEqual(new Map([[SECRETS.globex, GLOBEX]]));
  expect(readFileSync(file(), "utf8")).toBe(before);
});

test("without a login and without a file there is nothing, and no file is made", () => {
  expect(remember()).toEqual(new Map());
  expect(readKnownLogins()).toEqual(new Map());
  expect(() => statSync(file())).toThrow();
});

test.each(["not json", "[]", '{"organisations":[]}', '{"organisations":"x"}', "null"])("a damaged file (%s) counts as empty and is written anew", (text) => {
  mkdirSync(path.dirname(file()), { recursive: true });
  writeFileSync(file(), text);
  expect(readKnownLogins()).toEqual(new Map());
  logIn(acme);
  expect(remember()).toEqual(new Map([[SECRETS.acme, ACME]]));
  expect(readKnownLogins()).toEqual(new Map([[SECRETS.acme, ACME]]));
});

test("an entry that is not a label is dropped and the others are kept", () => {
  mkdirSync(path.dirname(file()), { recursive: true });
  const organisations = { [SECRETS.acme]: ACME, [SECRETS.globex]: { kind: "company" }, [SECRETS.home]: "personal", "": ACME };
  writeFileSync(file(), JSON.stringify({ organisations }));
  expect(readKnownLogins()).toEqual(new Map([[SECRETS.acme, ACME]]));
});

test("when the file cannot be written the login is still known for this run, and nothing is thrown", () => {
  writeFileSync(path.join(configHome, "teamusage"), "a file where the directory should be");
  logIn(acme);
  expect(remember()).toEqual(new Map([[SECRETS.acme, ACME]]));
  expect(readKnownLogins()).toEqual(new Map());
});
