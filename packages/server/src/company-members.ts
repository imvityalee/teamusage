import type { Db } from "./db.js";

/**
 * A member as the company view needs them. `joinedAt` is when the member was registered and `lastSyncAt` the latest
 * sync of any of their machines, both ISO times. `sentWorkCounts` says whether the team holds any work counts of
 * theirs, on any day: a member whose client sends none is not a member who did no work.
 */
export type CompanyMember = {
  id: number;
  name: string;
  email: string;
  groupId: number | null;
  joinedAt: string;
  lastSyncAt: string | null;
  sentWorkCounts: boolean;
};

/**
 * Every member of team `teamId`, by name then id, in one statement. The members who sent work counts are found in one
 * pass over the team's `activity_by_day` entries, not one pass a member.
 */
export function companyMembers(db: Db, teamId: number): CompanyMember[] {
  const rows = db
    .prepare(
      `select m.id as id, m.name as name, m.email as email, m.group_id as groupId, m.created_at as joinedAt,
         (select max(x.last_sync_at) from machines x where x.team_id = m.team_id and x.member_id = m.id) as lastSyncAt,
         m.id in (select a.member_id from activity a indexed by activity_by_day where a.team_id = @teamId) as sentWorkCounts
       from members m
       where m.team_id = @teamId
       order by m.name, m.id`,
    )
    .all({ teamId }) as (Omit<CompanyMember, "sentWorkCounts"> & { sentWorkCounts: number })[];
  return rows.map((row) => ({ ...row, sentWorkCounts: row.sentWorkCounts === 1 }));
}
