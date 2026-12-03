import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openDb, type Db } from "./db.js";
import { addGroup, changeGroup, deleteGroup, GroupError, listGroups, MAX_GROUPS_PER_TEAM, setMemberGroup, type GroupRefusal } from "./groups.js";
import { insertHostedTeam } from "./migrations/earlier-version.fixture.js";

// Team A is team 1 with member 5; team B is team 2 with member 9: no member's id is any team's id, and B is the one that acts.
let db: Db;
let A: number;
let B: number;
beforeEach(() => {
  db = openDb(":memory:");
  A = insertHostedTeam(db, "Aurora", "members");
  B = insertHostedTeam(db, "Borealis", "admins");
  const member = db.prepare("insert into members (id, team_id, email, name, created_at) values (?, ?, ?, 'M', '2026-11-01T00:00:00.000Z')");
  member.run(5, A, "a@x.com");
  member.run(9, B, "b@x.com");
  // Group ids start past 1 and 2, so that no group's id is a team's id.
  for (let i = 0; i < 4; i++) deleteGroup(db, A, addGroup(db, A, { name: `Spare ${i}`, headcount: null }).id);
});
afterEach(() => vi.useRealTimers());

const none = { headcount: null };
const refusal = (act: () => unknown): GroupRefusal => {
  try { act(); } catch (e) { if (e instanceof GroupError) return e.reason; throw e; }
  throw new Error("expected a refusal");
};
const groupOf = (member: number) => (db.prepare("select group_id from members where id = ?").get(member) as { group_id: number | null }).group_id;

test("a team lists its own groups by name, with the headcount or none", () => {
  addGroup(db, B, { name: "Sales", headcount: 40 });
  addGroup(db, B, { name: "Dev", ...none });
  addGroup(db, A, { name: "Ops", ...none });
  expect(listGroups(db, B)).toEqual([
    { id: expect.any(Number), name: "Dev", headcount: null, headcountAt: null },
    { id: expect.any(Number), name: "Sales", headcount: 40, headcountAt: expect.any(String) },
  ]);
  expect(listGroups(db, A).map((g) => g.name)).toEqual(["Ops"]);
});

test("a name is trimmed and follows the rule of the product's other names", () => {
  expect(addGroup(db, B, { name: "  Dev  ", ...none }).name).toBe("Dev");
  for (const bad of ["", "   ", "a\nb", "x".repeat(101)]) expect(refusal(() => addGroup(db, B, { name: bad, ...none }))).toBe("name");
  expect(addGroup(db, B, { name: "y".repeat(100), ...none }).name).toHaveLength(100);
});

test("a headcount is a whole number from 1 to 100000, or none", () => {
  for (const bad of [0, -1, 100001, 2.5, Number.NaN]) expect(refusal(() => addGroup(db, B, { name: "Dev", headcount: bad }))).toBe("headcount");
  expect(addGroup(db, B, { name: "Low", headcount: 1 }).headcount).toBe(1);
  expect(addGroup(db, B, { name: "High", headcount: 100000 }).headcount).toBe(100000);
  expect(refusal(() => changeGroup(db, B, addGroup(db, B, { name: "C", ...none }).id, { name: "C", headcount: 0 }))).toBe("headcount");
});

test("the 51st group of a team is refused, and another team still has room", () => {
  for (let i = 1; i <= MAX_GROUPS_PER_TEAM; i++) addGroup(db, B, { name: `G${i}`, ...none });
  expect(refusal(() => addGroup(db, B, { name: "One too many", ...none }))).toBe("limit");
  expect(listGroups(db, B)).toHaveLength(50);
  addGroup(db, A, { name: "Fine", ...none });
});

