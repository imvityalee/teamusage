import { COMPANY_KINDS } from "@teamusage/shared";
import { datesOf } from "./company-math.js";
import type { Db } from "./db.js";
import type { ScoreAccounts } from "./hosted-teams.js";
import { COMPANY_BOUNDS, COMPANY_TOO_LARGE, readWithin, type CompanyBounds } from "./stats-bounds.js";

/** The first and the last date of a range, both inside it. */
export type DateRange = { from: string; to: string };

/**
 * One member's tokens on one day. `scoreTokens` is what the score counts: input, output and cache writes, without
 * cache reads. `allTokens` holds the cache reads too.
 */
export type MemberDayRow = { memberId: number; date: string; scoreTokens: number; allTokens: number };

/** What the score counts of a row of `usage u`, in SQL. */
export const SCORE_TOKENS = "u.input + u.output + u.cache_create";
const KIND_PARAMS: Record<string, string> = Object.fromEntries(COMPANY_KINDS.map((kind, i) => [`kind${i}`, kind]));
const IS_COMPANY = `u.account_kind in (${Object.keys(KIND_PARAMS).map((name) => `@${name}`).join(", ")})`;

/** What a usage row adds to `scoreTokens`: with company accounts only, nothing unless its account is a company's. */
const SCORED: Record<ScoreAccounts, string> = {
  all: SCORE_TOKENS,
  company: `case when ${IS_COMPANY} then ${SCORE_TOKENS} else 0 end`,
};

/**
 * The tokens of team `teamId` per member and day of `range`, summed over machines, agents, models and accounts; a day
 * without usage has no row. `accounts` decides only `scoreTokens`.
 *
 * `usage_by_day` holds a day's rows by agent and model, not by member, so the members of a day have to be sorted.
 * Each day is therefore read by a statement of its own, as one covering range of the index, asked for the member days
 * the bound still allows and one more: nothing larger than one day is ever sorted, and the day that passes
 * `bounds.memberDays` is the last one read. Throws `StatsTooLargeError` then.
 */
export function memberDayRows(db: Db, teamId: number, range: DateRange, accounts: ScoreAccounts, bounds: CompanyBounds = COMPANY_BOUNDS): MemberDayRow[] {
  const statement = db.prepare(
    `select u.member_id as memberId, u.date as date, total(${SCORED[accounts]}) as scoreTokens, total(u.total) as allTokens
     from usage u indexed by usage_by_day
     where u.team_id = @teamId and u.date = @date
     group by u.member_id
     limit @limit`,
  );
  const kinds = accounts === "company" ? KIND_PARAMS : {};
  const rows: MemberDayRow[] = [];
  for (const date of datesOf(range)) {
    const allowed = bounds.memberDays - rows.length;
    rows.push(...readWithin(allowed, (limit) => statement.all({ teamId, date, ...kinds, limit }) as MemberDayRow[], COMPANY_TOO_LARGE));
  }
  return rows;
}
