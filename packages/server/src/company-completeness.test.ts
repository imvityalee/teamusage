import { expect, test } from "vitest";
import { day, member, TO } from "./company-builders.fixture.js";
import { DAY_BEFORE, WINDOW } from "./company.fixture.js";
import { completenessOf } from "./company-completeness.js";
import { indexByMemberAndDate, windowDates } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";

const of = (who: CompanyMember, rows: MemberDayRow[]) => completenessOf(who, indexByMemberAndDate(rows).get(who.id), windowDates(TO));

test("completeness carries the member's last sync and whether work counts were sent", () => {
  expect(of(member(7, { lastSyncAt: "2026-12-01T07:00:00.000Z" }), [])).toEqual({ lastSyncAt: "2026-12-01T07:00:00.000Z", sentWorkCounts: true, unlabelledShare: null });
  expect(of(member(7, { lastSyncAt: null, sentWorkCounts: false }), [])).toMatchObject({ lastSyncAt: null, sentWorkCounts: false });
});

test("the unlabelled share is the window's unlabelled tokens over its tokens of every account, whatever the score counts", () => {
  const rows = [
    day(7, WINDOW.from, 0, { allScoreTokens: 600, unlabelledScoreTokens: 150 }),
    day(7, TO, 200, { allScoreTokens: 400, unlabelledScoreTokens: 100 }),
    day(8, TO, 0, { allScoreTokens: 9000, unlabelledScoreTokens: 9000 }),
  ];
  expect(of(member(7), rows).unlabelledShare).toBe(250 / 1000);
  expect(of(member(8), rows).unlabelledShare).toBe(1);
});

test("days outside the window are not part of the share, and there is no share without tokens", () => {
  const rows = [day(7, DAY_BEFORE, 0, { allScoreTokens: 500, unlabelledScoreTokens: 500 }), day(7, TO, 0, { allScoreTokens: 100, unlabelledScoreTokens: 0 })];
  expect(of(member(7), rows).unlabelledShare).toBe(0);
  expect(of(member(7), [day(7, TO, 0, { allTokens: 50, allScoreTokens: 0 })]).unlabelledShare).toBeNull();
});
