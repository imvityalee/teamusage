import type { MachineClient } from "@teamusage/shared";
import type { DateRange } from "./company-rows.js";
import type { Db } from "./db.js";

/**
 * A member as the company view needs them. `joinedAt` is when the member was registered and `lastSyncAt` the latest
 * sync of any of their machines, both ISO times. `sentWorkCounts` says whether the team holds any work counts of
 * theirs in the days read: a member whose client sends none is not a member who did no work.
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
 * pass over the team's `activity_by_day` entries of `sentIn`, not one pass a member and not the whole of what is kept:
 * a member who sent nothing in those days reads as not having sent yet.
 */
export function companyMembers(db: Db, teamId: number, sentIn: DateRange): CompanyMember[] {
  const rows = db
    .prepare(
      `select m.id as id, m.name as name, m.email as email, m.group_id as groupId, m.created_at as joinedAt,
         (select max(x.last_sync_at) from machines x where x.team_id = m.team_id and x.member_id = m.id) as lastSyncAt,
         m.id in (
           select a.member_id from activity a indexed by activity_by_day
           where a.team_id = @teamId and a.date between @from and @to
         ) as sentWorkCounts
       from members m
       where m.team_id = @teamId
       order by m.name, m.id`,
    )
    .all({ teamId, ...sentIn }) as (Omit<CompanyMember, "sentWorkCounts"> & { sentWorkCounts: number })[];
  return rows.map((row) => ({ ...row, sentWorkCounts: row.sentWorkCounts === 1 }));
}

/**
 * The client of every machine of team `teamId` that has synced, by member and latest sync first, in one statement
 * over the team's machines. A machine that never synced has no client to name.
 */
export function machineClients(db: Db, teamId: number): MachineClient[] {
  return db
    .prepare(
      `select member_id as memberId, client_version as version, last_sync_at as lastSyncAt
       from machines
       where team_id = ? and last_sync_at is not null
       order by member_id, last_sync_at desc, id`,
    )
    .all(teamId) as MachineClient[];
}
