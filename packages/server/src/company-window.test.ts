import { expect, test } from "vitest";
import { ALL, COUNTS, DAY_AFTER, DAY_BEFORE, limitOf, MID_DAY, statementsOn, store, twoTeams, usage, WINDOW } from "./company.fixture.js";
import { memberPlanRows, modelTokenRows } from "./company-window.js";
import { StatsTooLargeError, type CompanyBounds } from "./stats-bounds.js";

const small: CompanyBounds = { memberDays: 3, workDays: 2, windowGroups: 5, memberPlans: 4 };
const byName = <T extends { agent: string; model?: string }>(rows: T[]) =>
  [...rows].sort((a, b) => `${a.agent} ${a.model ?? ""}`.localeCompare(`${b.agent} ${b.model ?? ""}`));

test("the window's tokens are one row per agent and model, each token type apart and the four summed", () => {
  const { db, B, bea, bob } = twoTeams();
  store(db, B, bea, [usage(WINDOW.from), usage(MID_DAY, { account: { kind: "personal" } }), usage(MID_DAY, { model: "sonnet" })]);
  store(db, B, bob, [usage(WINDOW.to), usage(WINDOW.to, { agent: "codex", model: "opus", counts: { input: 1, output: 2, cacheCreate: 3, cacheRead: 4 } })]);
  const times = (n: number) => ({ input: n * COUNTS.input, output: n * COUNTS.output, cacheCreate: n * COUNTS.cacheCreate, cacheRead: n * COUNTS.cacheRead, total: n * ALL });
  expect(byName(modelTokenRows(db, B, WINDOW))).toEqual([
    { agent: "claude", model: "opus", ...times(3) },
    { agent: "claude", model: "sonnet", ...times(1) },
    { agent: "codex", model: "opus", input: 1, output: 2, cacheCreate: 3, cacheRead: 4, total: 10 },
  ]);
});

test("the window's tokens leave out the days beside the range and the other team; a model named __proto__ is a model", () => {
  const { db, A, B, ann, bea } = twoTeams();
  store(db, A, ann, [usage(MID_DAY), usage(MID_DAY, { model: "theirs" })]);
  store(db, B, bea, [usage(DAY_BEFORE, { model: "before" }), usage(DAY_AFTER, { model: "after" }), usage(WINDOW.from, { model: "__proto__" }), usage(WINDOW.to, { model: "__proto__" })]);
  expect(modelTokenRows(db, B, WINDOW).map((r) => [r.model, r.total])).toEqual([["__proto__", 2 * ALL]]);
});

test("five groups of day, model and account are read for the window's tokens; a sixth is too much", () => {
  const { db, B, bea } = twoTeams();
  store(db, B, bea, ["m1", "m2", "m3", "m4", "m5"].map((model) => usage(MID_DAY, { model })));
  expect(modelTokenRows(db, B, WINDOW, small)).toHaveLength(5);
  store(db, B, bea, [usage(WINDOW.to, { model: "m1" })]);
  expect(() => modelTokenRows(db, B, WINDOW, small)).toThrow(StatsTooLargeError);
});

test("a member's plans: each account kind, organisation and plan seen in the window with its tokens", () => {
  const { db, B, bea, beaDesk, bob } = twoTeams();
  const acme = { kind: "team", org: "Acme", plan: "team_premium" } as const;
  store(db, B, bea, [usage(WINDOW.from, { account: acme }), usage(MID_DAY, { account: acme }), usage(MID_DAY, { model: "sonnet", account: { kind: "personal", plan: "max_5x" } })]);
  store(db, B, beaDesk, [usage(WINDOW.to, { account: acme }), usage(WINDOW.to, { agent: "codex", model: "gpt" })]);
  store(db, B, bob, [usage(MID_DAY, { account: { kind: "team", org: "Acme" } })]);
  const rows = memberPlanRows(db, B, WINDOW).map(({ memberId, agent, kind, org, plan, tokens }) => ({ memberId, agent, kind, org, plan, tokens }));
  expect(byName(rows.filter((r) => r.memberId === bea.memberId)).sort((a, b) => b.tokens - a.tokens)).toEqual([
    { memberId: bea.memberId, agent: "claude", kind: "team", org: "Acme", plan: "team_premium", tokens: 3 * ALL },
    { memberId: bea.memberId, agent: "claude", kind: "personal", org: null, plan: "max_5x", tokens: ALL },
    { memberId: bea.memberId, agent: "codex", kind: null, org: null, plan: null, tokens: ALL },
  ].sort((a, b) => b.tokens - a.tokens || a.agent.localeCompare(b.agent)));
  expect(rows.filter((r) => r.memberId === bob.memberId)).toEqual([{ memberId: bob.memberId, agent: "claude", kind: "team", org: "Acme", plan: null, tokens: ALL }]);
});

test("an organisation without a name is not an organisation named with the empty string, and __proto__ is a name", () => {
  const { db, B, bea } = twoTeams();
  store(db, B, bea, [
    usage(MID_DAY, { model: "a", account: { kind: "team" } }),
    usage(MID_DAY, { model: "b", account: { kind: "team", org: "" } }),
    usage(MID_DAY, { model: "c", account: { kind: "team", org: "__proto__" } }),
    usage(MID_DAY, { model: "d", account: { kind: "team", org: "__proto__" } }),
  ]);
  const rows = memberPlanRows(db, B, WINDOW);
  expect(rows.map((r) => [r.org, r.tokens]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))).toEqual([["", ALL], ["__proto__", 2 * ALL], [null, ALL]].sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  for (const r of rows) expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
});

test("a member's plans leave out the days beside the range and the other team's members", () => {
  const { db, A, B, ann, bea } = twoTeams();
  store(db, A, ann, [usage(MID_DAY, { account: { kind: "enterprise", org: "Theirs" } })]);
  store(db, B, bea, [usage(DAY_BEFORE, { account: { kind: "api" } }), usage(DAY_AFTER, { account: { kind: "api" } }), usage(WINDOW.from), usage(WINDOW.to)]);
  expect(memberPlanRows(db, B, WINDOW).map((r) => [r.memberId, r.kind, r.tokens])).toEqual([[bea.memberId, null, 2 * ALL]]);
});

test("four plans are read; a fifth is too much", () => {
  const { db, B, bea, bob } = twoTeams();
  store(db, B, bea, ["A", "B", "C"].map((org, i) => usage(MID_DAY, { model: `m${i}`, account: { kind: "team", org } })));
  store(db, B, bob, [usage(MID_DAY)]);
  expect(memberPlanRows(db, B, WINDOW, small)).toHaveLength(4);
  store(db, B, bob, [usage(WINDOW.to, { account: { kind: "personal" } })]);
  expect(() => memberPlanRows(db, B, WINDOW, small)).toThrow(StatsTooLargeError);
});

test("both reads are the passes of the dashboard's statistics: covering, ordered by the index, stopped at the bound plus one", () => {
  const tokens = statementsOn("usage", (db, team) => modelTokenRows(db, team, WINDOW, small));
  const plans = statementsOn("usage", (db, team) => memberPlanRows(db, team, WINDOW, small));
  expect(tokens.map((s) => limitOf(s.sql))).toEqual([6]);
  expect(plans.map((s) => limitOf(s.sql))).toEqual([5]);
  expect(tokens[0]!.plan).toContain("COVERING INDEX usage_by_day (team_id=? AND date>? AND date<?)");
  expect(plans[0]!.plan).toContain("COVERING INDEX usage_by_member (team_id=?)");
  for (const s of [...tokens, ...plans]) expect(s.plan).not.toMatch(/SCAN|TEMP B-TREE/);
});
