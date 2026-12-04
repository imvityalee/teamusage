import { addDays } from "@teamusage/shared";
import { expect, test } from "vitest";
import type { WorkDayRow } from "./activity-rows.js";
import { member, TO, work } from "./company-builders.fixture.js";
import { DAY_BEFORE, WINDOW } from "./company.fixture.js";
import { indexByMemberAndDate, windowDates } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import { engagedShare, groupWork, memberWork, peopleAtWork, workTotals, type MemberWork } from "./company-work.js";

const DATES = windowDates(TO);
const workOf = (who: CompanyMember, rows: WorkDayRow[]) => memberWork(who, indexByMemberAndDate(rows).get(who.id), DATES);
/** A person's work with that many engaged days among that many days with work, and counts with digits of their own. */
const of = (engagedDays: number, workedDays: number, fileEdits = 0): MemberWork => ({ engagedDays, workedDays, fileEdits, linesAdded: 100, linesAddedExisting: 20, linesRemoved: 3, sessions: 4 });

test("a member's work counts are the window's rows added up; an engaged day has a file edit, a day with work a session or an edit", () => {
  const rows = [
    work(7, WINDOW.from),
    work(7, TO, { edits: 1, sessions: 0 }),
    work(7, addDays(TO, -1), { edits: 0, sessions: 9 }),
    work(7, addDays(TO, -2), { edits: 0, sessions: 0 }),
    work(8, TO),
  ];
  expect(workOf(member(7), rows)).toEqual({ engagedDays: 2, workedDays: 3, fileEdits: 31, linesAdded: 1600, linesAddedExisting: 400, linesRemoved: 20000, sessions: 11 });
});

test("a member who has sent no work counts has none: not sent yet is not zero", () => {
  expect(workOf(member(7, { sentWorkCounts: false }), [])).toBeNull();
  expect(workOf(member(7), [])).toEqual({ engagedDays: 0, workedDays: 0, fileEdits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0, sessions: 0 });
});

test("work outside the window is not the window's work", () => {
  expect(workOf(member(7), [work(7, DAY_BEFORE), work(7, WINDOW.from, { edits: 3 })])).toMatchObject({ engagedDays: 1, workedDays: 1, fileEdits: 3, sessions: 2 });
});

test("the team's totals: sums with the lines, the people with an engaged day, the median of engaged days, and how many people sent", () => {
  expect(workTotals([of(10, 12, 50), null, of(0, 0), of(4, 4, 7), null])).toEqual({
    fileEdits: 57,
    linesAdded: 300,
    linesAddedExisting: 60,
    linesRemoved: 9,
    sessions: 12,
    engagedPeople: 2,
    medianEngagedDays: 4,
    senders: 3,
  });
  expect(workTotals([of(10, 10, 50), of(1, 1, 1)]).medianEngagedDays).toBe(5.5);
});

test("a group's work counts are the team's without any lines", () => {
  expect(groupWork([of(10, 12, 50), null, of(0, 0), of(4, 4, 7), null])).toEqual({ fileEdits: 57, sessions: 12, engagedPeople: 2, medianEngagedDays: 4, senders: 3 });
});

test("nobody sent is told from nothing done: no senders and no median against senders with zeros", () => {
  const nobody = { fileEdits: 0, sessions: 0, engagedPeople: 0, medianEngagedDays: null, senders: 0 };
  expect(groupWork([])).toEqual(nobody);
  expect(groupWork([null, null])).toEqual(nobody);
  expect(workTotals([null])).toEqual({ ...nobody, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 });
  expect(groupWork([of(0, 0), of(0, 3)])).toEqual({ ...nobody, sessions: 8, medianEngagedDays: 0, senders: 2 });
});

test("the engaged share: days with a file edit over days with a session or an edit, of the people who sent work counts", () => {
  expect(engagedShare([of(2, 3), of(1, 1), null])).toBe(3 / 4);
  expect(engagedShare([of(0, 5)])).toBe(0);
  expect(engagedShare([of(5, 5), of(5, 5)])).toBe(1);
});

test("the engaged share of a member's rows: a day with sessions only is in the lower part, a day with neither in no part", () => {
  const rows = [work(7, TO), work(7, addDays(TO, -1), { edits: 0 }), work(7, addDays(TO, -2), { edits: 0, sessions: 0 }), work(7, DAY_BEFORE)];
  expect(engagedShare([workOf(member(7), rows)])).toBe(1 / 2);
});

test("no engaged share without a day with work of someone who sent work counts", () => {
  expect(engagedShare([])).toBeNull();
  expect(engagedShare([null, null])).toBeNull();
  expect(engagedShare([of(0, 0)])).toBeNull();
  expect(engagedShare([workOf(member(7), [])])).toBeNull();
});

test("the people at work in the window: a sender with a day of a session or an edit in it; a sender without one, or with a day of neither, is not", () => {
  const sentBefore = workOf(member(7), [work(7, DAY_BEFORE)]);
  const zeroDay = workOf(member(8), [work(8, TO, { edits: 0, sessions: 0 })]);
  expect(peopleAtWork([of(1, 1), of(0, 2), sentBefore, zeroDay, null])).toBe(2);
  expect(peopleAtWork([])).toBe(0);
});
