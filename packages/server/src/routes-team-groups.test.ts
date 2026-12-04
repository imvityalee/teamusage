import { beforeEach, expect, test } from "vitest";
import { createApp } from "./app.js";
import {
  expectCrossSiteRefused,
  expectRefused,
  expectRoleReadAfterBody,
  expectSignedOutRefused,
  groupsPath,
  losesRole,
  memberPath,
  newGroup,
  writeWorld,
  type Write,
  type WriteWorld,
} from "./company-writes.fixture.js";
import { openDb } from "./db.js";
import { MAX_GROUPS_PER_TEAM, MAX_HEADCOUNT } from "./groups.js";
import { PUBLIC } from "./hosted.fixture.js";
import { asUser, everythingOf, type Who } from "./manage.fixture.js";

// Team B (owner bob, admin cyd, viewer dee) acts; team A (owner ann, viewer zoe) holds the rows that must not change.
let w: WriteWorld;
beforeEach(async () => {
  w = await writeWorld();
});

const as = (who: Who, method: string, path: string, body?: unknown) => asUser(w, who, path, { method, body });
const groupNames = (teamId: number) => (everythingOf(w.db, teamId).groups as { name: string }[]).map((g) => g.name).sort();
const TIME = expect.any(String);
/** One write of each kind on `B`'s group Dev. */
const writes = (): Write[] => [
  { method: "POST", path: groupsPath(w.B), body: { name: "Taken" } },
  { method: "PATCH", path: groupsPath(w.B, w.dev.id), body: { name: "Taken" } },
  { method: "DELETE", path: groupsPath(w.B, w.dev.id) },
];

test("the owner and an admin read the team's groups by name and which member is in which", async () => {
  const sales = await newGroup(w, "cyd", w.B, { name: "Sales" });
  expect((await as("bob", "PATCH", memberPath(w.B, w.B.tia.memberId), { groupId: sales.id })).status).toBe(200);
  for (const who of ["bob", "cyd"] as const) {
    const res = await as(who, "GET", groupsPath(w.B));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      groups: [{ id: w.dev.id, name: "Dev", headcount: 40, headcountAt: TIME }, { id: sales.id, name: "Sales", headcount: null, headcountAt: null }],
      memberGroups: [{ memberId: w.B.tia.memberId, groupId: sales.id }],
    });
  }
  expect(await (await as("ann", "GET", groupsPath(w.A))).json()).toEqual({
    groups: [{ ...w.groupsA.lab }, { ...w.groupsA.ops }],
    memberGroups: [{ memberId: w.A.members[0]!.memberId, groupId: w.groupsA.ops.id }],
  });
});

test("the owner and an admin add a group; the name is trimmed and the headcount may be left out", async () => {
  const beforeA = everythingOf(w.db, w.A.id);
  const added = await as("cyd", "POST", groupsPath(w.B), { name: "  Отдел продаж  ", headcount: MAX_HEADCOUNT });
  expect(added.status).toBe(201);
  expect(added.headers.get("cache-control")).toBe("no-store");
  expect(await added.json()).toEqual({ group: { id: expect.any(Number), name: "Отдел продаж", headcount: MAX_HEADCOUNT, headcountAt: TIME } });
  expect(await (await as("bob", "POST", groupsPath(w.B), { name: "Ops", headcount: null })).json()).toEqual({
    group: { id: expect.any(Number), name: "Ops", headcount: null, headcountAt: null },   // A's group Ops is no duplicate here
  });
  expect(groupNames(w.B.id)).toEqual(["Dev", "Ops", "Отдел продаж"]);
  expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
});

test("a change names what it changes: the name alone, the headcount alone, or both; null takes the headcount away", async () => {
  const beforeA = everythingOf(w.db, w.A.id);
  const path = groupsPath(w.B, w.dev.id);
  expect(await (await as("cyd", "PATCH", path, { name: " Engineering " })).json()).toEqual({ group: { id: w.dev.id, name: "Engineering", headcount: 40, headcountAt: TIME } });
  expect(await (await as("bob", "PATCH", path, { headcount: 1 })).json()).toEqual({ group: { id: w.dev.id, name: "Engineering", headcount: 1, headcountAt: TIME } });
  expect(await (await as("bob", "PATCH", path, { name: "Engineering", headcount: 7 })).json()).toEqual({ group: { id: w.dev.id, name: "Engineering", headcount: 7, headcountAt: TIME } });
  const cleared = await as("bob", "PATCH", path, { headcount: null });
  expect(cleared.status).toBe(200);
  expect(cleared.headers.get("cache-control")).toBe("no-store");
  expect(await cleared.json()).toEqual({ group: { id: w.dev.id, name: "Engineering", headcount: null, headcountAt: null } });
  expect(everythingOf(w.db, w.B.id).groups).toMatchObject([{ id: w.dev.id, name: "Engineering", headcount: null }]);
  expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
});

test("deleting a group leaves its members without one; a second delete finds no group", async () => {
  await as("bob", "PATCH", memberPath(w.B, w.B.sam.memberId), { groupId: w.dev.id });
  const beforeA = everythingOf(w.db, w.A.id);
  const res = await as("cyd", "DELETE", groupsPath(w.B, w.dev.id));
  expect(res.status).toBe(204);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await (await as("bob", "GET", groupsPath(w.B))).json()).toEqual({ groups: [], memberGroups: [] });
  await expectRefused(w, "cyd", [{ method: "DELETE", path: groupsPath(w.B, w.dev.id) }], 404, "group not found");
  expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
});

