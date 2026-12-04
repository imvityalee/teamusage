import { addDays } from "@teamusage/shared";
import { existsSync } from "node:fs";
import { openDb, writing, type Db } from "../src/db.js";
import { createTeam } from "../src/teams.js";
import { seedLargeTeam } from "./seed.js";

/** The day the company view's bench data ends on, and how the two teams are sized. */
export const TODAY = "2026-12-03";
/** Six months: 2026-06-01 to `TODAY`. */
export const SEED_DAYS = 186;
export const LARGE = { members: 200, days: SEED_DAYS, today: TODAY };
const SMALL = { members: 5, days: 30, today: TODAY };

/** One row of work counts for every machine of team `teamId` on each of the `days` dates ending at `today`; returns the rows stored. */
export function seedWorkCounts(db: Db, teamId: number, o: { days: number; today: string }): number {
  const machines = db.prepare("select id, member_id as memberId from machines where team_id = ? order by id").all(teamId) as { id: string; memberId: number }[];
  const insert = db.prepare(
    `insert into activity (team_id, member_id, machine_id, date, agent, account_kind, account_org, account_plan, sessions, edits, lines_added, lines_added_existing, lines_removed)
     values (?, ?, ?, ?, 'claude', 'team', 'Bench', 'team_premium', ?, ?, ?, ?, ?)`,
  );
  return writing(db, () => {
    let rows = 0;
    machines.forEach((machine, m) => {
      for (let d = 0; d < o.days; d++) {
        const edits = 10 + ((m + d) % 40);
        insert.run(teamId, machine.memberId, machine.id, addDays(o.today, -d), 1 + (d % 4), edits, edits * 12, edits * 7, edits * 3);
        rows++;
      }
    });
    return rows;
  });
}

/**
 * Opens the company view's bench database at `path`, filling it when the file is new: a small team first (5 members,
 * 30 days), then the large one (200 members on 240 machines, `SEED_DAYS` days of usage ending `TODAY`), each with work
 * counts for the same machines and days. The data is the same on every build. Returns the large team's id.
 */
export function openCompanyBench(path: string): { db: Db; team: number; built: boolean } {
  const built = !existsSync(path);
  const db = openDb(path);
  if (!built) return { db, team: (db.prepare("select id from teams where name = 'Large'").get() as { id: number }).id, built };
  const small = createTeam(db, "Small");
  seedLargeTeam(db, small, SMALL);
  seedWorkCounts(db, small, SMALL);
  const team = createTeam(db, "Large");
  seedLargeTeam(db, team, LARGE);
  seedWorkCounts(db, team, LARGE);
  return { db, team, built };
}
