import { planKey, type CompanySeats, type MemberStage, type SeatPlan } from "@teamusage/shared";
import { addMonths, monthOf, sum } from "./company-math.js";
import { countStages } from "./company-scores.js";
import type { MemberPlanRow, SeatPlanRow } from "./company-plan-rows.js";
import type { SeatPrice } from "./seat-prices.js";

/** The key of the usage that names no plan. */
const NO_PLAN = planKey("", null);

/** The month the seats are counted for: the last full calendar month before the month of `to`. */
export const seatMonth = (to: string): string => addMonths(monthOf(to), -1);

/** The rows with usage by plan key. Plan names are data: a Map keeps a name such as `__proto__` an ordinary key. */
function usedByPlan<Row extends MemberPlanRow>(rows: readonly Row[]): Map<string, Row[]> {
  const byPlan = new Map<string, Row[]>();
  for (const row of rows) {
    if (row.tokens <= 0) continue;
    const key = planKey(row.agent, row.plan);
    const planRows = byPlan.get(key) ?? [];
    planRows.push(row);
    byPlan.set(key, planRows);
  }
  return byPlan;
}

const peopleOf = (rows: readonly MemberPlanRow[]): number[] => [...new Set(rows.map((row) => row.memberId))];

/**
 * The seats of `month` from its rows, one row for each member, account and plan: a row with usage is a seat of its
 * plan. `prices` are what the team typed; `stages` is each member's stage now, counted once a plan for a person
 * however many accounts they have on it. The usage that names no plan is a line of its own without seats.
 */
export function seatsOf(month: string, rows: readonly SeatPlanRow[], prices: readonly SeatPrice[], stages: ReadonlyMap<number, MemberStage>): CompanySeats {
  const priceOf = new Map(prices.map((price) => [price.planKey, price.usdMonth]));
  const stagesOf = (planRows: readonly SeatPlanRow[]) => countStages(peopleOf(planRows).flatMap((memberId) => stages.get(memberId) ?? []));
  const apiCostOf = (planRows: readonly SeatPlanRow[]) => sum(planRows.map((row) => row.cost));
  const byPlan = usedByPlan(rows);
  const unlabelled = byPlan.get(NO_PLAN);
  const named = [...byPlan].filter(([key]) => key !== NO_PLAN);
  const plans = named.map(([key, planRows]): SeatPlan => {
    const usdMonth = priceOf.get(key) ?? null;
    const seats = planRows.length;
    return { planKey: key, seats, priceSet: usdMonth !== null, usdMonth, seatCost: usdMonth === null ? null : seats * usdMonth, apiCost: apiCostOf(planRows), stages: stagesOf(planRows) };
  });
  return {
    month,
    plans: plans.sort((a, b) => b.seats - a.seats || (a.planKey < b.planKey ? -1 : 1)),
    unlabelled: unlabelled === undefined ? null : { people: peopleOf(unlabelled).length, apiCost: apiCostOf(unlabelled), stages: stagesOf(unlabelled) },
  };
}

/** Each member's plans among `rows`, as plan keys, most tokens first; usage that names no plan is not a plan. */
export function memberPlans(rows: readonly MemberPlanRow[]): Map<number, string[]> {
  const tokens = new Map<number, Map<string, number>>();
  for (const [key, planRows] of usedByPlan(rows)) {
    if (key === NO_PLAN) continue;
    for (const row of planRows) {
      const ofMember = tokens.get(row.memberId) ?? new Map<string, number>();
      ofMember.set(key, (ofMember.get(key) ?? 0) + row.tokens);
      tokens.set(row.memberId, ofMember);
    }
  }
  return new Map([...tokens].map(([memberId, ofMember]) => [memberId, [...ofMember].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([key]) => key)]));
}
