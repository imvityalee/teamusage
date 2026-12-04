import { describe, expect, test } from "vitest";
import { record } from "./app.fixture.js";
import * as selfHosted from "./app.harness.js";
import { clientVersionOf } from "./client-version.js";
import { requestAs, twoTeams, type World } from "./hosted.two-teams.fixture.js";

// The version a client reports with a sync is kept on its machine's row. Team B's machine sends; team A's machine has
// the same id.

const NOW = Date.parse("2026-11-26T10:30:00.000Z");
const versions = (w: World) => w.db.prepare("select team_id, client_version from machines order by team_id").all();
const sync = (w: World, userAgent?: string) => {
  const { name, headers } = w.callers.machineB;
  const caller = { name, headers: userAgent === undefined ? headers : { ...headers, "User-Agent": userAgent } };
  return requestAs(w.app, caller, "/api/usage", { method: "POST", body: { records: [record()] } });
};

test("a sync stores the client's version on its own machine's row, and the next sync replaces it", async () => {
  const w = await twoTeams({ now: () => NOW });
  const { A, B } = w.teams;
  expect(versions(w)).toEqual([{ team_id: A.id, client_version: null }, { team_id: B.id, client_version: null }]);
  expect((await sync(w, "teamusage/0.5.0")).status).toBe(200);
  expect(versions(w)).toEqual([{ team_id: A.id, client_version: null }, { team_id: B.id, client_version: "0.5.0" }]);
  expect((await sync(w, "teamusage/0.6.0-beta.1")).status).toBe(200);
  expect(versions(w)[1]).toEqual({ team_id: B.id, client_version: "0.6.0-beta.1" });
});

test("a sync without a version, or with a bad one, is accepted and stores none", async () => {
  const w = await twoTeams({ now: () => NOW });
  for (const bad of [undefined, "teamusage/latest", "curl/8.4.0", `teamusage/1.${"0".repeat(31)}`]) {
    await sync(w, "teamusage/0.5.0");
    const res = await sync(w, bad);
    expect([bad, res.status, await res.json()]).toEqual([bad, 200, { stored: 1, kept: 0 }]);
    expect(versions(w)[1]).toEqual({ team_id: w.teams.B.id, client_version: null });
  }
});

test("a version is digits and dots with an optional pre-release tag, at most 32 characters, after the client's name", () => {
  const read = (v: string) => clientVersionOf(`teamusage/${v}`);
  expect(["0.5.0", "12.0", "1", "0.5.0-beta.1", "0.5.0-rc-2", `1.${"0".repeat(30)}`].map(read)).toEqual(["0.5.0", "12.0", "1", "0.5.0-beta.1", "0.5.0-rc-2", `1.${"0".repeat(30)}`]);
  for (const bad of ["", "v0.5.0", "0.5.", ".5", "0..5", "0.5.0-", "0.5.0-β", "0.5.0+build", "0.5.0-a..b", `1.${"0".repeat(31)}`]) expect([bad, read(bad)]).toEqual([bad, null]);
  expect(clientVersionOf("teamusage/0.5.0 node/22")).toBe("0.5.0");
  for (const bad of [undefined, "", "0.5.0", "node", "other/0.5.0", "xteamusage/0.5.0", "teamusage /0.5.0"]) expect([bad, clientVersionOf(bad)]).toEqual([bad, null]);
});

describe("a self-hosted server", () => {
  selfHosted.useFreshApp();

  test("stores the version too", async () => {
    const { token } = await selfHosted.register();
    const res = await selfHosted.post("/api/usage", { records: [record()] }, { ...selfHosted.bearer(token), "User-Agent": "teamusage/0.5.0" });
    expect(res.status).toBe(200);
    expect(selfHosted.db.prepare("select client_version from machines").pluck().all()).toEqual(["0.5.0"]);
  });
});
