import { beforeEach, expect, test } from "vitest";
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
import { asUser, everythingOf, type Who } from "./manage.fixture.js";

// Team B (owner bob, admin cyd, viewer dee; members Sam and Tia) acts; team A's first member is in A's group Ops.
let w: WriteWorld;
beforeEach(async () => {
  w = await writeWorld();
});

const put = (who: Who, memberId: number, groupId: unknown) => asUser(w, who, memberPath(w.B, memberId), { method: "PATCH", body: { groupId } });
const memberGroups = async () => ((await (await asUser(w, "bob", groupsPath(w.B))).json()) as { memberGroups: unknown }).memberGroups;
/** Sam is asked into Dev. */
const samIntoDev = (): Required<Write> => ({ method: "PATCH", path: memberPath(w.B, w.B.sam.memberId), body: { groupId: w.dev.id } });

test("the owner and an admin put a member into a group, into another and into none", async () => {
  const sales = await newGroup(w, "bob", w.B, { name: "Sales" });
  const beforeA = everythingOf(w.db, w.A.id);
  const { sam, tia } = w.B;
  const first = await put("cyd", sam.memberId, w.dev.id);
  expect(first.status).toBe(200);
  expect(first.headers.get("cache-control")).toBe("no-store");
  expect(await first.json()).toEqual({ member: { id: sam.memberId, groupId: w.dev.id } });
  expect(await (await put("bob", tia.memberId, sales.id)).json()).toEqual({ member: { id: tia.memberId, groupId: sales.id } });
  expect(await memberGroups()).toEqual([{ memberId: sam.memberId, groupId: w.dev.id }, { memberId: tia.memberId, groupId: sales.id }]);
  expect(await (await put("bob", sam.memberId, sales.id)).json()).toEqual({ member: { id: sam.memberId, groupId: sales.id } });
  expect(await (await put("cyd", tia.memberId, null)).json()).toEqual({ member: { id: tia.memberId, groupId: null } });
  expect(await memberGroups()).toEqual([{ memberId: sam.memberId, groupId: sales.id }]);
  expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
});

test("a member of another team, a member that does not exist and a malformed id are 404 and change nothing", async () => {
  const ids = [...w.A.members.map((m) => m.memberId), 987_654, "0", "-1", "1.5", "abc", `${w.B.sam.memberId}x`, "9".repeat(20)];
  expect(ids).not.toContain(w.B.sam.memberId);
  for (const who of ["bob", "cyd"] as const) {
    await expectRefused(w, who, ids.flatMap((id) => [w.dev.id, null].map((groupId) => ({ method: "PATCH", path: memberPath(w.B, id), body: { groupId } }))), 404, "member not found");
  }
});

test("a group of another team and a group that does not exist are 404 and change nothing", async () => {
  await put("bob", w.B.sam.memberId, w.dev.id);
  const groups = [w.groupsA.ops.id, w.groupsA.lab.id, 987_654];
  for (const who of ["bob", "cyd"] as const) {
    await expectRefused(w, who, groups.map((groupId) => ({ method: "PATCH", path: memberPath(w.B, w.B.sam.memberId), body: { groupId } })), 404, "group not found");
  }
});

test("a body without a group id, or with one that is no id, is 400", async () => {
  const bodies: unknown[] = [{}, { groupId: "3" }, { groupId: 1.5 }, { groupId: 0 }, { groupId: -1 }, { groupId: true }, { group: w.dev.id }];
  await expectRefused(w, "bob", bodies.map((body) => ({ ...samIntoDev(), body })), 400, "invalid groupId");
  await expectRefused(w, "bob", [{ ...samIntoDev(), body: "{not json" }], 400, "invalid JSON body");
  await expectRefused(w, "bob", [{ ...samIntoDev(), body: "[]" }], 400, "body must be an object");
});

test("a viewer is 403; a caller with no role in the team gets the answer of a missing team", async () => {
  await expectRefused(w, "dee", [samIntoDev()], 403, "your role does not allow this");
  for (const who of ["ann", "zoe", "eve"] as const) await expectRefused(w, who, [samIntoDev()], 404, "team not found");
  // A's owner reaches neither B's member through A, nor A's member into B's group.
  await expectRefused(w, "ann", [{ method: "PATCH", path: memberPath(w.A, w.B.sam.memberId), body: { groupId: w.groupsA.lab.id } }], 404, "member not found");
  await expectRefused(w, "ann", [{ method: "PATCH", path: memberPath(w.A, w.A.members[1]!.memberId), body: { groupId: w.dev.id } }], 404, "group not found");
});

test("no credential, a machine's token and a member's session are 401", async () => {
  await expectSignedOutRefused(w, [samIntoDev()]);
});

test("a request without the server's Origin is 403 and changes nothing", async () => {
  await expectCrossSiteRefused(w, "bob", [samIntoDev()]);
});

test("the role is read after the body: an admin whose role goes while the body is read moves nobody", async () => {
  await expectRoleReadAfterBody(w, losesRole(w, "cyd"), samIntoDev());
});
