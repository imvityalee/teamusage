import { expect, test } from "vitest";
import type { Db } from "../db.js";
import { runSteps, STEPS } from "../migrate.js";
import { companyView } from "./company-view.js";
import { hostedAt8, insertHostedTeam, selfHostedAt7, T } from "./earlier-version.fixture.js";

const MID_A = "a".repeat(32);
const MID_B = "b".repeat(32);

const count = (db: Db, table: string) => (db.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;

/** The upgraded hosted database with a second team B, whose member 9 has a machine; team A is team 1 with member 7. */
function upgradedWithTwoTeams(): { db: Db; B: number } {
  const db = hostedAt8();
  runSteps(db, STEPS);
  const B = insertHostedTeam(db, "Borealis", "admins");
  db.exec(`
    insert into members (id, team_id, email, name, created_at) values (9, ${B}, 'ivy@x.com', 'Ivy', '${T}');
    insert into machines (team_id, id, member_id, label, token_hash, created_at) values (${B}, '${MID_B}', 9, 'lap', '${"k".repeat(64)}', '${T}');
  `);
  return { db, B };
}

const insertActivity = (db: Db, team: number, member: number, machine: string, over: Record<string, unknown> = {}) =>
  db
    .prepare(
      `insert into activity (team_id, member_id, machine_id, date, agent, account_kind, account_org, account_plan, sessions, edits, lines_added, lines_added_existing, lines_removed)
       values (@team, @member, @machine, @date, @agent, @kind, @org, @plan, @sessions, @edits, @added, @existing, @removed)`,
    )
    .run({ team, member, machine, date: "2026-11-02", agent: "claude", kind: "team", org: "Acme", plan: "premium", sessions: 1, edits: 2, added: 3, existing: 1, removed: 4, ...over });

test("step 9 upgrades a version 8 database: no member in a group, the defaults of both settings, nothing in the new tables", () => {
  expect(STEPS[8]).toBe(companyView);
  const db = hostedAt8();
  const membersBefore = db.prepare("select id, team_id, email, name from members").all();
  runSteps(db, STEPS);
  expect(db.pragma("user_version", { simple: true })).toBe(9);
  expect(db.prepare("select id, team_id, email, name from members").all()).toEqual(membersBefore);
  expect(db.prepare("select group_id from members").all()).toEqual([{ group_id: null }]);
  expect(db.prepare("select stage_names, score_accounts from teams").all()).toEqual([{ stage_names: "admins", score_accounts: "all" }]);
  for (const table of ["groups", "seat_prices", "activity"]) expect(count(db, table)).toBe(0);
  expect(count(db, "usage")).toBe(1);
  expect(db.pragma("foreign_key_check")).toEqual([]);
});

// No test of an upgrade run twice: the runner skips a step by the database's version, so it could not fail for step 9.

test("a self-hosted database upgrades too, with the same defaults", () => {
  const db = selfHostedAt7();
  const membersBefore = db.prepare("select id, team_id from members").all();
  runSteps(db, STEPS);
  expect(db.prepare("select stage_names, score_accounts from teams").all()).toEqual([{ stage_names: "admins", score_accounts: "all" }]);
  expect(db.prepare("select id, team_id from members").all()).toEqual(membersBefore);
  expect(db.pragma("foreign_key_check")).toEqual([]);
  expect(db.pragma("user_version", { simple: true })).toBe(9);
});

test("deleting a team removes its groups, its prices and its work counts, and no other team's", () => {
  const { db, B } = upgradedWithTwoTeams();
  for (const team of [1, B]) {
    db.prepare("insert into groups (team_id, name, created_at) values (?, 'Dev', ?)").run(team, T);
    db.prepare("insert into seat_prices (team_id, plan_key, usd_month) values (?, 'claude:max', 100)").run(team);
  }
  insertActivity(db, 1, 7, MID_A);
  insertActivity(db, B, 9, MID_B);
  db.prepare("delete from teams where id = ?").run(B);
  for (const table of ["groups", "seat_prices", "activity"]) expect(db.prepare(`select team_id from ${table}`).all()).toEqual([{ team_id: 1 }]);
});

test("deleting a machine, or a member (through the machine's cascade), removes their work counts and no one else's", () => {
  const { db, B } = upgradedWithTwoTeams();
  insertActivity(db, 1, 7, MID_A);
  insertActivity(db, B, 9, MID_B);
  db.prepare("delete from machines where team_id = ? and id = ?").run(B, MID_B);
  expect(db.prepare("select team_id from activity").all()).toEqual([{ team_id: 1 }]);
  db.prepare("insert into machines (team_id, id, member_id, label, token_hash, created_at) values (?, ?, 9, 'lap', ?, ?)").run(B, MID_B, "k".repeat(64), T);
  insertActivity(db, B, 9, MID_B);
  db.prepare("delete from members where id = 9").run();
  expect(db.prepare("select team_id from activity").all()).toEqual([{ team_id: 1 }]);
  db.prepare("delete from members where id = 7").run();
  expect(count(db, "activity")).toBe(0);
});

test("deleting a group leaves its members without one, and members of other groups as they are", () => {
  const { db, B } = upgradedWithTwoTeams();
  const group = (team: number, name: string) => Number(db.prepare("insert into groups (team_id, name, created_at) values (?, ?, ?)").run(team, name, T).lastInsertRowid);
  const mine = group(1, "Dev");
  const theirs = group(B, "Dev");
  db.prepare("update members set group_id = ? where id = 7").run(mine);
  db.prepare("update members set group_id = ? where id = 9").run(theirs);
  db.prepare("delete from groups where id = ?").run(mine);
  expect(db.prepare("select id, group_id from members order by id").all()).toEqual([
    { id: 7, group_id: null },
    { id: 9, group_id: theirs },
  ]);
});

test("the settings and the counts refuse a value outside their rules", () => {
  const { db } = upgradedWithTwoTeams();
  expect(() => db.prepare("update teams set stage_names = 'everyone' where id = 1").run()).toThrow(/CHECK constraint failed/);
  expect(() => db.prepare("update teams set score_accounts = 'none' where id = 1").run()).toThrow(/CHECK constraint failed/);
  db.prepare("update teams set stage_names = 'members', score_accounts = 'company' where id = 1").run();
  for (const column of ["sessions", "edits", "lines_added", "lines_added_existing", "lines_removed"]) {
    const key = { sessions: "sessions", edits: "edits", lines_added: "added", lines_added_existing: "existing", lines_removed: "removed" }[column] as string;
    const over = { [key]: -1 };
    expect(() => insertActivity(db, 1, 7, MID_A, over), column).toThrow(/CHECK constraint failed/);
  }
  // The lines in existing files are a part of the lines added: one more is refused, as many is allowed.
  expect(() => insertActivity(db, 1, 7, MID_A, { added: 3, existing: 4 })).toThrow(/CHECK constraint failed/);
  expect(count(db, "activity")).toBe(0);
  insertActivity(db, 1, 7, MID_A, { added: 3, existing: 3 });
  expect(count(db, "activity")).toBe(1);
});

test("a group's headcount is 1 to 100000 or none, its name is held once in a team, and a team holds at most 50", () => {
  const { db, B } = upgradedWithTwoTeams();
  const add = (team: number, name: string, headcount: number | null = null, at: string | null = headcount === null ? null : T) =>
    db.prepare("insert into groups (team_id, name, headcount, headcount_at, created_at) values (?, ?, ?, ?, ?)").run(team, name, headcount, at, T);
  for (const bad of [0, -3, 100001]) expect(() => add(1, "X", bad)).toThrow(/CHECK constraint failed/);
  add(1, "Edge low", 1);
  add(1, "Edge high", 100000);
  add(1, "Dev");
  expect(() => add(1, "Dev")).toThrow(/UNIQUE constraint failed: groups\.team_id, groups\.name/);
  add(B, "Dev");
  expect(() => add(1, "Counted", 5, null)).toThrow(/CHECK constraint failed/);
  expect(() => add(1, "Dated", null, T)).toThrow(/CHECK constraint failed/);
  for (let i = 4; i <= 50; i++) add(1, `Group ${i}`);
  expect(() => add(1, "One too many")).toThrow(/at most 50 groups/);
  add(B, "Still room");
  expect(db.prepare("select count(*) as n from groups where team_id = 1").get()).toEqual({ n: 50 });
});

test("a day synced again is replaced by machine and day: a plan that appears later leaves one row, not two", () => {
  const { db } = upgradedWithTwoTeams();
  const sync = (plan: string, sessions: number) =>
    db.transaction(() => {
      db.prepare("delete from activity where team_id = 1 and machine_id = ? and date = '2026-11-02'").run(MID_A);
      insertActivity(db, 1, 7, MID_A, { plan, sessions });
    })();
  sync("", 3);
  sync("max", 5);
  expect(db.prepare("select account_plan, sessions from activity").all()).toEqual([{ account_plan: "max", sessions: 5 }]);
  expect(() => insertActivity(db, 1, 7, MID_A, { plan: "max" })).toThrow(/UNIQUE constraint failed/);
  insertActivity(db, 1, 7, MID_A, { plan: "max", org: "Other" });
  insertActivity(db, 1, 7, MID_A, { plan: "max", agent: "codex" });
  expect(count(db, "activity")).toBe(3);
});

test("a seat price is 0 to 100000 a month", () => {
  const { db } = upgradedWithTwoTeams();
  const price = (usd: number) => db.prepare("insert or ignore into seat_prices (team_id, plan_key, usd_month) values (1, ?, ?)").run(`p${usd}`, usd);
  price(0);
  price(100000);
  for (const bad of [-1, 100000.5]) expect(() => db.prepare("insert into seat_prices (team_id, plan_key, usd_month) values (1, 'x', ?)").run(bad)).toThrow(/CHECK constraint failed/);
  expect(count(db, "seat_prices")).toBe(2);
});

test("the work counts have one index besides their key: a team's days, then the member, then the five counts", () => {
  const { db } = upgradedWithTwoTeams();
  const indexes = db.prepare("select name from pragma_index_list('activity') order by name").all().map((r) => (r as { name: string }).name);
  expect(indexes).toEqual(["activity_by_day", "sqlite_autoindex_activity_1"]);
  const columns = db.prepare("select name from pragma_index_info('activity_by_day') order by seqno").all().map((r) => (r as { name: string }).name);
  expect(columns).toEqual(["team_id", "date", "member_id", "sessions", "edits", "lines_added", "lines_added_existing", "lines_removed"]);
});
