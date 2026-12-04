import type { AccountLabel, ActivityRecord } from "@teamusage/shared";
import { beforeEach, expect, test } from "vitest";
import { replaceActivityDays, storedActivity } from "./activity-store.js";
import { twoTeams, type Person } from "./company.fixture.js";
import { countOf, writing, type Db } from "./db.js";
import { deleteTeam } from "./hosted-teams.js";
import { forTeam } from "./team-data.js";

// Team B acts: its id is 2 and its members are 3 and 4, so a team id written where a member id belongs shows.

const DAY = "2026-11-20";
const NEXT = "2026-11-21";
const ACME: AccountLabel = { kind: "team", org: "Acme", plan: "team_premium" };

/** One day's work counts, each number with digits of its own. */
const work = (date: string, over: Partial<ActivityRecord> = {}): ActivityRecord => ({
  date, agent: "claude", account: ACME, sessions: 2, edits: 30, linesAdded: 400, linesAddedExisting: 150, linesRemoved: 6000, ...over,
});

let w: ReturnType<typeof twoTeams>;
let db: Db;
beforeEach(() => {
  w = twoTeams();
  db = w.db;
});

const replace = (team: number, who: Person, records: ActivityRecord[]) => writing(db, () => replaceActivityDays(db, team, who, records));
const rowsOf = (team: number) => countOf(db, "select count(*) as n from activity where team_id = ?", team);

test("a day's work counts are stored for the machine, its member and its team", () => {
  replace(w.B, w.bea, [work(DAY)]);
  expect(db.prepare("select * from activity").all()).toEqual([
    {
      team_id: w.B, member_id: w.bea.memberId, machine_id: w.bea.machineId, date: DAY, agent: "claude",
      account_kind: "team", account_org: "Acme", account_plan: "team_premium",
      sessions: 2, edits: 30, lines_added: 400, lines_added_existing: 150, lines_removed: 6000,
    },
  ]);
  expect(storedActivity(db, w.B, w.bea.machineId)).toEqual([work(DAY)]);
});

test("a missing organisation or plan is stored as '' and read back as missing", () => {
  const bare: AccountLabel = { kind: "enterprise" };
  const noPlan: AccountLabel = { kind: "team", org: "Acme" };
  replace(w.B, w.bea, [work(DAY, { account: bare }), work(DAY, { account: noPlan })]);
  expect(db.prepare("select account_kind, account_org, account_plan from activity order by account_kind").all()).toEqual([
    { account_kind: "enterprise", account_org: "", account_plan: "" },
    { account_kind: "team", account_org: "Acme", account_plan: "" },
  ]);
  expect(storedActivity(db, w.B, w.bea.machineId).map((r) => r.account)).toEqual([bare, noPlan]);
});

test("a second sync of a day replaces its rows: a day first sent without a plan and then with one is one row", () => {
  replace(w.B, w.bea, [work(DAY, { account: { kind: "team", org: "Acme" }, sessions: 1 })]);
  replace(w.B, w.bea, [work(DAY, { sessions: 3 })]);
  expect(storedActivity(db, w.B, w.bea.machineId)).toEqual([work(DAY, { sessions: 3 })]);
});

test("a second sync with an account less leaves only the accounts it names for that day", () => {
  const globex: AccountLabel = { kind: "enterprise", org: "Globex" };
  replace(w.B, w.bea, [work(DAY), work(DAY, { account: globex })]);
  replace(w.B, w.bea, [work(DAY, { account: globex, edits: 31 })]);
  expect(storedActivity(db, w.B, w.bea.machineId)).toEqual([work(DAY, { account: globex, edits: 31 })]);
});

test("a stored day that a later list does not name stays as it is", () => {
  replace(w.B, w.bea, [work(DAY), work(NEXT)]);
  replace(w.B, w.bea, [work(NEXT, { edits: 31 })]);
  expect(storedActivity(db, w.B, w.bea.machineId)).toEqual([work(DAY), work(NEXT, { edits: 31 })]);
  replace(w.B, w.bea, [work(DAY, { edits: 32 })]);
  expect(storedActivity(db, w.B, w.bea.machineId)).toEqual([work(DAY, { edits: 32 }), work(NEXT, { edits: 31 })]);
  replace(w.B, w.bea, []);
  expect(rowsOf(w.B)).toBe(2);
});

test("only the syncing machine's rows of the day are replaced: not the member's other machine, another member's or another team's", () => {
  replace(w.B, w.bea, [work(DAY)]);
  replace(w.B, w.beaDesk, [work(DAY, { sessions: 4 })]);
  replace(w.B, w.bob, [work(DAY, { sessions: 5 })]);
  replace(w.A, w.ann, [work(DAY, { sessions: 6 })]);
  replace(w.B, w.bea, [work(DAY, { sessions: 7 })]);
  const sessions = (team: number, who: Person) => storedActivity(db, team, who.machineId).map((r) => r.sessions);
  expect([sessions(w.B, w.bea), sessions(w.B, w.beaDesk), sessions(w.B, w.bob), sessions(w.A, w.ann)]).toEqual([[7], [4], [5], [6]]);
});

test("work counts are written only inside a transaction", () => {
  expect(() => replaceActivityDays(db, w.B, w.bea, [work(DAY)])).toThrow(/transaction/);
  expect(rowsOf(w.B)).toBe(0);
});

test("removing a machine removes its work counts and no other's", () => {
  replace(w.B, w.bea, [work(DAY)]);
  replace(w.B, w.beaDesk, [work(DAY)]);
  forTeam(db, w.B).remove({ members: [], machines: [w.bea.machineId] });
  expect(db.prepare("select machine_id from activity").pluck().all()).toEqual([w.beaDesk.machineId]);
});

test("removing a member removes the work counts of all its machines and no other member's", () => {
  for (const who of [w.bea, w.beaDesk, w.bob]) replace(w.B, who, [work(DAY)]);
  forTeam(db, w.B).remove({ members: [w.bea.memberId], machines: [] });
  expect(db.prepare("select machine_id from activity").pluck().all()).toEqual([w.bob.machineId]);
});

test("deleting a team removes its work counts and leaves the other team's", () => {
  replace(w.B, w.bea, [work(DAY)]);
  replace(w.A, w.ann, [work(DAY)]);
  expect(deleteTeam(db, w.B)).toBe(true);
  expect([rowsOf(w.B), rowsOf(w.A)]).toEqual([0, 1]);
});
