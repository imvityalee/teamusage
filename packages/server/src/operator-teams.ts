import type { Db } from "./db.js";

/** A team as the operator's list shows it: counts and dates, never a usage number, an email, a name of a member or a code. */
export type OperatorTeam = {
  /** The team's public id. */
  id: string;
  name: string;
  createdAt: string;
  /** The owner's GitHub login. */
  owner: string | null;
  members: number;
  machines: number;
  /** The team's counter, not a count of `usage`. */
  usageRows: number;
  lastSyncAt: string | null;
};

/** The statement behind `allTeams`, exported so that a test can read its query plan. */
export const ALL_TEAMS_SQL = `select t.public_id as id, t.name, t.created_at as createdAt, u.login as owner,
  (select count(*) from members m where m.team_id = t.id) as members,
  (select count(*) from machines x where x.team_id = t.id) as machines,
  coalesce((select c.rows from usage_counts c where c.team_id = t.id), 0) as usageRows,
  (select max(x.last_sync_at) from machines x where x.team_id = t.id) as lastSyncAt
from teams t
left join team_roles r on r.team_id = t.id and r.role = 'owner'
left join users u on u.id = r.user_id
order by t.created_at desc, t.id desc`;

/** Every team of the server, newest first, with what it holds. Reads no usage row. */
export function allTeams(db: Db): OperatorTeam[] {
  return db.prepare(ALL_TEAMS_SQL).all() as OperatorTeam[];
}
