import { addDays } from "@teamusage/shared";
import { existsSync } from "node:fs";
import { openDb, writing, type Db } from "../src/db.js";
import { USAGE_DAYS_KEPT } from "../src/team-retention.js";
import { createTeam } from "../src/teams.js";
import { seedLargeTeam } from "./seed.js";

/** The day the company view's bench data ends on, and how the two teams are sized. */
export const TODAY = "2026-12-03";
/** Everything a hosted team keeps: the two years of the retention, ending on `TODAY`. */
export const SEED_DAYS = USAGE_DAYS_KEPT;
/** The large team's rows: two of usage and one of work counts for each of its 240 machines on each day. */
export const LARGE_ROWS = { usage: 240 * 2 * SEED_DAYS, activity: 240 * SEED_DAYS };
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

/** The large team of a database built earlier; throws when the file was filled by another version of this seed. */
function largeTeamOf(db: Db, path: string): number {
  const team = (db.prepare("select id from teams where name = 'Large'").get() as { id: number }).id;
  const oldest = (db.prepare("select min(date) as date from usage where team_id = ?").get(team) as { date: string | null }).date;
  if (oldest !== addDays(TODAY, -(SEED_DAYS - 1))) throw new Error(`${path} does not hold ${SEED_DAYS} days ending ${TODAY}: delete the file and run the bench again to rebuild it`);
  return team;
}

/**
 * Opens the company view's bench database at `path`, filling it when the file is new: a small team first (5 members,
 * 30 days), then the large one (200 members on 240 machines, `SEED_DAYS` days of usage ending `TODAY`), each with work
 * counts for the same machines and days. The data is the same on every build. Returns the large team's id.
 *
 * To rebuild the file (after a change to the seed or to the schema), delete it and run a company bench with
 * `COMPANY_BENCH_DB` set to its path: the first run fills it, the later ones read it.
 */
export function openCompanyBench(path: string): { db: Db; team: number; built: boolean } {
  const built = !existsSync(path);
  const db = openDb(path);
  if (!built) return { db, team: largeTeamOf(db, path), built };
  const small = createTeam(db, "Small");
  seedLargeTeam(db, small, SMALL);
  seedWorkCounts(db, small, SMALL);
  const team = createTeam(db, "Large");
  seedLargeTeam(db, team, LARGE);
  seedWorkCounts(db, team, LARGE);
  return { db, team, built };
}
