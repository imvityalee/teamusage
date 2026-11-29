import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { HOSTED_SERVER_URL } from "@teamusage/shared";
import { saveConfig } from "./config.js";
import { SYNC_ERRORS } from "./errors.js";
import { askedFor, DEFAULT_TOKEN, standInForHostedService } from "./default-server.fixture.js";
import { sync } from "./sync.js";
import { deps, INVITE, makeConfigHome, removeConfigHome } from "./sync.fixture.js";

const PEOPLE = { name: "Ann", email: "ann@example.com" };
const NO_ADDRESS = { TEAMUSAGE_INVITE_CODE: INVITE, TEAMUSAGE_NAME: PEOPLE.name, TEAMUSAGE_EMAIL: PEOPLE.email };
const syncWith = (env: NodeJS.ProcessEnv) => sync({ deps: deps(HOSTED_SERVER_URL, { env }) });

let home: string;
let spy: MockInstance<typeof fetch>;
beforeEach(() => {
  home = makeConfigHome();
  spy = standInForHostedService();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  removeConfigHome(home);
});

const bodiesOf = (suffix: string): unknown[] =>
  spy.mock.calls.filter(([u]) => String(u).endsWith(suffix)).map(([, init]) => JSON.parse(String(init?.body)));

test("an invite code from the environment registers against the default address, as against an address from the environment", async () => {
  await syncWith(NO_ADDRESS);
  expect(askedFor(spy)).toEqual([`${HOSTED_SERVER_URL}/api/register`, `${HOSTED_SERVER_URL}/api/usage`]);
  expect(bodiesOf("/api/register")).toEqual([expect.objectContaining({ inviteCode: INVITE, ...PEOPLE })]);
  expect(spy.mock.calls[1]![1]?.headers).toMatchObject({ Authorization: `Bearer ${DEFAULT_TOKEN}` });
});

test("an invite code from the config file is never sent to the default address: only an address from the file may receive it", async () => {
  saveConfig({ serverUrl: "", ...PEOPLE, inviteCode: INVITE });
  await expect(syncWith({})).rejects.toThrow(SYNC_ERRORS.noToken);
  expect(spy).not.toHaveBeenCalled();
});

test("a token bound to another server is refused before any request when the default gives the address", async () => {
  saveConfig({ serverUrl: "", ...PEOPLE, token: "t", tokenServerUrl: "https://usage.example.com", tokenEmail: PEOPLE.email });
  await expect(syncWith({ TEAMUSAGE_INVITE_CODE: INVITE })).rejects.toThrow(SYNC_ERRORS.identityChanged);
  expect(spy).not.toHaveBeenCalled();
});
