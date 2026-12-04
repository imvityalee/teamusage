import { COMPANY_KINDS } from "@teamusage/shared";
import type { Db } from "./db.js";
import type { ScoreAccounts } from "./hosted-teams.js";
import { COMPANY_BOUNDS, readWithin, type CompanyBounds } from "./stats-bounds.js";

/** The first and the last date of a range, both inside it. */
export type DateRange = { from: string; to: string };

/**
 * One member's tokens on one day. `scoreTokens` is what the score counts: input, output and cache writes, without
 * cache reads. `allTokens` holds the cache reads too. `unlabelledScoreTokens` is the input, output and cache writes of
 * the usage that carries no account, and `allScoreTokens` those of every account, whatever the score counts.
 */
export type MemberDayRow = {
  memberId: number;
  date: string;
  scoreTokens: number;
  allTokens: number;
  unlabelledScoreTokens: number;
  allScoreTokens: number;
};

const SCORE_TOKENS = "u.input + u.output + u.cache_create";
const KIND_PARAMS: Record<string, string> = Object.fromEntries(COMPANY_KINDS.map((kind, i) => [`kind${i}`, kind]));
const IS_COMPANY = `u.account_kind in (${Object.keys(KIND_PARAMS).map((name) => `@${name}`).join(", ")})`;

/** What a usage row adds to `scoreTokens`: with company accounts only, nothing unless its account is a company's. */
const SCORED: Record<ScoreAccounts, string> = {
  all: SCORE_TOKENS,
  company: `case when ${IS_COMPANY} then ${SCORE_TOKENS} else 0 end`,
};

/**
 * The tokens of team `teamId` per member and day of `range`, summed over machines, agents, models and accounts; a day
 * without usage has no row. `accounts` decides only `scoreTokens`. Reads `usage_by_day` as one covering range of the
 * team's dates. Throws `StatsTooLargeError` when there are more rows than `bounds.memberDays`.
 */
export function memberDayRows(db: Db, teamId: number, range: DateRange, accounts: ScoreAccounts, bounds: CompanyBounds = COMPANY_BOUNDS): MemberDayRow[] {
  const statement = db.prepare(
    `select u.member_id as memberId, u.date as date, total(${SCORED[accounts]}) as scoreTokens, total(u.total) as allTokens,
       total(case when u.account_kind is null then ${SCORE_TOKENS} else 0 end) as unlabelledScoreTokens,
       total(${SCORE_TOKENS}) as allScoreTokens
     from usage u indexed by usage_by_day
     where u.team_id = @teamId and u.date between @from and @to
     group by u.member_id, u.date
     limit @limit`,
  );
  const kinds = accounts === "company" ? KIND_PARAMS : {};
  return readWithin(bounds.memberDays, (limit) => statement.all({ teamId, ...range, ...kinds, limit }) as MemberDayRow[]);
}
