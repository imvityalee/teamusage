import { expect, test } from "vitest";
import { companyMembers, machineClients } from "./company-members.js";
import { addMachine, addWork, DAY_AFTER, JOINED_AT, statementsOn, store, twoTeams, usage, WINDOW } from "./company.fixture.js";
import { addGroup } from "./groups.js";
import { forTeam, setMemberGroupId } from "./team-data.js";

const SYNC_1 = "2026-11-30T10:00:00.000Z";
const SYNC_2 = "2026-12-02T09:30:00.000Z";
/** The days the company view reads for a view of the window's last day. */
const SIX_MONTHS = { from: "2026-07-01", to: WINDOW.to };

test("every member of the team with name, e-mail, group, the day they joined and their last sync, by name", () => {
  const { db, B, bea, beaDesk, bob } = twoTeams();
  const group = addGroup(db, B, { name: "Dev", headcount: null });
  setMemberGroupId(db, B, bob.memberId, group.id);
  forTeam(db, B, { clock: () => SYNC_2 }).upsertUsage(beaDesk, [usage(WINDOW.to)]);
  forTeam(db, B, { clock: () => SYNC_1 }).upsertUsage(bea, [usage(WINDOW.from)]);
  expect(companyMembers(db, B, SIX_MONTHS)).toEqual([
    { id: bea.memberId, name: "Bea", email: "bea@example.com", groupId: null, joinedAt: JOINED_AT, lastSyncAt: SYNC_2, sentWorkCounts: false },
    { id: bob.memberId, name: "Bob", email: "bob@example.com", groupId: group.id, joinedAt: JOINED_AT, lastSyncAt: null, sentWorkCounts: false },
  ]);
});

test("a member has sent work counts when a row of theirs lies in the days read: the first and the last day count, the days beside them do not", () => {
  const { db, B, bea, beaDesk, bob } = twoTeams();
  const cal = addMachine(db, B, "Cal", 16);
  const dan = addMachine(db, B, "Dan", 17);
  const eve = addMachine(db, B, "Eve", 18);
  addWork(db, B, beaDesk, SIX_MONTHS.from, { sessions: 0, edits: 0, added: 0, existing: 0, removed: 0 });
  addWork(db, B, cal, "2026-06-30");
  addWork(db, B, dan, SIX_MONTHS.to);
  addWork(db, B, eve, DAY_AFTER);
  const sent = Object.fromEntries(companyMembers(db, B, SIX_MONTHS).map((m) => [m.id, m.sentWorkCounts]));
  expect(sent).toEqual({ [bea.memberId]: true, [bob.memberId]: false, [cal.memberId]: false, [dan.memberId]: true, [eve.memberId]: false });
});

test("the other team's members, syncs and work counts are not read", () => {
  const { db, A, B, ann, abe, bea, bob } = twoTeams();
  expect([A, B]).not.toContain(bea.memberId);
  expect([A, B]).not.toContain(bob.memberId);
  forTeam(db, A, { clock: () => SYNC_2 }).upsertUsage(ann, [usage(WINDOW.to)]);
  addWork(db, A, ann, WINDOW.to);
  addWork(db, A, abe, WINDOW.to);
  setMemberGroupId(db, A, abe.memberId, addGroup(db, A, { name: "Dev", headcount: 3 }).id);
  expect(companyMembers(db, B, SIX_MONTHS).map((m) => [m.name, m.groupId, m.lastSyncAt, m.sentWorkCounts])).toEqual([
    ["Bea", null, null, false],
    ["Bob", null, null, false],
  ]);
  store(db, B, bea, []);
  expect(companyMembers(db, A, SIX_MONTHS).map((m) => m.name)).toEqual(["Abe", "Ann"]);
});

test("one statement: the team's members, each member's machines by the member index, the work counts of the days read once", () => {
  const members = statementsOn("members", (db, team) => companyMembers(db, team, SIX_MONTHS));
  expect(members).toHaveLength(1);
  const { plan } = members[0]!;
  expect(plan).toMatch(/SEARCH m USING (COVERING )?INDEX \S+ \(team_id=\?\)/);
  expect(plan).toContain("SEARCH x USING INDEX machines_team_member (team_id=? AND member_id=?)");
  expect(plan).toContain("SEARCH a USING COVERING INDEX activity_by_day (team_id=? AND date>? AND date<?)");
  expect(plan).toContain("LIST SUBQUERY");
  expect(plan).not.toContain("CORRELATED LIST SUBQUERY");
  expect(plan).not.toContain("SCAN");
});

test("the clients of the second team's machines that have synced: by member, the latest sync first, the version each sync named", () => {
  const { db, A, B, ann, bea, beaDesk, bob } = twoTeams();
  forTeam(db, A, { clock: () => SYNC_2 }).upsertUsage(ann, [usage(WINDOW.to)], { clientVersion: "0.4.9" });
  forTeam(db, B, { clock: () => SYNC_1 }).upsertUsage(bea, [usage(WINDOW.from)], { clientVersion: "0.5.0" });
  expect(machineClients(db, B)).toEqual([{ memberId: bea.memberId, version: "0.5.0", lastSyncAt: SYNC_1 }]);
  forTeam(db, B, { clock: () => SYNC_2 }).upsertUsage(beaDesk, [usage(WINDOW.to)]);
  forTeam(db, B, { clock: () => SYNC_1 }).upsertUsage(bob, [usage(WINDOW.to)], { clientVersion: "0.5.1" });
  expect(machineClients(db, B)).toEqual([
    { memberId: bea.memberId, version: null, lastSyncAt: SYNC_2 },
    { memberId: bea.memberId, version: "0.5.0", lastSyncAt: SYNC_1 },
    { memberId: bob.memberId, version: "0.5.1", lastSyncAt: SYNC_1 },
  ]);
});
