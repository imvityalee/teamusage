import type { AccountLabel, UsageRecord } from "@teamusage/shared";
import Database from "better-sqlite3";
import { openDb, type Db } from "./db.js";
import { migrate } from "./migrate.js";
import { forTeam } from "./team-data.js";
import { createTeam } from "./teams.js";

/** A window of 28 days, and the days just outside it. */
export const WINDOW = { from: "2026-11-06", to: "2026-12-03" };
export const DAY_BEFORE = "2026-11-05";
export const DAY_AFTER = "2026-12-04";
export const MID_DAY = "2026-11-20";

/** When every member of the world joined. */
export const JOINED_AT = "2026-10-01T08:00:00.000Z";

export type Person = { memberId: number; machineId: string };

const machineIdOf = (n: number) => n.toString(16).padStart(32, "0");

/** Registers machine number `n` for the person with that name in `team`; the same name again is the same member. */
export function addMachine(db: Db, team: number, name: string, n: number): Person {
  const machineId = machineIdOf(n);
  const email = `${name.toLowerCase()}@example.com`;
  const { memberId } = forTeam(db, team, { clock: () => JOINED_AT }).registerMachine({ name, email, machineId, machineLabel: `machine-${n}` });
  return { memberId, machineId };
}

/** The four token counts of one usage row, each with digits of its own so that a sum shows which of them it holds. */
export type Counts = { input: number; output: number; cacheCreate: number; cacheRead: number };
export const COUNTS: Counts = { input: 1000, output: 200, cacheCreate: 30, cacheRead: 4 };
/** Input, output and cache writes of `COUNTS`, and all four. */
export const SCORE = 1230;
export const ALL = 1234;

/** One usage record of `counts`, under `account` when one is given. */
export function usage(date: string, over: Partial<UsageRecord> & { counts?: Counts; account?: AccountLabel } = {}): UsageRecord {
  const { counts = COUNTS, ...rest } = over;
  const total = counts.input + counts.output + counts.cacheCreate + counts.cacheRead;
  return { date, agent: "claude", model: "opus", ...counts, total, costUsd: 0.5, unpriced: false, ...rest };
}

export const store = (db: Db, team: number, who: Person, records: UsageRecord[]) => forTeam(db, team).upsertUsage(who, records);

export type Work = { sessions: number; edits: number; added: number; existing: number; removed: number };
export const WORK: Work = { sessions: 1, edits: 20, added: 300, existing: 100, removed: 4000 };

/**
 * Stores one row of work counts with SQL of schema 9, as a sync will: the product has no function that stores them
 * yet. A missing part of the account is the empty string.
 */
export function addWork(db: Db, team: number, who: Person, date: string, over: Partial<Work> & { org?: string; plan?: string } = {}): void {
  db.prepare(
    `insert into activity (team_id, member_id, machine_id, date, agent, account_kind, account_org, account_plan, sessions, edits, lines_added, lines_added_existing, lines_removed)
     values (@team, @memberId, @machineId, @date, 'claude', 'team', @org, @plan, @sessions, @edits, @added, @existing, @removed)`,
  ).run({ team, ...who, date, org: "Acme", plan: "team_premium", ...WORK, ...over });
}

/**
 * Two teams. `B` is the one a test asks about: its id is 2 and its members are 3 (Bea, two machines) and 4 (Bob), so
 * no member id of `B` is a team id. `A` holds Ann and Abe, who are there to be left out.
 */
export function twoTeams(): { db: Db; A: number; B: number; ann: Person; abe: Person; bea: Person; beaDesk: Person; bob: Person } {
  const db = openDb(":memory:");
  const A = createTeam(db, "Aurora");
  const B = createTeam(db, "Borealis");
  const ann = addMachine(db, A, "Ann", 11);
  const abe = addMachine(db, A, "Abe", 12);
  const bea = addMachine(db, B, "Bea", 13);
  const bob = addMachine(db, B, "Bob", 14);
  const beaDesk = addMachine(db, B, "Bea", 15);
  return { db, A, B, ann, abe, bea, beaDesk, bob };
}

/** Each statement `read` runs on `table` in an empty team, as SQLite ran it, with the plan SQLite chose for it. */
export function statementsOn(table: string, read: (db: Db, team: number) => void): { sql: string; plan: string }[] {
  const seen: string[] = [];
  const db = new Database(":memory:", { verbose: (sql) => seen.push(String(sql)) });
  migrate(db);
  const team = createTeam(db, "Traced");
  seen.length = 0;
  read(db, team);
  return seen
    .filter((sql) => new RegExp(`from ${table}\\b`).test(sql))
    .map((sql) => ({ sql, plan: (db.prepare(`explain query plan ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join(" | ") }));
}

/** The number a statement asks SQLite to stop at. */
export const limitOf = (sql: string) => Number(/\blimit ([\d.]+)\s*$/.exec(sql)?.[1]);
