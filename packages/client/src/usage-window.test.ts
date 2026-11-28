import { expect, test } from "vitest";
import { rec } from "./sync.fixture.js";
import { withinWindow } from "./usage-window.js";

const now = new Date("2026-11-28T23:30:00Z");
const on = (date: string) => rec(0, { date });

test("dates before 2024-01-01 and after tomorrow are left out; the edges and the dates between stay, in order", () => {
  const records = [on("2023-12-31"), on("2026-11-29"), on("2024-01-01"), on("2026-11-30"), on("2026-11-28")];
  const { records: kept, leftOut } = withinWindow(records, now);
  expect(kept.map((r) => r.date)).toEqual(["2026-11-29", "2024-01-01", "2026-11-28"]);
  expect(leftOut).toBe(2);
});

test("tomorrow is counted in UTC, not in the machine's zone", () => {
  const justAfterMidnightUtc = new Date("2026-11-29T00:10:00Z");
  expect(withinWindow([on("2026-11-30"), on("2026-12-01")], justAfterMidnightUtc).records.map((r) => r.date)).toEqual(["2026-11-30"]);
});

test("a date that is not a real calendar date is left out", () => {
  expect(withinWindow([on("2026-02-30"), on("not-a-date")], now)).toEqual({ records: [], leftOut: 2 });
});

test("an empty list gives an empty answer", () => {
  expect(withinWindow([], now)).toEqual({ records: [], leftOut: 0 });
});

test("it returns new arrays and changes no record", () => {
  const records = [on("2023-12-31"), on("2026-11-28")];
  const before = JSON.stringify(records);
  const { records: kept } = withinWindow(records, now);
  expect(kept).not.toBe(records);
  expect(kept[0]).toBe(records[1]);
  expect(JSON.stringify(records)).toBe(before);
  expect(records).toHaveLength(2);
});
