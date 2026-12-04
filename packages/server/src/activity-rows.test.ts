import { expect, test } from "vitest";
import { workDayRows, type WorkDayRow } from "./activity-rows.js";
import { addWork, DAY_AFTER, DAY_BEFORE, limitOf, MID_DAY, statementsOn, twoTeams, WINDOW, WORK } from "./company.fixture.js";
import { COMPANY_TOO_LARGE, StatsTooLargeError, type CompanyBounds } from "./stats-bounds.js";

const small: CompanyBounds = { memberDays: 3, workDays: 2, windowGroups: 5, memberPlans: 4 };

const row = (memberId: number, date: string, n = 1): WorkDayRow => ({
  memberId,
  date,
  sessions: n * WORK.sessions,
  edits: n * WORK.edits,
  linesAdded: n * WORK.added,
  linesAddedExisting: n * WORK.existing,
  linesRemoved: n * WORK.removed,
});
const sorted = (rows: WorkDayRow[]) => [...rows].sort((a, b) => a.memberId - b.memberId || (a.date < b.date ? -1 : 1));

test("a member's day of work is its five counts; a day without work is absent", () => {
  const { db, B, bea, bob } = twoTeams();
  addWork(db, B, bea, WINDOW.from);
  addWork(db, B, bea, MID_DAY);
  addWork(db, B, bob, MID_DAY, { sessions: 9, edits: 8, added: 7, existing: 6, removed: 5 });
  expect(sorted(workDayRows(db, B, WINDOW))).toEqual([
    row(bea.memberId, WINDOW.from),
    row(bea.memberId, MID_DAY),
    { memberId: bob.memberId, date: MID_DAY, sessions: 9, edits: 8, linesAdded: 7, linesAddedExisting: 6, linesRemoved: 5 },
  ]);
});

test("two machines of one member, and two accounts and plans of one machine, are one row for the day", () => {
  const { db, B, bea, beaDesk } = twoTeams();
  addWork(db, B, bea, MID_DAY);
  addWork(db, B, bea, MID_DAY, { org: "Other" });
  addWork(db, B, bea, MID_DAY, { plan: "" });
  addWork(db, B, beaDesk, MID_DAY);
  expect(workDayRows(db, B, WINDOW)).toEqual([row(bea.memberId, MID_DAY, 4)]);
});

test("the first and the last day of the range are read, the days beside them are not", () => {
  const { db, B, bea } = twoTeams();
  for (const date of [DAY_BEFORE, WINDOW.from, WINDOW.to, DAY_AFTER]) addWork(db, B, bea, date);
  expect(sorted(workDayRows(db, B, WINDOW)).map((r) => r.date)).toEqual([WINDOW.from, WINDOW.to]);
});

test("the other team's work on the same days is not read", () => {
  const { db, A, B, ann, abe, bea } = twoTeams();
  expect([A, B]).not.toContain(bea.memberId);
  addWork(db, A, ann, MID_DAY, { sessions: 700 });
  addWork(db, A, abe, WINDOW.to);
  addWork(db, B, bea, MID_DAY);
  expect(workDayRows(db, B, WINDOW)).toEqual([row(bea.memberId, MID_DAY)]);
});

test("two member days of work are read; a third is too much; days outside the range and the other team's do not count", () => {
  const { db, A, B, ann, bea, bob } = twoTeams();
  for (const date of [DAY_BEFORE, MID_DAY, DAY_AFTER]) addWork(db, B, bea, date);
  for (const date of [WINDOW.from, MID_DAY, WINDOW.to]) addWork(db, A, ann, date);
  addWork(db, B, bob, MID_DAY);
  expect(workDayRows(db, B, WINDOW, small)).toHaveLength(2);
  addWork(db, B, bob, WINDOW.to);
  expect(() => workDayRows(db, B, WINDOW, small)).toThrow(StatsTooLargeError);
  expect(() => workDayRows(db, B, WINDOW, small)).toThrow(COMPANY_TOO_LARGE);
});

test("one covering range of activity_by_day for the team's dates, in the index's order, stopped at the bound plus one", () => {
  const statements = statementsOn("activity", (db, team) => workDayRows(db, team, WINDOW, small));
  expect(statements).toHaveLength(1);
  expect(statements[0]!.plan).toContain("SEARCH a USING COVERING INDEX activity_by_day (team_id=? AND date>? AND date<?)");
  expect(statements[0]!.plan).not.toMatch(/SCAN|TEMP B-TREE/);
  expect(limitOf(statements[0]!.sql)).toBe(3);
});
