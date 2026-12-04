import { ACTIVE_DAY_TOKENS, addDays, CONSISTENCY_POINTS_PER_BLOCK, DEPTH_POINTS_PER_TENFOLD, FULL_REGULARITY_DAYS, REGULARITY_POINTS, SCORE_VERSION } from "@teamusage/shared";
import { expect, test } from "vitest";
import type { WorkDayRow } from "./activity-rows.js";
import { ACTIVE, day, member, TO, work } from "./company-builders.fixture.js";
import { WINDOW } from "./company.fixture.js";
import { evidenceOf } from "./company-evidence.js";
import { indexByMemberAndDate, windowDates } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";
import { memberScores } from "./company-scores.js";

const DATES = windowDates(TO);
function evidence(who: CompanyMember, days: MemberDayRow[], rows: WorkDayRow[] = []) {
  const score = memberScores([who], indexByMemberAndDate(days), DATES).get(who.id)!;
  return evidenceOf(who, score, indexByMemberAndDate(rows).get(who.id), DATES);
}

test("the evidence holds the window's 28 days, oldest first, each with its tokens, whether it is active, and its work", () => {
  const { days } = evidence(member(7), [day(7, WINDOW.from, ACTIVE), day(7, TO, ACTIVE - 1)], [work(7, TO)]);
  expect(days.map((d) => d.date)).toEqual(DATES);
  expect(days[0]).toEqual({ date: WINDOW.from, scoreTokens: ACTIVE, active: true, sessions: 0, fileEdits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 });
  expect(days[27]).toEqual({ date: TO, scoreTokens: ACTIVE - 1, active: false, sessions: 2, fileEdits: 30, linesAdded: 400, linesAddedExisting: 100, linesRemoved: 5000 });
  expect(days[1]).toMatchObject({ date: addDays(WINDOW.from, 1), scoreTokens: 0, active: false });
});

test("the work of a member who has sent none yet is unknown on every day", () => {
  const { days } = evidence(member(7, { sentWorkCounts: false }), [day(7, TO)]);
  expect(days.every((d) => d.sessions === null && d.fileEdits === null && d.linesAdded === null && d.linesAddedExisting === null && d.linesRemoved === null)).toBe(true);
  expect(days[27]).toMatchObject({ scoreTokens: ACTIVE, active: true });
});

test("the evidence names the member, the formula's version, the stage and the score", () => {
  expect(evidence(member(7), [])).toMatchObject({ memberId: 7, version: SCORE_VERSION, score: 0, stage: "not_started", parts: { regularity: 0, consistency: 0, depth: 0 } });
});

test("the 28 rows, added up by the formula by hand, give the score and its three parts", () => {
  // Ten active days in three of the four blocks of seven: none in the first, two in the second, three in the third,
  // five in the fourth; and one day just under the active count, which is not one.
  const tokens = [300_000, 4_000_000, 150_000, 2_000_000, 900_000, 100_000, 5_000_000, 1_000_000, 700_000, 250_000];
  const offsets = [8, 12, 14, 15, 20, 21, 22, 24, 25, 27];
  const rows = [...offsets.map((offset, i) => day(7, addDays(WINDOW.from, offset), tokens[i])), day(7, WINDOW.from, 99_999)];
  const found = evidence(member(7), rows);

  const activeRows = found.days.filter((d) => d.scoreTokens >= ACTIVE_DAY_TOKENS);
  expect(activeRows).toHaveLength(10);
  expect(activeRows.every((d) => d.active)).toBe(true);
  // The median of ten is the mean of the fifth and the sixth: 700,000 and 900,000.
  const median = (700_000 + 900_000) / 2;
  const regularity = (REGULARITY_POINTS * 10) / FULL_REGULARITY_DAYS;
  const consistency = CONSISTENCY_POINTS_PER_BLOCK * 3;
  const depth = DEPTH_POINTS_PER_TENFOLD * Math.log10(median / ACTIVE_DAY_TOKENS);
  expect(found.parts.regularity).toBeCloseTo(regularity, 10);
  expect(found.parts.consistency).toBe(consistency);
  expect(found.parts.depth).toBeCloseTo(depth, 10);
  expect(found.score).toBe(Math.round(regularity + consistency + depth));
  // With version 1's numbers: 31.25 + 15 + 9.03 = 55.28.
  expect(found.score).toBe(55);
  expect(found.stage).toBe("regular");
});
