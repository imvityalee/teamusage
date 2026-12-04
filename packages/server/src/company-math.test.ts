import { expect, test } from "vitest";
import { addMonths, datesOf, dayOf, daysFrom, earliestLocalDayOf, indexByMemberAndDate, latestLocalDayOf, median, monthOf, monthRange, sum, windowDates, windowRange } from "./company-math.js";

test("the median is the middle value, the mean of the middle two of an even count, and null of nothing", () => {
  expect(median([9, 1, 5])).toBe(5);
  expect(median([10, 1, 4, 7])).toBe(5.5);
  expect(median([3])).toBe(3);
  expect(median([])).toBeNull();
});

test("a sum of nothing is 0", () => {
  expect(sum([])).toBe(0);
  expect(sum([1, 20, 300])).toBe(321);
});

test("the window is the 28 days that end on the date, oldest first, across a month and a year", () => {
  expect(windowRange("2026-12-03")).toEqual({ from: "2026-11-06", to: "2026-12-03" });
  const dates = windowDates("2027-01-10");
  expect(dates).toHaveLength(28);
  expect([dates[0], dates[17], dates[18], dates[27]]).toEqual(["2026-12-14", "2026-12-31", "2027-01-01", "2027-01-10"]);
  expect(windowRange("2027-02-28")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
});

test("months are counted across a year's edge, both ways", () => {
  expect(monthOf("2026-12-03")).toBe("2026-12");
  expect(addMonths("2026-12", 1)).toBe("2027-01");
  expect(addMonths("2027-01", -1)).toBe("2026-12");
  expect(addMonths("2027-02", -5)).toBe("2026-09");
  expect(addMonths("2026-06", 0)).toBe("2026-06");
  expect(addMonths("2026-01", -13)).toBe("2024-12");
});

test("a month runs from its first to its last day: 30, 31, and February's 28 or 29", () => {
  expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
});

test("the days from one date to another, and the day of a time", () => {
  expect(daysFrom("2026-12-03", "2026-12-03")).toBe(0);
  expect(daysFrom("2026-11-26", "2026-12-03")).toBe(7);
  expect(daysFrom("2026-12-31", "2027-01-01")).toBe(1);
  expect(daysFrom("2026-12-03", "2026-12-01")).toBe(-2);
  expect(dayOf("2026-10-01T23:59:59.000Z")).toBe("2026-10-01");
});

test("the days of a range, both ends inside, across a month's edge; one day is a range", () => {
  expect(datesOf({ from: "2026-11-29", to: "2026-12-02" })).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  expect(datesOf({ from: "2026-12-03", to: "2026-12-03" })).toEqual(["2026-12-03"]);
  expect(datesOf({ from: "2026-07-01", to: "2026-12-31" })).toHaveLength(184);
});

test("a time is stored in UTC and a usage day is local: the local day of a time is its UTC day, the day before or the day after", () => {
  expect(earliestLocalDayOf("2026-11-01T02:00:00.000Z")).toBe("2026-10-31");
  expect(latestLocalDayOf("2026-11-05T20:00:00.000Z")).toBe("2026-11-06");
  expect(latestLocalDayOf("2026-12-31T00:00:00.000Z")).toBe("2027-01-01");
});

test("rows are found by member and date", () => {
  const rows = [{ memberId: 7, date: "2026-12-01", n: 1 }, { memberId: 7, date: "2026-12-02", n: 2 }, { memberId: 8, date: "2026-12-01", n: 3 }];
  const index = indexByMemberAndDate(rows);
  expect(index.get(7)?.get("2026-12-02")?.n).toBe(2);
  expect(index.get(8)?.get("2026-12-01")?.n).toBe(3);
  expect(index.get(8)?.get("2026-12-02")).toBeUndefined();
  expect(index.get(9)).toBeUndefined();
});
