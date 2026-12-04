import { expect, test } from "vitest";
import { ACTIVE, activeDays, day, member, TO } from "./company-builders.fixture.js";
import { indexByMemberAndDate } from "./company-math.js";
import type { MemberDayRow } from "./company-rows.js";
import { trendColumns, trendRange } from "./company-trend.js";

const NONE = { daily: 0, regular: 0, occasional: 0, not_started: 0 };
const trend = (members: Parameters<typeof trendColumns>[0], rows: MemberDayRow[], to = TO) => trendColumns(members, indexByMemberAndDate(rows), to);
const ends = (to: string) => trend([], [], to).map((column) => [column.month, column.to]);

test("six columns, one a calendar month, the month of the date last; each ends on its month's last day, the last on the date", () => {
  expect(ends("2026-12-03")).toEqual([
    ["2026-07", "2026-07-31"],
    ["2026-08", "2026-08-31"],
    ["2026-09", "2026-09-30"],
    ["2026-10", "2026-10-31"],
    ["2026-11", "2026-11-30"],
    ["2026-12", "2026-12-03"],
  ]);
});

test("the columns at a month's first, 28th and last day, across a year, and in February of a leap year", () => {
  expect(ends("2027-03-01").slice(3)).toEqual([["2027-01", "2027-01-31"], ["2027-02", "2027-02-28"], ["2027-03", "2027-03-01"]]);
  expect(ends("2027-02-28").map(([month]) => month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
  expect(ends("2027-02-28")[5]).toEqual(["2027-02", "2027-02-28"]);
  expect(ends("2026-11-30").slice(4)).toEqual([["2026-10", "2026-10-31"], ["2026-11", "2026-11-30"]]);
  expect(ends("2028-03-15")[4]).toEqual(["2028-02", "2028-02-29"]);
});

test("the rows the trend needs run from the first day of the fifth month before the date's month", () => {
  expect(trendRange("2026-12-03")).toEqual({ from: "2026-07-01", to: "2026-12-03" });
  expect(trendRange("2027-02-10")).toEqual({ from: "2026-09-01", to: "2027-02-10" });
  expect(trendRange("2026-05-31")).toEqual({ from: "2025-12-01", to: "2026-05-31" });
});

test("a column counts each member's stage for the 28 days that end on its last day", () => {
  const rows = [...activeDays(7, 22, "2026-10-31"), ...activeDays(8, 15, "2026-10-31"), ...activeDays(8, 8, "2026-11-30"), ...activeDays(9, 2)];
  const columns = trend([member(7), member(8), member(9)], rows);
  expect(columns[3]!.stages).toEqual({ ...NONE, daily: 1, regular: 1, not_started: 1 });
  expect(columns[4]!.stages).toEqual({ ...NONE, occasional: 1, not_started: 2 });
  expect(columns[5]!.stages).toEqual({ ...NONE, occasional: 2, not_started: 1 });
});

test("the current column ends on the date, not on the month's last day", () => {
  const rows = activeDays(7, 22, "2026-12-03");
  expect(trend([member(7)], rows, "2026-12-03")[5]!.stages.daily).toBe(1);
  expect(trend([member(7)], rows, "2026-12-10")[5]!.stages).toEqual({ ...NONE, regular: 1 });
});

test("a member is in a past column from the month they joined: the column's last day counts, the day after does not", () => {
  const columns = (joinedOn: string) => trend([member(7, { joinedAt: `${joinedOn}T12:00:00.000Z` })], []).map((column) => column.stages.not_started);
  expect(columns("2026-10-31")).toEqual([0, 0, 0, 1, 1, 1]);
  expect(columns("2026-11-01")).toEqual([0, 0, 0, 0, 1, 1]);
  expect(columns("2026-11-15")).toEqual([0, 0, 0, 0, 1, 1]);
});

test("a past column counts a member by the UTC day of the join: 20:00 UTC on its last day is inside, two hours into the next day is not", () => {
  const columns = (joinedAt: string) => trend([member(7, { joinedAt })], []).map((column) => column.stages.not_started);
  expect(columns("2026-10-31T20:00:00.000Z")).toEqual([0, 0, 0, 1, 1, 1]);
  expect(columns("2026-11-01T02:00:00.000Z")).toEqual([0, 0, 0, 0, 1, 1]);
});

test("a member who had not joined yet is in a past column when its window holds any of their tokens", () => {
  const late = member(7, { joinedAt: "2026-11-15T12:00:00.000Z" });
  const cacheReadsOnly = day(7, "2026-10-04", 0, { allTokens: 5 });
  expect(trend([late], [cacheReadsOnly]).map((column) => column.stages.not_started)).toEqual([0, 0, 0, 1, 1, 1]);
  const dayBeforeOctobersWindow = day(7, "2026-10-03", ACTIVE);
  expect(trend([late], [dayBeforeOctobersWindow]).map((column) => column.stages.not_started)).toEqual([0, 0, 0, 0, 1, 1]);
  const noTokens = day(7, "2026-10-20", 0, { allTokens: 0 });
  expect(trend([late], [noTokens]).map((column) => column.stages.not_started)).toEqual([0, 0, 0, 0, 1, 1]);
});

test("the current column holds every member, one who joins later too", () => {
  const columns = trend([member(7, { joinedAt: "2026-12-20T12:00:00.000Z" }), member(8)], []);
  expect(columns[5]!.stages.not_started).toBe(2);
  expect(columns[4]!.stages.not_started).toBe(1);
});
