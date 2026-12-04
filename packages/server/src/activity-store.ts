import { accountParts, NO_ACCOUNT_PART, type AccountLabel, type ActivityRecord } from "@teamusage/shared";
import type { Db } from "./db.js";

/** The three columns of an account in `activity`: a part the label does not have is `NO_ACCOUNT_PART` there. */
type AccountColumns = { accountKind: string; accountOrg: string; accountPlan: string };

/** A label as its columns, by the mapping the work counts share (`accountParts`), and the columns read back as a label. */
const accountColumns = {
  of: (account: AccountLabel): AccountColumns => {
    const [accountKind, accountOrg, accountPlan] = accountParts(account);
    return { accountKind, accountOrg, accountPlan };
  },
  label: ({ accountKind, accountOrg, accountPlan }: AccountColumns): AccountLabel => ({
    kind: accountKind as AccountLabel["kind"],
    ...(accountOrg === NO_ACCOUNT_PART ? {} : { org: accountOrg }),
    ...(accountPlan === NO_ACCOUNT_PART ? {} : { plan: accountPlan as AccountLabel["plan"] }),
  }),
};

/**
 * Stores the work counts one sync of machine `who` of team `teamId` sent. For each day the records name, the
 * machine's rows of that day are deleted and the records inserted: never an upsert on the key, which holds the plan,
 * so that a day first sent without a plan and later with one is one row. A day the records do not name is left as it
 * is, whatever usage the sync sent for it. `records` hold a day's account once (`validateActivity`).
 * Runs only inside the sync's transaction, and throws outside one.
 */
export function replaceActivityDays(db: Db, teamId: number, who: { memberId: number; machineId: string }, records: ActivityRecord[]): void {
  if (!db.inTransaction) throw new Error("work counts are written inside the sync's transaction");
  const dropDay = db.prepare("delete from activity where team_id = ? and machine_id = ? and date = ?");
  for (const date of new Set(records.map((r) => r.date))) dropDay.run(teamId, who.machineId, date);
  const insert = db.prepare(
    `insert into activity (team_id, member_id, machine_id, date, agent, account_kind, account_org, account_plan, sessions, edits, lines_added, lines_added_existing, lines_removed)
     values (@teamId, @memberId, @machineId, @date, @agent, @accountKind, @accountOrg, @accountPlan, @sessions, @edits, @linesAdded, @linesAddedExisting, @linesRemoved)`,
  );
  for (const { account, ...counts } of records) insert.run({ teamId, ...who, ...counts, ...accountColumns.of(account) });
}

/** The work counts machine `machineId` of team `teamId` holds, by day, agent and account. */
export function storedActivity(db: Db, teamId: number, machineId: string): ActivityRecord[] {
  const rows = db
    .prepare(
      `select date, agent, account_kind as accountKind, account_org as accountOrg, account_plan as accountPlan,
         sessions, edits, lines_added as linesAdded, lines_added_existing as linesAddedExisting, lines_removed as linesRemoved
       from activity where team_id = ? and machine_id = ? order by date, agent, account_kind, account_org, account_plan`,
    )
    .all(teamId, machineId) as (AccountColumns & Omit<ActivityRecord, "account">)[];
  return rows.map(({ accountKind, accountOrg, accountPlan, date, agent, ...counts }) => ({
    date, agent, account: accountColumns.label({ accountKind, accountOrg, accountPlan }), ...counts,
  }));
}

/** Drops up to `most` of team `teamId`'s work counts dated before `oldest`, the oldest days first; returns how many. */
export function dropActivityBefore(db: Db, teamId: number, oldest: string, most: number): number {
  if (!db.inTransaction) throw new Error("work counts are dropped inside a transaction");
  return db
    .prepare("delete from activity where rowid in (select rowid from activity where team_id = ? and date < ? order by date limit ?)")
    .run(teamId, oldest, most).changes;
}
