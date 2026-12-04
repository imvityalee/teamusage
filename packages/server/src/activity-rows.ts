import type { Db } from "./db.js";
import type { DateRange } from "./company-rows.js";
import { COMPANY_BOUNDS, COMPANY_TOO_LARGE, readWithin, type CompanyBounds } from "./stats-bounds.js";

/** One member's work counts on one day. `linesAddedExisting` is the part of `linesAdded` that went into files that were there already. */
export type WorkDayRow = {
  memberId: number;
  date: string;
  sessions: number;
  edits: number;
  linesAdded: number;
  linesAddedExisting: number;
  linesRemoved: number;
};

/**
 * The work counts of team `teamId` per member and day of `range`, summed over machines, agents and accounts; a day
 * without work counts has no row. Reads `activity_by_day` as one covering range of the team's dates, in its order.
 * Throws `StatsTooLargeError` when there are more rows than `bounds.workDays`.
 */
export function workDayRows(db: Db, teamId: number, range: DateRange, bounds: CompanyBounds = COMPANY_BOUNDS): WorkDayRow[] {
  const statement = db.prepare(
    `select a.member_id as memberId, a.date as date, total(a.sessions) as sessions, total(a.edits) as edits,
       total(a.lines_added) as linesAdded, total(a.lines_added_existing) as linesAddedExisting,
       total(a.lines_removed) as linesRemoved
     from activity a indexed by activity_by_day
     where a.team_id = @teamId and a.date between @from and @to
     group by a.date, a.member_id
     limit @limit`,
  );
  return readWithin(bounds.workDays, (limit) => statement.all({ teamId, ...range, limit }) as WorkDayRow[], COMPANY_TOO_LARGE);
}
