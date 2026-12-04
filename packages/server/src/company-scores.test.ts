import { expect, test } from "vitest";
import { ACTIVE, activeDays, day, member, TO } from "./company-builders.fixture.js";
import { DAY_BEFORE, WINDOW } from "./company.fixture.js";
import { addDays } from "@teamusage/shared";
import { indexByMemberAndDate, windowDates } from "./company-math.js";
import { countStages, isActiveDay, memberScores } from "./company-scores.js";
import type { MemberDayRow } from "./company-rows.js";

const scoresOf = (members: Parameters<typeof memberScores>[0], rows: MemberDayRow[], to = TO) => memberScores(members, indexByMemberAndDate(rows), windowDates(to));

test("a member's 28 values are the window's days, oldest first, with zeros where there is no row", () => {
  const rows = [day(7, WINDOW.from, 111), day(7, TO, 999), day(7, DAY_BEFORE, 5_000_000), day(8, TO, 444)];
  const { days } = scoresOf([member(7)], rows).get(7)!;
  expect(days).toHaveLength(28);
  expect([days[0], days[1], days[26], days[27]]).toEqual([111, 0, 0, 999]);
  expect(days.reduce((a, b) => a + b)).toBe(1110);
});

test("a member with no usage at all has a score: 0, not started", () => {
  const scores = scoresOf([member(7), member(8)], activeDays(8, 22));
  expect(scores.get(7)!.score).toMatchObject({ score: 0, stage: "not_started", activeDays: 0 });
  expect(scores.get(8)!.score).toMatchObject({ score: 70, stage: "daily", activeDays: 22, activeWeeks: 4 });
});

test("the score counts the row's score tokens, not all its tokens", () => {
  const rows = activeDays(7, 15).map((row) => ({ ...row, allTokens: 9 * ACTIVE }));
  const idle = activeDays(8, 15).map((row) => ({ ...row, scoreTokens: 0 }));
  const scores = scoresOf([member(7), member(8)], [...rows, ...idle]);
  expect(scores.get(7)!.score).toMatchObject({ score: 62, stage: "regular" });
  expect(scores.get(8)!.score).toMatchObject({ score: 0, stage: "not_started" });
});

test("a day is active from the formula's token count on", () => {
  expect([isActiveDay(ACTIVE), isActiveDay(ACTIVE - 1), isActiveDay(0)]).toEqual([true, false, false]);
});

test("a member is new when they may have joined inside the window: a join at 20:00 UTC on the day before it is the window's first day east of UTC", () => {
  const isNew = (joinedAt: string) => scoresOf([member(7, { joinedAt })], []).get(7)!.isNew;
  expect(isNew(`${WINDOW.from}T20:00:00.000Z`)).toBe(true);
  expect(isNew(`${TO}T20:00:00.000Z`)).toBe(true);
  expect(isNew(`${DAY_BEFORE}T20:00:00.000Z`)).toBe(true);
  expect(isNew(`${DAY_BEFORE}T00:00:00.000Z`)).toBe(true);
  expect(isNew(`${addDays(DAY_BEFORE, -1)}T20:00:00.000Z`)).toBe(false);
  expect(isNew(`${addDays(DAY_BEFORE, -1)}T23:59:59.999Z`)).toBe(false);
});

test("the window moves with the date asked for", () => {
  const rows = activeDays(7, 22, "2026-10-31");
  expect(scoresOf([member(7)], rows, "2026-10-31").get(7)!.score.stage).toBe("daily");
  expect(scoresOf([member(7)], rows, "2026-11-07").get(7)!.score.activeDays).toBe(21);
  expect(scoresOf([member(7)], rows).get(7)!.score.activeDays).toBe(0);
});

test("stages are counted, each of the four present", () => {
  expect(countStages([])).toEqual({ daily: 0, regular: 0, occasional: 0, not_started: 0 });
  expect(countStages(["daily", "occasional", "daily", "not_started", "daily"])).toEqual({ daily: 3, regular: 0, occasional: 1, not_started: 1 });
});
