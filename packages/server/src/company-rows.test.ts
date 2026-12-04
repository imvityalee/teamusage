import { addDays } from "@teamusage/shared";
import { expect, test } from "vitest";
import { addMachine, ALL, DAY_AFTER, DAY_BEFORE, limitOf, MID_DAY, SCORE, statementsOn, store, twoTeams, usage, WINDOW } from "./company.fixture.js";
import { memberDayRows, type MemberDayRow } from "./company-rows.js";
import { COMPANY_BOUNDS, COMPANY_TOO_LARGE, STATS_TOO_LARGE, StatsTooLargeError, type CompanyBounds } from "./stats-bounds.js";

/** Each bound has a value of its own, so a read that takes another read's bound fails. */
const small: CompanyBounds = { memberDays: 3, workDays: 2, windowGroups: 5, memberPlans: 4 };

const sorted = (rows: MemberDayRow[]) => [...rows].sort((a, b) => a.memberId - b.memberId || (a.date < b.date ? -1 : 1));
const row = (memberId: number, date: string, scoreTokens: number, allTokens: number): MemberDayRow => ({ memberId, date, scoreTokens, allTokens });
/** The statements of the member-day pass among those a traced read ran. */
const dayReads = (statements: { sql: string; plan: string }[]) => statements.filter(({ sql }) => /group by u\.member_id\s+limit/.test(sql));

test("the bounds of the company view are the agreed values: 120,000 member days are about 650 members on every day of six months", () => {
  expect(COMPANY_BOUNDS).toEqual({ memberDays: 120000, workDays: 120000, windowGroups: 60000, memberPlans: 30000 });
  expect(Math.floor(COMPANY_BOUNDS.memberDays / 184)).toBe(652);
});

test("a team past a bound of its size is told so, in words of its own", () => {
  expect(new StatsTooLargeError().message).toBe(STATS_TOO_LARGE);
  expect(new StatsTooLargeError(COMPANY_TOO_LARGE).message).toBe("this team is too large for the company view");
  expect(COMPANY_TOO_LARGE).not.toBe(STATS_TOO_LARGE);
});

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
  expect(sorted(memberDayRows(db, B, WINDOW, "all"))).toEqual([row(bea.memberId, MID_DAY, 54321, 54356), row(bob.memberId, MID_DAY, SCORE, ALL)]);
  expect(sorted(memberDayRows(db, B, WINDOW, "company"))).toEqual([row(bea.memberId, MID_DAY, 21, 54356), row(bob.memberId, MID_DAY, 0, ALL)]);
});

test("the other team's usage on the same days is not read", () => {
  const { db, A, B, ann, abe, bea } = twoTeams();
  expect([A, B]).not.toContain(bea.memberId);
  store(db, A, ann, [usage(MID_DAY, { counts: { input: 7_000_000, output: 0, cacheCreate: 0, cacheRead: 0 } }), usage(WINDOW.to)]);
  store(db, A, abe, [usage(MID_DAY)]);
  store(db, B, bea, [usage(MID_DAY)]);
  expect(memberDayRows(db, B, WINDOW, "all")).toEqual([row(bea.memberId, MID_DAY, SCORE, ALL)]);
  expect(memberDayRows(db, B, WINDOW, "company")).toEqual([row(bea.memberId, MID_DAY, 0, ALL)]);
});

test("three member days are read; a fourth is too much; days outside the range and the other team's do not count", () => {
  const { db, A, B, ann, bea, bob } = twoTeams();
  store(db, B, bea, [usage(WINDOW.from), usage(MID_DAY), usage(DAY_BEFORE), usage(DAY_AFTER)]);
  store(db, B, bob, [usage(MID_DAY)]);
  store(db, A, ann, [usage(WINDOW.from), usage(MID_DAY), usage(WINDOW.to)]);
  expect(memberDayRows(db, B, WINDOW, "all", small)).toHaveLength(3);
  store(db, B, bob, [usage(WINDOW.to)]);
  expect(() => memberDayRows(db, B, WINDOW, "all", small)).toThrow(StatsTooLargeError);
  expect(() => memberDayRows(db, B, WINDOW, "all", small)).toThrow(COMPANY_TOO_LARGE);
  expect(() => memberDayRows(db, B, WINDOW, "company", small)).toThrow(StatsTooLargeError);
});

test("the member days of one day count against the bound as those of several days do", () => {
  const { db, B, bea, bob } = twoTeams();
  const cal = addMachine(db, B, "Cal", 16);
  for (const who of [bea, bob, cal]) store(db, B, who, [usage(MID_DAY)]);
  expect(memberDayRows(db, B, WINDOW, "all", small)).toHaveLength(3);
  store(db, B, addMachine(db, B, "Dan", 17), [usage(MID_DAY)]);
  expect(() => memberDayRows(db, B, WINDOW, "all", small)).toThrow(COMPANY_TOO_LARGE);
});

test.each(["all", "company"] as const)("counting %s accounts: each day is one covering range of usage_by_day for the team's day, never a scan", (accounts) => {
  const statements = statementsOn("usage", (db, team) => memberDayRows(db, team, WINDOW, accounts, small));
  expect(statements).toHaveLength(28);
  for (const { plan } of statements) {
    expect(plan).toContain("SEARCH u USING COVERING INDEX usage_by_day (team_id=? AND date=?)");
    expect(plan).not.toContain("SCAN");
  }
  expect(statements.map(({ sql }) => limitOf(sql))).toEqual(Array.from({ length: 28 }, () => 4));
});

test("each day is asked for the member days the bound still allows and one more", () => {
  const statements = statementsOn("usage", (db, team) => {
    for (const n of [31, 32]) store(db, team, addMachine(db, team, `P${n}`, n), [usage(WINDOW.from)]);
    expect(memberDayRows(db, team, WINDOW, "all", small)).toHaveLength(2);
  });
  expect(dayReads(statements).map(({ sql }) => limitOf(sql))).toEqual([4, ...Array.from({ length: 27 }, () => 2)]);
});

test("the day that passes the bound is the last one read: the days after it cost nothing", () => {
  const statements = statementsOn("usage", (db, team) => {
    const people = [31, 32, 33, 34].map((n) => addMachine(db, team, `P${n}`, n));
    for (const who of people) store(db, team, who, [usage(addDays(WINDOW.from, 1)), usage(MID_DAY)]);
    expect(() => memberDayRows(db, team, WINDOW, "all", small)).toThrow(COMPANY_TOO_LARGE);
  });
  expect(dayReads(statements).map(({ sql }) => limitOf(sql))).toEqual([4, 4]);
});
