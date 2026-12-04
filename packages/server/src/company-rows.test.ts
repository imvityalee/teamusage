import { expect, test } from "vitest";
import { ALL, DAY_AFTER, DAY_BEFORE, limitOf, MID_DAY, SCORE, statementsOn, store, twoTeams, usage, WINDOW } from "./company.fixture.js";
import { memberDayRows, type MemberDayRow } from "./company-rows.js";
import { COMPANY_BOUNDS, StatsTooLargeError, type CompanyBounds } from "./stats-bounds.js";

/** Each bound has a value of its own, so a read that takes another read's bound fails. */
const small: CompanyBounds = { memberDays: 3, workDays: 2, windowGroups: 5, memberPlans: 4 };

const sorted = (rows: MemberDayRow[]) => [...rows].sort((a, b) => a.memberId - b.memberId || (a.date < b.date ? -1 : 1));
/** A day whose usage, when nothing else is said, carries no account and is all counted by the score. */
const row = (memberId: number, date: string, scoreTokens: number, allTokens: number, unlabelledScoreTokens = scoreTokens, allScoreTokens = scoreTokens): MemberDayRow => ({
  memberId,
  date,
  scoreTokens,
  allTokens,
  unlabelledScoreTokens,
  allScoreTokens,
});

test("the bounds of the company view are the agreed values", () =>
  expect(COMPANY_BOUNDS).toEqual({ memberDays: 40000, workDays: 40000, windowGroups: 60000, memberPlans: 30000 }));

test("a member's day is its input, output and cache writes; cache reads count only in all tokens; a day without usage is absent", () => {
  const { db, B, bea, bob } = twoTeams();
  store(db, B, bea, [usage(WINDOW.from), usage(MID_DAY)]);
  store(db, B, bob, [usage(MID_DAY, { counts: { input: 5, output: 0, cacheCreate: 0, cacheRead: 90000 } })]);
  expect(sorted(memberDayRows(db, B, WINDOW, "all"))).toEqual([
    row(bea.memberId, WINDOW.from, SCORE, ALL),
    row(bea.memberId, MID_DAY, SCORE, ALL),
    row(bob.memberId, MID_DAY, 5, 90005),
  ]);
});

test("two machines of one member, and two models and agents, are one row for the day", () => {
  const { db, B, bea, beaDesk } = twoTeams();
  expect(beaDesk.memberId).toBe(bea.memberId);
  store(db, B, bea, [usage(MID_DAY), usage(MID_DAY, { model: "sonnet" }), usage(MID_DAY, { agent: "codex", model: "gpt" })]);
  store(db, B, beaDesk, [usage(MID_DAY)]);
  expect(memberDayRows(db, B, WINDOW, "all")).toEqual([row(bea.memberId, MID_DAY, 4 * SCORE, 4 * ALL)]);
});

test("the first and the last day of the range are read, the days beside them are not", () => {
  const { db, B, bea } = twoTeams();
  store(db, B, bea, [DAY_BEFORE, WINDOW.from, WINDOW.to, DAY_AFTER].map((date) => usage(date)));
  expect(sorted(memberDayRows(db, B, WINDOW, "all")).map((r) => r.date)).toEqual([WINDOW.from, WINDOW.to]);
});

test("with company accounts only, the score counts team and enterprise usage; all tokens and the unlabelled part stay", () => {
  const { db, B, bea, bob } = twoTeams();
  const of = (input: number) => ({ input, output: 0, cacheCreate: 0, cacheRead: 7 });
  store(db, B, bea, [
    usage(MID_DAY, { model: "a", counts: of(1), account: { kind: "team", org: "Acme" } }),
    usage(MID_DAY, { model: "b", counts: of(20), account: { kind: "enterprise", org: "Acme" } }),
    usage(MID_DAY, { model: "c", counts: of(300), account: { kind: "personal" } }),
    usage(MID_DAY, { model: "d", counts: of(4000), account: { kind: "api" } }),
    usage(MID_DAY, { model: "e", counts: of(50000) }),
  ]);
  store(db, B, bob, [usage(MID_DAY, { account: { kind: "personal" } })]);
  expect(sorted(memberDayRows(db, B, WINDOW, "all"))).toEqual([row(bea.memberId, MID_DAY, 54321, 54356, 50000), row(bob.memberId, MID_DAY, SCORE, ALL, 0)]);
  expect(sorted(memberDayRows(db, B, WINDOW, "company"))).toEqual([row(bea.memberId, MID_DAY, 21, 54356, 50000, 54321), row(bob.memberId, MID_DAY, 0, ALL, 0, SCORE)]);
});

test("the other team's usage on the same days is not read", () => {
  const { db, A, B, ann, abe, bea } = twoTeams();
  expect([A, B]).not.toContain(bea.memberId);
  store(db, A, ann, [usage(MID_DAY, { counts: { input: 7_000_000, output: 0, cacheCreate: 0, cacheRead: 0 } }), usage(WINDOW.to)]);
  store(db, A, abe, [usage(MID_DAY)]);
  store(db, B, bea, [usage(MID_DAY)]);
  expect(memberDayRows(db, B, WINDOW, "all")).toEqual([row(bea.memberId, MID_DAY, SCORE, ALL)]);
  expect(memberDayRows(db, B, WINDOW, "company")).toEqual([row(bea.memberId, MID_DAY, 0, ALL, SCORE, SCORE)]);
});

test("three member days are read; a fourth is too much; days outside the range and the other team's do not count", () => {
  const { db, A, B, ann, bea, bob } = twoTeams();
  store(db, B, bea, [usage(WINDOW.from), usage(MID_DAY), usage(DAY_BEFORE), usage(DAY_AFTER)]);
  store(db, B, bob, [usage(MID_DAY)]);
  store(db, A, ann, [usage(WINDOW.from), usage(MID_DAY), usage(WINDOW.to)]);
  expect(memberDayRows(db, B, WINDOW, "all", small)).toHaveLength(3);
  store(db, B, bob, [usage(WINDOW.to)]);
  expect(() => memberDayRows(db, B, WINDOW, "all", small)).toThrow(StatsTooLargeError);
  expect(() => memberDayRows(db, B, WINDOW, "company", small)).toThrow(StatsTooLargeError);
});

test.each(["all", "company"] as const)("counting %s accounts: one covering range of usage_by_day for the team's dates, stopped at the bound plus one", (accounts) => {
  const statements = statementsOn("usage", (db, team) => memberDayRows(db, team, WINDOW, accounts, small));
  expect(statements).toHaveLength(1);
  expect(statements[0]!.plan).toContain("SEARCH u USING COVERING INDEX usage_by_day (team_id=? AND date>? AND date<?)");
  expect(statements[0]!.plan).not.toContain("SCAN");
  expect(limitOf(statements[0]!.sql)).toBe(4);
});
