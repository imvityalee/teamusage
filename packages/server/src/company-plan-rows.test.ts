import { expect, test } from "vitest";
import { memberPlanRows } from "./company-plan-rows.js";
import { ALL, DAY_AFTER, DAY_BEFORE, limitOf, MID_DAY, SCORE, statementsOn, store, twoTeams, usage, WINDOW } from "./company.fixture.js";
import { StatsTooLargeError, type CompanyBounds } from "./stats-bounds.js";

const small: CompanyBounds = { memberDays: 3, workDays: 2, windowGroups: 5, memberPlans: 4 };
/** The seats' month of the window, with the days just outside it; the two ranges share 2026-11-06 to 2026-11-30. */
const NOVEMBER = { from: "2026-11-01", to: "2026-11-30" };
const BEFORE_MONTH = "2026-10-31";
const RANGES = { window: WINDOW, month: NOVEMBER };
/** A usage record of `input` tokens and 7 cache reads, which the score does not count. */
const of = (date: string, input: number, over: Parameters<typeof usage>[1] = {}) => usage(date, { counts: { input, output: 0, cacheCreate: 0, cacheRead: 7 }, ...over });
const byName = <T extends { agent: string; model?: string }>(rows: T[]) =>
  [...rows].sort((a, b) => `${a.agent} ${a.model ?? ""}`.localeCompare(`${b.agent} ${b.model ?? ""}`));

test("a member's plans: each account kind, organisation and plan seen in the window with its tokens", () => {
  const { db, B, bea, beaDesk, bob } = twoTeams();
  const acme = { kind: "team", org: "Acme", plan: "team_premium" } as const;
  store(db, B, bea, [usage(WINDOW.from, { account: acme }), usage(MID_DAY, { account: acme }), usage(MID_DAY, { model: "sonnet", account: { kind: "personal", plan: "max_5x" } })]);
  store(db, B, beaDesk, [usage(WINDOW.to, { account: acme }), usage(WINDOW.to, { agent: "codex", model: "gpt" })]);
  store(db, B, bob, [usage(MID_DAY, { account: { kind: "team", org: "Acme" } })]);
  const rows = memberPlanRows(db, B, RANGES).window;
  expect(byName(rows.filter((r) => r.memberId === bea.memberId)).sort((a, b) => b.tokens - a.tokens)).toEqual([
    { memberId: bea.memberId, agent: "claude", kind: "team", org: "Acme", plan: "team_premium", tokens: 3 * ALL, scoreTokens: 3 * SCORE },
    { memberId: bea.memberId, agent: "claude", kind: "personal", org: null, plan: "max_5x", tokens: ALL, scoreTokens: SCORE },
    { memberId: bea.memberId, agent: "codex", kind: null, org: null, plan: null, tokens: ALL, scoreTokens: SCORE },
  ].sort((a, b) => b.tokens - a.tokens || a.agent.localeCompare(b.agent)));
  expect(rows.filter((r) => r.memberId === bob.memberId)).toEqual([{ memberId: bob.memberId, agent: "claude", kind: "team", org: "Acme", plan: null, tokens: ALL, scoreTokens: SCORE }]);
});

test("one pass gives the window's accounts and the month's: a day of both counts in both, a day of one in that one, the days beside them in neither", () => {
  const { db, B, bea } = twoTeams();
  store(db, B, bea, [
    of(BEFORE_MONTH, 1),
    of(NOVEMBER.from, 20),
    of(DAY_BEFORE, 300),
    of(WINDOW.from, 4000),
    of(NOVEMBER.to, 50000),
    of("2026-12-01", 600000),
    of(WINDOW.to, 7000000),
    of(DAY_AFTER, 80000000),
  ]);
  expect(memberPlanRows(db, B, RANGES)).toEqual({
    window: [{ memberId: bea.memberId, agent: "claude", kind: null, org: null, plan: null, tokens: 7654000 + 4 * 7, scoreTokens: 7654000 }],
    month: [{ memberId: bea.memberId, agent: "claude", kind: null, org: null, plan: null, tokens: 54320 + 4 * 7, cost: 4 * 0.5 }],
  });
  // The ranges the other way round: each has days before and after it that the other holds.
  expect(memberPlanRows(db, B, { window: NOVEMBER, month: WINDOW })).toEqual({
    window: [{ memberId: bea.memberId, agent: "claude", kind: null, org: null, plan: null, tokens: 54320 + 4 * 7, scoreTokens: 54320 }],
    month: [{ memberId: bea.memberId, agent: "claude", kind: null, org: null, plan: null, tokens: 7654000 + 4 * 7, cost: 4 * 0.5 }],
  });
});