test("a name is held once in a team, and two teams may use the same name", () => {
  addGroup(db, A, { name: "Dev", ...none });
  addGroup(db, B, { name: "Dev", ...none });
  expect(refusal(() => addGroup(db, B, { name: " Dev ", ...none }))).toBe("duplicate");
  const sales = addGroup(db, B, { name: "Sales", ...none });
  expect(refusal(() => changeGroup(db, B, sales.id, { name: "Dev", ...none }))).toBe("duplicate");
  expect(changeGroup(db, B, sales.id, { name: "Sales", headcount: 7 })).toEqual({ id: sales.id, name: "Sales", headcount: 7, headcountAt: expect.any(String) });
});

test("a team changes and deletes only its own groups", () => {
  const mine = addGroup(db, A, { name: "Dev", headcount: 3 });
  expect(changeGroup(db, B, mine.id, { name: "Hacked", headcount: 9 })).toBeNull();
  expect(deleteGroup(db, B, mine.id)).toBe(false);
  expect(listGroups(db, A)).toEqual([mine]);
  expect(changeGroup(db, A, mine.id, { name: "Dev", headcount: null })).toEqual({ id: mine.id, name: "Dev", headcount: null, headcountAt: null });
  expect(deleteGroup(db, A, mine.id)).toBe(true);
  expect(listGroups(db, A)).toEqual([]);
});

test("a member is put into a group of their own team, or into none; deleting the group leaves them in none", () => {
  const mine = addGroup(db, B, { name: "Dev", ...none });
  expect(setMemberGroup(db, B, 9, mine.id)).toBe(true);
  expect(groupOf(9)).toBe(mine.id);
  expect(setMemberGroup(db, B, 9, null)).toBe(true);
  expect(groupOf(9)).toBeNull();
  setMemberGroup(db, B, 9, mine.id);
  deleteGroup(db, B, mine.id);
  expect(groupOf(9)).toBeNull();
});

test("a member is never put into another team's group, and a team never moves another team's member", () => {
  const theirs = addGroup(db, A, { name: "Dev", ...none });
  const mine = addGroup(db, B, { name: "Mine", ...none });
  expect(refusal(() => setMemberGroup(db, B, 9, theirs.id))).toBe("no-group");
  expect(groupOf(9)).toBeNull();
  expect(setMemberGroup(db, B, 5, mine.id)).toBe(false);
  expect(setMemberGroup(db, B, 5, null)).toBe(false);
  expect(groupOf(5)).toBeNull();
  setMemberGroup(db, A, 5, theirs.id);
  expect(setMemberGroup(db, B, 5, null)).toBe(false);
  expect(groupOf(5)).toBe(theirs.id);
});

test("the time of the headcount is set with it, moves when it changes, stays when only the name changes, and goes when it is cleared", () => {
  const at = (iso: string) => vi.useFakeTimers({ toFake: ["Date"] }) && vi.setSystemTime(new Date(iso));
  at("2026-11-01T10:00:00.000Z");
  const withCount = addGroup(db, B, { name: "Dev", headcount: 10 });
  const without = addGroup(db, B, { name: "Ops", headcount: null });
  expect(withCount.headcountAt).toBe("2026-11-01T10:00:00.000Z");
  expect(without.headcountAt).toBeNull();
  at("2026-11-02T10:00:00.000Z");
  expect(changeGroup(db, B, withCount.id, { name: "Engineering", headcount: 10 })?.headcountAt).toBe("2026-11-01T10:00:00.000Z");
  expect(changeGroup(db, B, withCount.id, { name: "Engineering", headcount: 11 })?.headcountAt).toBe("2026-11-02T10:00:00.000Z");
  at("2026-11-03T10:00:00.000Z");
  expect(changeGroup(db, B, withCount.id, { name: "Engineering", headcount: null })?.headcountAt).toBeNull();
  expect(changeGroup(db, B, without.id, { name: "Ops", headcount: 4 })?.headcountAt).toBe("2026-11-03T10:00:00.000Z");
  expect(listGroups(db, B).map((g) => g.headcountAt)).toEqual([null, "2026-11-03T10:00:00.000Z"]);
});
