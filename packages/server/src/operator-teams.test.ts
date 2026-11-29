import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Db } from "./db.js";
import { grantRole, hostedApp, hostedTeam, machineClient, machineIdOf, recordsOf } from "./hosted.fixture.js";
import { ALL_TEAMS_SQL, allTeams } from "./operator-teams.js";
import { forTeam } from "./team-data.js";
import { handOver } from "./team-roles.js";

// Time is fixed with fake dates: a team's `created_at` and a machine's `last_sync_at` come from the clock.
const A_CREATED = "2026-11-10T08:00:00.000Z";
const B_CREATED = "2026-11-12T08:00:00.000Z";
/** The latest of `A`'s syncs; its machines sync at different times, the latest not last. */
const A_LAST_SYNC = "2026-11-20T10:00:00.000Z";

const ANN = { githubId: 1101, login: "ann" };
const BOB = { githubId: 2202, login: "bob" };
const CYD = { githubId: 3303, login: "cyd" };

let db: Db;
let A: { id: number; publicId: string; createdAt: string; machines: string[] };
let B: { id: number; publicId: string; createdAt: string };

/** Registers machine `n` of the person `name` through `client`, which holds the team's code; returns its token. */
async function join(client: ReturnType<typeof machineClient>, name: string, n: number): Promise<string> {
  const res = await client.register({ name, email: `${name.toLowerCase()}@example.com`, machineId: machineIdOf(n), machineLabel: `${name}-${n}` });
  if (res.status !== 200) throw new Error(`joining answered ${res.status}`);
  return ((await res.json()) as { token: string }).token;
}

/** Uploads `rows` records as the machine `token` at the moment `at`. */
async function uploadAt(client: ReturnType<typeof machineClient>, token: string, rows: number, at: string): Promise<void> {
  vi.setSystemTime(at);
  const res = await client.upload(token, recordsOf(rows));
  if (res.status !== 200) throw new Error(`uploading answered ${res.status}`);
}

/** `A`: owner ann, members Ann (two machines) and Ben (one), 40 usage rows; then `B`: owner bob, member Bo with one machine that never synced. */
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const hosted = hostedApp();
  db = hosted.db;
  const app = hosted.app;
  vi.setSystemTime(A_CREATED);
  const a = hostedTeam(db, ANN, "members", "A team");
  const forA = machineClient(() => app, () => a.code);
  const [a1, a2, a3] = [await join(forA, "Ann", 0xa1), await join(forA, "Ann", 0xa2), await join(forA, "Ben", 0xa3)];
  await uploadAt(forA, a1, 20, "2026-11-18T10:00:00.000Z");
  await uploadAt(forA, a2, 15, A_LAST_SYNC);
  await uploadAt(forA, a3, 5, "2026-11-19T10:00:00.000Z");
  A = { id: a.team.id, publicId: a.team.publicId, createdAt: A_CREATED, machines: [machineIdOf(0xa1), machineIdOf(0xa2), machineIdOf(0xa3)] };

  vi.setSystemTime(B_CREATED);
  const b = hostedTeam(db, BOB, "members", "B team");
  await join(machineClient(() => app, () => b.code), "Bo", 0xb1);
  B = { id: b.team.id, publicId: b.team.publicId, createdAt: B_CREATED };
});
afterEach(() => {
  vi.useRealTimers();
});

test("every team with what it holds, newest first", () => {
  expect(allTeams(db)).toEqual([
    { id: B.publicId, name: "B team", createdAt: B.createdAt, owner: "bob", members: 1, machines: 1, usageRows: 0, lastSyncAt: null },
    { id: A.publicId, name: "A team", createdAt: A.createdAt, owner: "ann", members: 2, machines: 3, usageRows: 40, lastSyncAt: A_LAST_SYNC },
  ]);
});

test("the list reads no usage row", () => {
  const plan = (db.prepare(`explain query plan ${ALL_TEAMS_SQL}`).all() as { detail: string }[]).map((r) => r.detail).join("\n");
  // Every table the plan reads, by the alias the statement gives it: teams, the owner's role and user, members, machines, the counter.
  const read = new Set([...plan.matchAll(/\b(?:SCAN|SEARCH) (\w+)/g)].map((m) => m[1]));
  expect(read).toEqual(new Set(["t", "r", "u", "m", "x", "c"]));
  expect(plan).toMatch(/usage_counts|SEARCH c /);
  expect(ALL_TEAMS_SQL).not.toMatch(/\busage\b(?!_counts)/);
});

test("a team that removed usage shows its counter after the removal", () => {
  // Ann's second machine held 15 rows and the latest sync.
  expect(forTeam(db, A.id).remove({ members: [], machines: [A.machines[1]!] }).machines).toBe(1);
  expect(allTeams(db)[1]).toMatchObject({ id: A.publicId, members: 2, machines: 2, usageRows: 25, lastSyncAt: "2026-11-19T10:00:00.000Z" });
});

test("a team whose ownership was handed over shows the new owner", () => {
  grantRole(db, B.id, CYD, "admin");
  handOver(db, B.id, BOB.githubId, CYD.githubId);
  expect(allTeams(db)[0]).toMatchObject({ id: B.publicId, owner: "cyd" });
});

test("an answer row holds the eight keys and nothing else", () => {
  for (const row of allTeams(db)) {
    expect(Object.keys(row).sort()).toEqual(["createdAt", "id", "lastSyncAt", "machines", "members", "name", "owner", "usageRows"]);
  }
});

test("teams created in the same millisecond keep a stable order, by id", () => {
  vi.setSystemTime("2026-11-25T08:00:00.000Z");
  const made = [hostedTeam(db, CYD, "members", "C one"), hostedTeam(db, CYD, "members", "C two"), hostedTeam(db, CYD, "members", "C three")];
  const newest = made.map((m) => m.team.publicId).reverse();
  expect(allTeams(db).map((t) => t.id)).toEqual([...newest, B.publicId, A.publicId]);
  // A second reading gives the same order.
  expect(allTeams(db).map((t) => t.id)).toEqual([...newest, B.publicId, A.publicId]);
});
