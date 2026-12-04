import { addDays } from "@teamusage/shared";
import { expect, test } from "vitest";
import type { WorkDayRow } from "./activity-rows.js";
import { ACTIVE, activeDays, day, member, TO, work } from "./company-builders.fixture.js";
import { DAY_BEFORE, WINDOW } from "./company.fixture.js";
import { indexByMemberAndDate, windowDates } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";
import { memberScores } from "./company-scores.js";
import { engagedShare, memberWork, workTotals } from "./company-work.js";

const DATES = windowDates(TO);
const workOf = (who: CompanyMember, rows: WorkDayRow[]) => memberWork(who, indexByMemberAndDate(rows).get(who.id), DATES);
const shareOf = (members: CompanyMember[], days: MemberDayRow[], rows: WorkDayRow[]) =>
  engagedShare(members, memberScores(members, indexByMemberAndDate(days), TO), indexByMemberAndDate(rows), DATES);

test("a member's work counts are the window's rows added up; an engaged day is a day with a file edit", () => {
  const rows = [work(7, WINDOW.from), work(7, TO, { edits: 1, sessions: 5 }), work(7, addDays(TO, -1), { edits: 0, sessions: 9 }), work(8, TO)];
  expect(workOf(member(7), rows)).toEqual({ engagedDays: 2, fileEdits: 31, linesAdded: 1200, linesAddedExisting: 300, linesRemoved: 15000, sessions: 16 });
});

test("a member who has never sent work counts has none: not sent yet is not zero", () => {
  expect(workOf(member(7, { sentWorkCounts: false }), [])).toBeNull();
  expect(workOf(member(7), [])).toEqual({ engagedDays: 0, fileEdits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0, sessions: 0 });
});

test("work outside the window is not the window's work", () => {
  expect(workOf(member(7), [work(7, DAY_BEFORE), work(7, WINDOW.from, { edits: 3 })])).toMatchObject({ engagedDays: 1, fileEdits: 3, sessions: 2 });
});

test("the totals of several people: sums, the people with an engaged day, the median of engaged days of those who sent", () => {
  const of = (engagedDays: number, fileEdits: number) => ({ engagedDays, fileEdits, linesAdded: 100, linesAddedExisting: 20, linesRemoved: 3, sessions: 4 });
  expect(workTotals([of(10, 50), null, of(0, 0), of(4, 7), null])).toEqual({
    fileEdits: 57,
    linesAdded: 300,
    linesAddedExisting: 60,
    linesRemoved: 9,
    sessions: 12,
    engagedPeople: 2,
    medianEngagedDays: 4,
  });
  expect(workTotals([of(10, 50), of(1, 1)]).medianEngagedDays).toBe(5.5);
});

test("the totals of nobody, and of people who sent nothing yet: zeros and no median", () => {
  const empty = { fileEdits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0, sessions: 0, engagedPeople: 0, medianEngagedDays: null };
  expect(workTotals([])).toEqual(empty);
  expect(workTotals([null, null])).toEqual(empty);
});

test("the engaged share: of the active days of people who sent work counts, those with a file edit", () => {
  const days = [...activeDays(7, 4), ...activeDays(8, 2)];
  const rows = [work(7, TO), work(7, addDays(TO, -1)), work(7, addDays(TO, -2), { edits: 0 }), work(8, TO)];
  expect(shareOf([member(7), member(8)], days, rows)).toBe(3 / 6);
});

test("an engaged day that is not active does not count, nor does a day under the active count", () => {
  const days = [day(7, TO), day(7, addDays(TO, -1), ACTIVE - 1)];
  const rows = [work(7, TO), work(7, addDays(TO, -1)), work(7, addDays(TO, -2))];
  expect(shareOf([member(7)], days, rows)).toBe(1);
  expect(shareOf([member(7)], [...days, day(7, addDays(TO, -5))], rows)).toBe(1 / 2);
});

test("people who sent no work counts are in neither part of the engaged share", () => {
  const silent = member(8, { sentWorkCounts: false });
  const days = [...activeDays(7, 2), ...activeDays(8, 20)];
  expect(shareOf([member(7), silent], days, [work(7, TO)])).toBe(1 / 2);
});

test("no engaged share without an active day of someone who sent work counts", () => {
  expect(shareOf([member(7)], [], [work(7, TO)])).toBeNull();
  expect(shareOf([member(7, { sentWorkCounts: false })], activeDays(7, 3), [])).toBeNull();
  expect(shareOf([], [], [])).toBeNull();
  expect(shareOf([member(7)], activeDays(7, 3), [])).toBe(0);
});
