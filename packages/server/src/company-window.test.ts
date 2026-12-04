import { expect, test } from "vitest";
import { ALL, COUNTS, DAY_AFTER, DAY_BEFORE, limitOf, MID_DAY, statementsOn, store, twoTeams, usage, WINDOW } from "./company.fixture.js";
import { modelTokenRows } from "./company-window.js";
import { STATS_TOO_LARGE, StatsTooLargeError, type CompanyBounds } from "./stats-bounds.js";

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
  expect(() => modelTokenRows(db, B, WINDOW, small)).toThrow(STATS_TOO_LARGE);
});

test("the window's tokens are the dashboard's by-day pass: covering, in the index's order, stopped at the bound plus one", () => {
  const tokens = statementsOn("usage", (db, team) => modelTokenRows(db, team, WINDOW, small));
  expect(tokens.map((s) => limitOf(s.sql))).toEqual([6]);
  expect(tokens[0]!.plan).toContain("COVERING INDEX usage_by_day (team_id=? AND date>? AND date<?)");
  expect(tokens[0]!.plan).not.toMatch(/SCAN|TEMP B-TREE/);
});
