import type { Db } from "./db.js";
import type { DateRange } from "./company-rows.js";
import { COMPANY_BOUNDS, readWithin, type CompanyBounds } from "./stats-bounds.js";
import { usageFilter } from "./stats-filter.js";
import { dayRows, memberRows, type MemberRow, type Scope } from "./stats-rows.js";

const EVERYTHING = usageFilter([], [], [], []);
const wholeTeam = (teamId: number, range: DateRange): Scope => ({ teamId, from: range.from, to: range.to, memberId: null });

/** One agent's model in a range: each of the four token types, and `total`, the four summed. */
export type ModelTokensRow = { agent: string; model: string; input: number; output: number; cacheCreate: number; cacheRead: number; total: number };

/**
 * The tokens of team `teamId` in `range` per agent and model. Reads the by-day pass of the statistics (`dayRows`) and
 * adds its days and accounts up. Throws `StatsTooLargeError` when that pass has more groups than `bounds.windowGroups`.
 */
export function modelTokenRows(db: Db, teamId: number, range: DateRange, bounds: CompanyBounds = COMPANY_BOUNDS): ModelTokensRow[] {
  const days = readWithin(bounds.windowGroups, (limit) => dayRows(db, wholeTeam(teamId, range), EVERYTHING, limit));
  // Agent and model names are data: a Map keeps a name such as `__proto__` an ordinary key.
  const sums = new Map<string, ModelTokensRow>();
  for (const day of days) {
    const key = JSON.stringify([day.agent, day.model]);
    const sum = sums.get(key) ?? { agent: day.agent, model: day.model, input: 0, output: 0, cacheCreate: 0, cacheRead: 0, total: 0 };
    sum.input += day.input;
    sum.output += day.output;
    sum.cacheCreate += day.cacheCreate;
    sum.cacheRead += day.cacheRead;
    sum.total += day.total;
    sums.set(key, sum);
  }
  return [...sums.values()];
}

/**
 * One account of a member in a range: the agent, the account's kind, organisation and plan (each null when the usage
 * carries none; an organisation named with the empty string stays the empty string), and all its tokens and its cost.
 */
export type MemberPlanRow = MemberRow;

/**
 * The accounts and plans each member of team `teamId` used in `range`: the by-member pass of the statistics
 * (`memberRows`), unfiltered. Throws `StatsTooLargeError` when it has more rows than `bounds.memberPlans`.
 */
export function memberPlanRows(db: Db, teamId: number, range: DateRange, bounds: CompanyBounds = COMPANY_BOUNDS): MemberPlanRow[] {
  return readWithin(bounds.memberPlans, (limit) => memberRows(db, wholeTeam(teamId, range), EVERYTHING, limit));
}