test("an account used in one of the two ranges only is a row of that range only", () => {
  const { db, B, bea, bob } = twoTeams();
  store(db, B, bea, [usage(NOVEMBER.from, { account: { kind: "personal", plan: "pro" } })]);
  store(db, B, bob, [usage(WINDOW.to, { account: { kind: "api" } })]);
  const { window, month } = memberPlanRows(db, B, RANGES);
  expect(window.map((r) => [r.memberId, r.kind, r.tokens])).toEqual([[bob.memberId, "api", ALL]]);
  expect(month.map((r) => [r.memberId, r.kind, r.plan, r.tokens, r.cost])).toEqual([[bea.memberId, "personal", "pro", ALL, 0.5]]);
});

test("a window that starts after the month's end leaves the days between them out of both", () => {
  const { db, B, bea } = twoTeams();
  const late = { from: "2026-12-04", to: "2026-12-31" };
  store(db, B, bea, [of(NOVEMBER.to, 1), of("2026-12-01", 20), of("2026-12-03", 300), of(late.from, 4000), of(late.to, 50000), of("2027-01-01", 600000)]);
  const { window, month } = memberPlanRows(db, B, { window: late, month: NOVEMBER });
  expect(window.map((r) => r.scoreTokens)).toEqual([54000]);
  expect(month.map((r) => r.tokens)).toEqual([1 + 7]);
  store(db, B, bea, [of("2026-12-02", 9, { account: { kind: "api" } })]);
  expect(memberPlanRows(db, B, { window: late, month: NOVEMBER })).toMatchObject({ window: [{ kind: null }], month: [{ kind: null }] });
});

test("an organisation without a name is not an organisation named with the empty string, and __proto__ is a name", () => {
  const { db, B, bea } = twoTeams();
  store(db, B, bea, [
    usage(MID_DAY, { model: "a", account: { kind: "team" } }),
    usage(MID_DAY, { model: "b", account: { kind: "team", org: "" } }),
    usage(MID_DAY, { model: "c", account: { kind: "team", org: "__proto__" } }),
    usage(MID_DAY, { model: "d", account: { kind: "team", org: "__proto__" } }),
  ]);
  const rows = memberPlanRows(db, B, RANGES).window;
  expect(rows.map((r) => [r.org, r.tokens]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))).toEqual([["", ALL], ["__proto__", 2 * ALL], [null, ALL]].sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  for (const r of rows) expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
});

test("a member's plans leave out the other team's members", () => {
  const { db, A, B, ann, bea } = twoTeams();
  store(db, A, ann, [usage(MID_DAY, { account: { kind: "enterprise", org: "Theirs" } })]);
  store(db, B, bea, [usage(WINDOW.from), usage(WINDOW.to)]);
  const { window, month } = memberPlanRows(db, B, RANGES);
  expect(window.map((r) => [r.memberId, r.kind, r.tokens])).toEqual([[bea.memberId, null, 2 * ALL]]);
  expect(month.map((r) => [r.memberId, r.kind, r.tokens])).toEqual([[bea.memberId, null, ALL]]);
});

test("four accounts are read over the two ranges together; a fifth is too much", () => {
  const { db, B, bea, bob } = twoTeams();
  store(db, B, bea, ["A", "B"].map((org, i) => usage(NOVEMBER.from, { model: `m${i}`, account: { kind: "team", org } })));
  store(db, B, bea, [usage(WINDOW.to, { account: { kind: "team", org: "C" } }), usage(BEFORE_MONTH, { account: { kind: "api" } }), usage(DAY_AFTER, { account: { kind: "api" } })]);
  store(db, B, bob, [usage(MID_DAY)]);
  const { window, month } = memberPlanRows(db, B, RANGES, small);
  expect([window.length, month.length]).toEqual([2, 3]);
  store(db, B, bob, [usage(WINDOW.to, { account: { kind: "personal" } })]);
  expect(() => memberPlanRows(db, B, RANGES, small)).toThrow(StatsTooLargeError);
});

test("the plans are one statement: a covering range of usage_by_day from the earlier first day to the later last day, stopped at the bound plus one", () => {
  const plans = statementsOn("usage", (db, team) => memberPlanRows(db, team, RANGES, small));
  expect(plans).toHaveLength(1);
  expect(plans[0]!.plan).toContain("SEARCH u USING COVERING INDEX usage_by_day (team_id=? AND date>? AND date<?)");
  expect(plans[0]!.plan).not.toContain("SCAN");
  expect(plans[0]!.sql).toContain(`u.date between '${NOVEMBER.from}' and '${WINDOW.to}'`);
  expect(limitOf(plans[0]!.sql)).toBe(5);
  const swapped = statementsOn("usage", (db, team) => memberPlanRows(db, team, { window: NOVEMBER, month: WINDOW }, small));
  expect(swapped[0]!.sql).toContain(`u.date between '${NOVEMBER.from}' and '${WINDOW.to}'`);
});
