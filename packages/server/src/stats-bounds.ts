/** The most one stats request reads: groups of each pass over `usage`, and different agents and models in its answer. */
export type StatsBounds = { memberGroups: number; dayGroups: number; agents: number; models: number };
export const STATS_BOUNDS: StatsBounds = { memberGroups: 30_000, dayGroups: 60_000, agents: 50, models: 2_000 };

/**
 * The most one read of the company view returns: days of members with usage in the six months read (120,000 is about
 * 650 members with usage on every day), days of members with work counts in the window, and the groups of the two
 * passes it shares with the statistics (by day for the window's tokens, by member and account for the plans).
 */
export type CompanyBounds = { memberDays: number; workDays: number; windowGroups: number; memberPlans: number };
export const COMPANY_BOUNDS: CompanyBounds = {
  memberDays: 120_000,
  workDays: 120_000,
  windowGroups: STATS_BOUNDS.dayGroups,
  memberPlans: STATS_BOUNDS.memberGroups,
};

export const STATS_TOO_LARGE = "this team's usage has too many different agents, models or accounts to show";
/** What a team hears when it has more days of members than the company view reads. */
export const COMPANY_TOO_LARGE = "this team is too large for the company view";

/** The usage in scope has more groups or names than one answer may hold; the message says which of the two texts applies. */
export class StatsTooLargeError extends Error {
  constructor(message: string = STATS_TOO_LARGE) {
    super(message);
  }
}

/**
 * The rows of a pass read with `read(bound + 1)`, which asks SQLite for at most that many rows; throws
 * `StatsTooLargeError` with `tooLarge` as its message when the pass returned more than `bound`.
 */
export function readWithin<T>(bound: number, read: (limit: number) => T[], tooLarge: string = STATS_TOO_LARGE): T[] {
  const rows = read(bound + 1);
  if (rows.length > bound) throw new StatsTooLargeError(tooLarge);
  return rows;
}

/** Throws `StatsTooLargeError` when `rows` hold more different agents, or agent-and-model pairs, than `bounds` allow. */
export function checkNames(rows: { agent: string; model: string }[], bounds: StatsBounds): void {
  const agents = new Set(rows.map((r) => r.agent));
  const models = new Set(rows.map((r) => JSON.stringify([r.agent, r.model])));
  if (agents.size > bounds.agents || models.size > bounds.models) throw new StatsTooLargeError();
}
