import { expect, test } from "vitest";
import { companyMembers } from "./company-members.js";
import { addMachine, addWork, DAY_BEFORE, JOINED_AT, statementsOn, store, twoTeams, usage, WINDOW } from "./company.fixture.js";
import { addGroup } from "./groups.js";
import { forTeam, setMemberGroupId } from "./team-data.js";

const SYNC_1 = "2026-11-30T10:00:00.000Z";
const SYNC_2 = "2026-12-02T09:30:00.000Z";

test("every member of the team with name, e-mail, group, the day they joined and their last sync, by name", () => {
  const { db, B, bea, beaDesk, bob } = twoTeams();
  const group = addGroup(db, B, { name: "Dev", headcount: null });
  setMemberGroupId(db, B, bob.memberId, group.id);
  forTeam(db, B, { clock: () => SYNC_2 }).upsertUsage(beaDesk, [usage(WINDOW.to)]);
  forTeam(db, B, { clock: () => SYNC_1 }).upsertUsage(bea, [usage(WINDOW.from)]);
  expect(companyMembers(db, B)).toEqual([
    { id: bea.memberId, name: "Bea", email: "bea@example.com", groupId: null, joinedAt: JOINED_AT, lastSyncAt: SYNC_2, sentWorkCounts: false },
    { id: bob.memberId, name: "Bob", email: "bob@example.com", groupId: group.id, joinedAt: JOINED_AT, lastSyncAt: null, sentWorkCounts: false },
  ]);
});

test("a member has sent work counts when any row of theirs exists, on any day; another member's rows do not count", () => {
  const { db, B, bea, beaDesk, bob } = twoTeams();
  const cal = addMachine(db, B, "Cal", 16);
  addWork(db, B, beaDesk, DAY_BEFORE, { sessions: 0, edits: 0, added: 0, existing: 0, removed: 0 });
  addWork(db, B, cal, "2025-01-01");
  const sent = Object.fromEntries(companyMembers(db, B).map((m) => [m.id, m.sentWorkCounts]));
  expect(sent).toEqual({ [bea.memberId]: true, [bob.memberId]: false, [cal.memberId]: true });
});

test("the other team's members, syncs and work counts are not read", () => {
  const { db, A, B, ann, abe, bea, bob } = twoTeams();
  expect([A, B]).not.toContain(bea.memberId);
  expect([A, B]).not.toContain(bob.memberId);
  forTeam(db, A, { clock: () => SYNC_2 }).upsertUsage(ann, [usage(WINDOW.to)]);
  addWork(db, A, ann, WINDOW.to);
  addWork(db, A, abe, WINDOW.to);
  setMemberGroupId(db, A, abe.memberId, addGroup(db, A, { name: "Dev", headcount: 3 }).id);
  expect(companyMembers(db, B).map((m) => [m.name, m.groupId, m.lastSyncAt, m.sentWorkCounts])).toEqual([
    ["Bea", null, null, false],
    ["Bob", null, null, false],
  ]);
  store(db, B, bea, []);
  expect(companyMembers(db, A).map((m) => m.name)).toEqual(["Abe", "Ann"]);
});

test("one statement: the team's members, each member's machines by the member index, the team's work counts once", () => {
  const members = statementsOn("members", (db, team) => companyMembers(db, team));
  expect(members).toHaveLength(1);
  const { plan } = members[0]!;
  expect(plan).toMatch(/SEARCH m USING (COVERING )?INDEX \S+ \(team_id=\?\)/);
  expect(plan).toContain("SEARCH x USING INDEX machines_team_member (team_id=? AND member_id=?)");
  expect(plan).toContain("SEARCH a USING COVERING INDEX activity_by_day (team_id=?)");
  expect(plan).toContain("LIST SUBQUERY");
  expect(plan).not.toContain("CORRELATED LIST SUBQUERY");
  expect(plan).not.toContain("SCAN");
});
