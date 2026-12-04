import { SCORE_TOKENS, type DateRange } from "./company-rows.js";
import type { Db } from "./db.js";
import { COMPANY_BOUNDS, readWithin, type CompanyBounds } from "./stats-bounds.js";
import type { MemberRow } from "./stats-rows.js";

/**
 * One account of a member in a range: the agent, the account's kind, organisation and plan (each null when the usage
 * carries none; an organisation named with the empty string stays the empty string), and all its tokens.
 */
export type MemberPlanRow = Omit<MemberRow, "cost">;
/** An account in the window, with the part of its tokens the score counts when it counts every account. */
export type WindowPlanRow = MemberPlanRow & { scoreTokens: number };
/** An account in the seats' month, with its usage at API prices. */
export type SeatPlanRow = MemberPlanRow & { cost: number };

/** The two ranges the plans are read for: the score's window and the seats' month. They may overlap or lie apart. */
export type PlanRanges = { window: DateRange; month: DateRange };

/** One account over both ranges, as the statement returns it. */
type BothRangesRow = Omit<MemberPlanRow, "tokens"> & {
  inWindow: number;
  windowTokens: number;
  windowScoreTokens: number;
  inMonth: number;
  monthTokens: number;
  monthCost: number;
};

const IN_WINDOW = "u.date between @windowFrom and @windowTo";
const IN_MONTH = "u.date between @monthFrom and @monthTo";
const totalWhen = (condition: string, value: string) => `total(case when ${condition} then ${value} else 0 end)`;
const earlier = (a: string, b: string) => (a < b ? a : b);
const later = (a: string, b: string) => (a > b ? a : b);

/**
 * The accounts and plans each member of team `teamId` used in the window and in the month, read together: one covering
 * range of `usage_by_day` from the earlier first day to the later last day, so the cost follows those days and not
 * everything the team keeps. A day adds to the range it lies in, to both, or to neither; an account is a row of a
 * range when it has usage there. Throws `StatsTooLargeError` when the days read hold more accounts than
 * `bounds.memberPlans`.
 */
export function memberPlanRows(db: Db, teamId: number, ranges: PlanRanges, bounds: CompanyBounds = COMPANY_BOUNDS): { window: WindowPlanRow[]; month: SeatPlanRow[] } {
  const { window, month } = ranges;
  const statement = db.prepare(
    `select u.member_id as memberId, u.agent as agent, u.account_kind as kind, u.account_org as org, u.account_plan as plan,
       max(${IN_WINDOW}) as inWindow, ${totalWhen(IN_WINDOW, "u.total")} as windowTokens, ${totalWhen(IN_WINDOW, SCORE_TOKENS)} as windowScoreTokens,
       max(${IN_MONTH}) as inMonth, ${totalWhen(IN_MONTH, "u.total")} as monthTokens, ${totalWhen(IN_MONTH, "u.cost_usd")} as monthCost
     from usage u indexed by usage_by_day
     where u.team_id = @teamId and u.date between @from and @to
     group by u.member_id, u.agent, u.account_kind, u.account_org, u.account_plan
     limit @limit`,
  );
  const params = {
    teamId,
    from: earlier(window.from, month.from),
    to: later(window.to, month.to),
    windowFrom: window.from,
    windowTo: window.to,
    monthFrom: month.from,
    monthTo: month.to,
  };
  const rows = readWithin(bounds.memberPlans, (limit) => statement.all({ ...params, limit }) as BothRangesRow[]);
  const account = ({ memberId, agent, kind, org, plan }: BothRangesRow) => ({ memberId, agent, kind, org, plan });
  return {
    window: rows.filter((row) => row.inWindow === 1).map((row) => ({ ...account(row), tokens: row.windowTokens, scoreTokens: row.windowScoreTokens })),
    month: rows.filter((row) => row.inMonth === 1).map((row) => ({ ...account(row), tokens: row.monthTokens, cost: row.monthCost })),
  };
}
