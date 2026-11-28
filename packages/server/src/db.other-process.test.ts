import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, expect, test } from "vitest";
import { createDashboardLink } from "./dashboard-links.js";
import { openDb, type Db } from "./db.js";
import { deleteTeam } from "./hosted-teams.js";
import { grantRole, hostedApp, hostedTeam, machineIdOf, postFromPage, recordsOf } from "./hosted.fixture.js";
import { otherProcessLocks } from "./other-process.fixture.js";
import { forTeam, type MachineIdentity, type TeamData } from "./team-data.js";

/** How long the other process holds the write lock, in ms. */
const HOLD_MS = 500;
/** The app's clock and the time written to rows, so that the dashboard link opened in the test has not expired. */
const NOW = Date.parse("2026-11-20T10:00:00Z");
const clock = () => new Date(NOW).toISOString();

const ANN = { githubId: 701, login: "ann" };
const BOB = { githubId: 702, login: "bob" };
const EVE = { githubId: 703, login: "eve" };
const DAN = { githubId: 704, login: "dan" };
const B_EMAIL = "zebulon@example.com";

/** A database file with two hosted teams; B, the one that acts, has one member with one machine, usage and a dashboard link. */
type World = { file: string; db: Db; app: Hono; teamA: number; teamB: number; machineB: MachineIdentity; linkB: string };

const dirs: string[] = [];
const dbs: Db[] = [];
afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Joins one member to team `teamId` for each machine id, each machine with two usage rows. */
function joinMembers(db: Db, teamId: number, machineIds: string[]): void {
  const team = forTeam(db, teamId, { clock });
  machineIds.forEach((machineId, i) => {
    const { memberId } = team.registerMachine({ name: `Member ${i}`, email: `m${i}@example.com`, machineId, machineLabel: "mbp" });
    team.upsertUsage({ memberId, machineId }, recordsOf(2));
  });
}

/** What team `teamId` holds: its members, machines and usage rows, counted. */
function holdings(db: Db, teamId: number): { members: number; machines: number; usage: number } {
  const count = (table: string) => (db.prepare(`select count(*) as n from ${table} where team_id = ?`).get(teamId) as { n: number }).n;
  return { members: count("members"), machines: count("machines"), usage: count("usage") };
}

/**
 * Team A (owner ann, admin eve, three members) and team B (owner bob, one member); so B's id (2), its owner's user id
 * (3), its member's id (4) and its owner's GitHub id (702) differ. One of A's machines has B's machine id, as one computer
 * in both teams would, so a write that forgot its team would reach A's rows.
 */
function world(): World {
  const dir = mkdtempSync(join(tmpdir(), "teamusage-other-process-"));
  dirs.push(dir);
  const file = join(dir, "teamusage.db");
  const db = openDb(file);
  dbs.push(db);
  const { app } = hostedApp({ db, now: () => NOW });
  const teamA = hostedTeam(db, ANN, "members").team.id;
  grantRole(db, teamA, EVE, "admin");
  const machineId = machineIdOf(0xb0);
  joinMembers(db, teamA, [machineIdOf(0xa0), machineIdOf(0xa1), machineId]);
  const teamB = hostedTeam(db, BOB, "members").team.id;
  const { memberId } = forTeam(db, teamB, { clock }).registerMachine({ name: "Zebulon Vexworth", email: B_EMAIL, machineId, machineLabel: "zebra" });
  const machineB = { teamId: teamB, memberId, machineId };
  forTeam(db, teamB, { clock }).upsertUsage(machineB, recordsOf(3));
  return { file, db, app, teamA, teamB, machineB, linkB: createDashboardLink(db, machineB, NOW) };
}

const teamB = (w: World): TeamData => forTeam(w.db, w.teamB, { clock });

/** Each kind of write the server does while a member or an admin waits: what it returns or leaves behind. */
const WRITES: { name: string; write: (w: World) => unknown; expected: (w: World) => unknown }[] = [
  {
    name: "an upload of three records",
    write: (w) => teamB(w).upsertUsage(w.machineB, recordsOf(3, 100)),
    expected: () => ({ stored: 3, kept: 0 }),
  },
  {
    name: "a registration of a new machine",
    write: (w) => {
      const { memberId } = teamB(w).registerMachine({ name: "Zebulon Vexworth", email: B_EMAIL, machineId: machineIdOf(0xb1), machineLabel: "yak" });
      return { memberId, machines: teamB(w).listMembers()[0]?.machines.map((m) => m.label) };
    },
    expected: (w) => ({ memberId: w.machineB.memberId, machines: ["zebra", "yak"] }),
  },
  {
    name: "one removal slice",
    write: (w) => teamB(w).removeUsageSlice({ members: [w.machineB.memberId], machines: [] }, 2),
    expected: () => 2,
  },
  {
    name: "the removal of a member",
    write: (w) => teamB(w).remove({ members: [w.machineB.memberId], machines: [] }),
    expected: () => ({ members: 1, machines: 1 }),
  },
  {
    name: "the deletion of a team",
    write: (w) => ({ deleted: deleteTeam(w.db, w.teamB), left: teamB(w).listMembers() }),
    expected: () => ({ deleted: true, left: [] }),
  },
  {
    name: "the creation of a team",
    write: (w) => hostedTeam(w.db, DAN, "admins", "Dandelion Works").team.id,
    expected: () => 3,
  },
  {
    name: "opening a dashboard link",
    write: async (w) => (await postFromPage(w.app, "/api/dashboard-link/open", { token: w.linkB })).status,
    expected: () => 204,
  },
];

test.each(WRITES)("$name waits for another process's write and then succeeds", async ({ write, expected }) => {
  const w = world();
  const teamAHeld = holdings(w.db, w.teamA);
  const { lockedAt, exited } = await otherProcessLocks(w.file, HOLD_MS);
  // The real clock: the wait is for another process's lock, which no fake clock can move.
  const startedAt = Date.now();
  const result = await write(w);                                     // returns only when the other process has committed
  const returnedAt = Date.now();
  expect(startedAt).toBeLessThan(lockedAt + HOLD_MS);                // the lock was still held when the write began
  expect(returnedAt).toBeGreaterThanOrEqual(lockedAt + HOLD_MS);
  expect(result).toEqual(expected(w));
  expect(holdings(w.db, w.teamA)).toEqual(teamAHeld);                // the team that is not named keeps what it had
  expect(await exited).toBe(0);
});
