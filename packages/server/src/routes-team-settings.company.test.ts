import { beforeEach, expect, test } from "vitest";
import { bobHandsOver, expectRefused, expectRoleReadAfterBody, writeWorld, type Write, type WriteWorld } from "./company-writes.fixture.js";
import { asUser, everythingOf, teamRow, type Who } from "./manage.fixture.js";
import { statsAs } from "./manage.requests.fixture.js";

// The two settings of the company view on PATCH /api/teams/:team. Team B (owner bob, admin cyd, viewer dee) acts.
let w: WriteWorld;
beforeEach(async () => {
  w = await writeWorld();
});

const path = () => `/api/teams/${w.B.publicId}`;
const patch = (who: Who, body: unknown) => asUser(w, who, path(), { method: "PATCH", body });
const change = (body: unknown): Required<Write> => ({ method: "PATCH", path: path(), body });
const teamB = (over: Record<string, string>) => ({ id: w.B.publicId, name: w.B.name, role: "owner", dashboardAccess: "members", stageNames: "admins", scoreAccounts: "all", ...over });

test("the owner sets who sees stages by name and which accounts count, one at a time, together and back", async () => {
  const beforeA = everythingOf(w.db, w.A.id);
  const first = await patch("bob", { stageNames: "members" });
  expect(first.status).toBe(200);
  expect(first.headers.get("cache-control")).toBe("no-store");
  expect(await first.json()).toEqual({ team: teamB({ stageNames: "members" }) });
  expect(teamRow(w.db, w.B.id)).toMatchObject({ stage_names: "members", score_accounts: "all" });
  expect(await (await patch("bob", { scoreAccounts: "company" })).json()).toEqual({ team: teamB({ stageNames: "members", scoreAccounts: "company" }) });
  expect(teamRow(w.db, w.B.id)).toMatchObject({ stage_names: "members", score_accounts: "company" });
  expect(await (await asUser(w, "bob", path())).json()).toEqual({ team: teamB({ stageNames: "members", scoreAccounts: "company" }) });
  expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);                // while B's settings differ from A's
  expect(await (await patch("bob", { name: "Boreal", stageNames: "admins", scoreAccounts: "all" })).json()).toEqual({ team: teamB({ name: "Boreal" }) });
  expect(teamRow(w.db, w.B.id)).toMatchObject({ name: "Boreal", stage_names: "admins", score_accounts: "all", dashboard_access: "members" });
  expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
});

test("neither setting signs the team's members out", async () => {
  expect((await patch("bob", { stageNames: "members", scoreAccounts: "company" })).status).toBe(200);
  expect((await patch("bob", { stageNames: "admins" })).status).toBe(200);
  expect((await statsAs(w, w.B.sam.session)).status).toBe(200);
});

test("an admin and a viewer set neither, alone or beside a name they could change; nothing changes", async () => {
  const bodies = [{ stageNames: "members" }, { scoreAccounts: "company" }, { name: "Mine now", stageNames: "members" }, { name: "Mine now", scoreAccounts: "company" }];
  for (const who of ["cyd", "dee"] as const) await expectRefused(w, who, bodies.map(change), 403, "your role does not allow this");
  for (const who of ["ann", "zoe", "eve"] as const) await expectRefused(w, who, bodies.map(change), 404, "team not found");
});

test("a value that is not one of the two is 400 and changes nothing", async () => {
  const wrong = ["everyone", "all", "company", "", 1, null, true];
  await expectRefused(w, "bob", wrong.map((stageNames) => change({ name: "Fine", stageNames })), 400, "invalid stageNames");
  const wrongAccounts = ["everyone", "admins", "members", "", 1, null, true];
  await expectRefused(w, "bob", wrongAccounts.map((scoreAccounts) => change({ name: "Fine", scoreAccounts })), 400, "invalid scoreAccounts");
});

test("the role is read after the body: an owner who hands the team over while the body is read sets neither", async () => {
  await expectRoleReadAfterBody(w, bobHandsOver(w), change({ stageNames: "members" }));
  w = await writeWorld();
  await expectRoleReadAfterBody(w, bobHandsOver(w), change({ scoreAccounts: "company" }));
});
