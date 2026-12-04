import type { MemberStage } from "@teamusage/shared";
import { expect, test } from "vitest";
import { plan } from "./company-builders.fixture.js";
import { memberPlans, seatMonth, seatsOf } from "./company-seats.js";
import type { MemberPlanRow } from "./company-window.js";
import type { SeatPrice } from "./seat-prices.js";

const NONE = { daily: 0, regular: 0, occasional: 0, not_started: 0 };
const stages = (entries: [number, MemberStage][]) => new Map(entries);
const seats = (rows: MemberPlanRow[], prices: SeatPrice[] = [], of: [number, MemberStage][] = []) => seatsOf("2026-11", rows, prices, stages(of));

test("the seats' month is the last full calendar month before the date's month", () => {
  expect(seatMonth("2026-12-03")).toBe("2026-11");
  expect(seatMonth("2026-12-01")).toBe("2026-11");
  expect(seatMonth("2026-12-31")).toBe("2026-11");
  expect(seatMonth("2027-01-15")).toBe("2026-12");
  expect(seatMonth("2026-03-28")).toBe("2026-02");
});

test("the month is named, and a month without usage has no plan and no unlabelled line", () => {
  expect(seats([])).toEqual({ month: "2026-11", plans: [], unlabelled: null });
});

test("one seat for each member, account and plan; the usage at API prices is added up", () => {
  const rows = [
    plan(7, { cost: 1.25 }),
    plan(7, { org: "Beta", cost: 2 }),
    plan(8, { cost: 4 }),
    plan(8, { plan: "max_5x", kind: "personal", org: null, cost: 8 }),
    plan(9, { agent: "codex", plan: "plus", kind: "personal", org: null, cost: 16 }),
  ];
  expect(seats(rows).plans.map((p) => [p.planKey, p.seats, p.apiCost])).toEqual([["claude:team_premium", 3, 7.25], ["claude:max_5x", 1, 8], ["codex:plus", 1, 16]]);
});

test("an account without tokens in the month takes no seat", () => {
  expect(seats([plan(7, { tokens: 0, cost: 0 }), plan(8)]).plans.map((p) => p.seats)).toEqual([1]);
  expect(seats([plan(7, { tokens: 0, cost: 0 })]).plans).toEqual([]);
});

test("a plan with a price has its seat cost; a price of nothing is a price; a plan without one says so", () => {
  const rows = [plan(7), plan(8), plan(8, { plan: "max_5x", kind: "personal", org: null }), plan(9, { plan: "pro", kind: "personal", org: null })];
  const prices = [{ planKey: "claude:team_premium", usdMonth: 125 }, { planKey: "claude:pro", usdMonth: 0 }, { planKey: "codex:plus", usdMonth: 20 }];
  expect(seats(rows, prices).plans.map((p) => [p.planKey, p.priceSet, p.usdMonth, p.seatCost])).toEqual([
    ["claude:team_premium", true, 125, 250],
    ["claude:max_5x", false, null, null],
    ["claude:pro", true, 0, 0],
  ]);
});

test("a plan's stages are those of its people now: two accounts are one person, a person on two plans is under both", () => {
  const rows = [plan(7), plan(7, { org: "Beta" }), plan(8), plan(8, { plan: "max_5x", kind: "personal", org: null }), plan(9)];
  const found = seats(rows, [], [[7, "daily"], [8, "regular"], [9, "daily"]]);
  expect(found.plans.map((p) => [p.planKey, p.seats, p.stages])).toEqual([
    ["claude:team_premium", 4, { ...NONE, daily: 2, regular: 1 }],
    ["claude:max_5x", 1, { ...NONE, regular: 1 }],
  ]);
});

test("usage without a plan is a line of its own, with no seat and no seat cost even when a price was typed for it", () => {
  const rows = [plan(7, { plan: null, cost: 3 }), plan(7, { agent: "codex", kind: null, org: null, plan: null, cost: 0.5 }), plan(8, { plan: null, cost: 1 }), plan(8)];
  const found = seats(rows, [{ planKey: "none", usdMonth: 99 }], [[7, "occasional"], [8, "daily"]]);
  expect(found.unlabelled).toEqual({ people: 2, apiCost: 4.5, stages: { ...NONE, occasional: 1, daily: 1 } });
  expect(found.plans.map((p) => p.planKey)).toEqual(["claude:team_premium"]);
});

test("a plan and an organisation named __proto__ are ordinary names", () => {
  const rows = [plan(7, { plan: "__proto__", org: "__proto__" }), plan(8, { plan: "__proto__", org: "__proto__" }), plan(8, { org: "__proto__" })];
  const found = seats(rows, [{ planKey: "claude:__proto__", usdMonth: 10 }], [[7, "daily"], [8, "daily"]]);
  expect(found.plans.map((p) => [p.planKey, p.seats, p.seatCost])).toEqual([["claude:__proto__", 2, 20], ["claude:team_premium", 1, null]]);
  expect(memberPlans([plan(7, { agent: "__proto__", plan: "__proto__" })]).get(7)).toEqual(["__proto__:__proto__"]);
});

test("a member's plans in the window: each plan once, most tokens first, without the usage that names no plan", () => {
  const rows = [
    plan(7, { tokens: 10 }),
    plan(7, { org: "Beta", tokens: 20 }),
    plan(7, { plan: "max_5x", kind: "personal", org: null, tokens: 25 }),
    plan(7, { plan: null, tokens: 9000 }),
    plan(8, { plan: "pro", tokens: 0 }),
    plan(9, { plan: null }),
  ];
  const plans = memberPlans(rows);
  expect(plans.get(7)).toEqual(["claude:team_premium", "claude:max_5x"]);
  expect(plans.get(8)).toBeUndefined();
  expect(plans.get(9)).toBeUndefined();
});