test("a name or a headcount that breaks its rule is 400, on a new group and on a change", async () => {
  const names = ["", "   ", "N".repeat(101), "De\u0007v", 42, null];
  const headcounts = [0, -3, 1.5, MAX_HEADCOUNT + 1, "40", true];
  for (const path of [groupsPath(w.B), groupsPath(w.B, w.dev.id)]) {
    const method = path === groupsPath(w.B) ? "POST" : "PATCH";
    await expectRefused(w, "bob", names.map((name) => ({ method, path, body: { name, headcount: 5 } })), 400, "invalid name");
    await expectRefused(w, "bob", headcounts.map((headcount) => ({ method, path, body: { name: "Fine", headcount } })), 400, "invalid headcount");
    await expectRefused(w, "bob", [{ method, path, body: "{not json" }], 400, "invalid JSON body");
    await expectRefused(w, "bob", [{ method, path, body: "[]" }], 400, "body must be an object");
  }
  await expectRefused(w, "bob", [{ method: "POST", path: groupsPath(w.B), body: { headcount: 5 } }], 400, "invalid name");
  await expectRefused(w, "bob", [{ method: "PATCH", path: groupsPath(w.B, w.dev.id), body: {} }], 400, "nothing to change");
});

test("a name the team already has is 409 on a new group and on a change; a group keeps its own name", async () => {
  const sales = await newGroup(w, "bob", w.B, { name: "Sales" });
  await expectRefused(w, "cyd", [
    { method: "POST", path: groupsPath(w.B), body: { name: " Dev " } },
    { method: "PATCH", path: groupsPath(w.B, sales.id), body: { name: "Dev", headcount: 3 } },
  ], 409, "this team already has a group of that name");
  expect((await as("cyd", "PATCH", groupsPath(w.B, sales.id), { name: "Sales", headcount: 3 })).status).toBe(200);
});

test(`a team holds ${MAX_GROUPS_PER_TEAM} groups: the next is 409, and of two sent together for the last place one is added`, async () => {
  for (let i = 2; i < MAX_GROUPS_PER_TEAM; i++) await newGroup(w, "bob", w.B, { name: `Group ${i}` });
  const beforeA = everythingOf(w.db, w.A.id);
  const together = await Promise.all([as("bob", "POST", groupsPath(w.B), { name: "Last one" }), as("cyd", "POST", groupsPath(w.B), { name: "Last two" })]);
  expect(together.map((res) => res.status).sort()).toEqual([201, 409]);
  expect(everythingOf(w.db, w.B.id).groups).toHaveLength(MAX_GROUPS_PER_TEAM);
  await expectRefused(w, "bob", [{ method: "POST", path: groupsPath(w.B), body: { name: "One more" } }], 409, `this team has ${MAX_GROUPS_PER_TEAM} groups; delete one first`);
  expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
  expect((await as("ann", "POST", groupsPath(w.A), { name: "Room in A" })).status).toBe(201);
});

test("a group of another team, a group that does not exist and a malformed id are 404 and change nothing", async () => {
  const ids = [w.groupsA.ops.id, w.groupsA.lab.id, 987_654, "0", "-1", "1.5", "abc", `${w.dev.id}x`, "9".repeat(20)];
  expect(ids).not.toContain(w.dev.id);
  for (const who of ["bob", "cyd"] as const) {
    await expectRefused(w, who, ids.flatMap((id) => [
      { method: "PATCH", path: groupsPath(w.B, id), body: { name: "Taken", headcount: 9 } },
      { method: "DELETE", path: groupsPath(w.B, id) },
    ]), 404, "group not found");
  }
});

test("a viewer is 403 on the list and on every write; a caller with no role in the team gets the answer of a missing team", async () => {
  const all = [{ method: "GET", path: groupsPath(w.B) }, ...writes()];
  await expectRefused(w, "dee", all, 403, "your role does not allow this");
  for (const who of ["ann", "zoe", "eve"] as const) await expectRefused(w, who, all, 404, "team not found");
  await expectRefused(w, "bob", [{ method: "POST", path: groupsPath({ publicId: "0123456789abcdef" }), body: { name: "Taken" } }], 404, "team not found");
});

test("no credential, a machine's token and a member's session are 401 on the list and on every write", async () => {
  await expectSignedOutRefused(w, [{ method: "GET", path: groupsPath(w.B) }, ...writes()]);
});

test("a write without the server's Origin is 403 and changes nothing", async () => {
  await expectCrossSiteRefused(w, "bob", writes());
});

test("the role is read after the body: an admin whose role goes while the body is read adds and changes nothing", async () => {
  await expectRoleReadAfterBody(w, losesRole(w, "cyd"), { method: "POST", path: groupsPath(w.B), body: { name: "Mine now" } });
  w = await writeWorld();
  await expectRoleReadAfterBody(w, losesRole(w, "cyd"), { method: "PATCH", path: groupsPath(w.B, w.dev.id), body: { name: "Mine now" } });
});

test("a body over the limit is 413 and changes nothing", async () => {
  await expectRefused(w, "bob", [{ method: "POST", path: groupsPath(w.B), body: { name: "N".repeat(3 * 1024 * 1024) } }], 413, "payload too large");
});

test("self-hosted, the routes do not exist", async () => {
  const plain = createApp(openDb(":memory:"), { teamForCode: () => null });
  for (const write of [{ method: "GET", path: groupsPath(w.B) }, ...writes(), { method: "PATCH", path: memberPath(w.B, 1), body: { groupId: null } }]) {
    const res = await plain.request(write.path, { method: write.method, body: JSON.stringify(write.body), headers: { "Content-Type": "application/json", Origin: PUBLIC } });
    expect(res.status, write.method).toBe(404);
    expect(await res.json()).toEqual({ error: "not found" });
  }
});
