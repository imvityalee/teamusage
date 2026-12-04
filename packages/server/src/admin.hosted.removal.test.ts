import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { run } from "./admin.fixture.js";
import { A_HELD, adminWorld, B_HELD, NOTHING, rowsNaming, usersWithoutRole } from "./admin.hosted.fixture.js";
import { openDb, type Db } from "./db.js";
import { everythingOf } from "./manage.fixture.js";
import { allTeams } from "./operator-teams.js";
import { otherProcessLocks } from "./other-process.fixture.js";

/** How long the other process holds the write lock, in ms. */
const HOLD_MS = 500;

const dirs: string[] = [];
const dbs: Db[] = [];
afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A database in a file of its own, which another process can open. */
function fileDb(): { file: string; db: Db } {
  const dir = mkdtempSync(join(tmpdir(), "teamusage-admin-"));
  dirs.push(dir);
  const file = join(dir, "teamusage.sqlite");
  const db = openDb(file);
  dbs.push(db);
  return { file, db };
}

/** Team `publicId` as the operator's list shows it, with the rows it really holds (usage and work counts) beside its counter. */
function listed(db: Db, teamId: number, publicId: string) {
  const team = allTeams(db).find((t) => t.id === publicId);
  const rows = everythingOf(db, teamId);
  return { counter: team?.usageRows, held: rows.usage!.length + rows.activity!.length };
}

test("remove-team without --yes shows what the team holds and deletes nothing", async () => {
  const { db, A, B } = await adminWorld();
  const before = [everythingOf(db, A.id), everythingOf(db, B.id)];
  const r = run(db, ["remove-team", B.publicId]);
  expect(r).toMatchObject({ code: 1, lines: [`${B.name}: 2 members, 3 machines, ${B_HELD} rows`, "nothing was deleted; add --yes to delete this team"] });
  expect([everythingOf(db, A.id), everythingOf(db, B.id)]).toEqual(before);
});

test("remove-team --yes removes B in slices and leaves A as it was", async () => {
  const { db, A, B } = await adminWorld();
  const beforeA = everythingOf(db, A.id);
  const pauses = { n: 0 };
  expect(run(db, ["remove-team", B.publicId, "--yes"], {}, () => pauses.n++)).toMatchObject({ code: 0, lines: ["team removed"] });
  expect(pauses.n).toBe(2);                           // 12,000 rows: two full slices, then 2,000
  expect(rowsNaming(db, B.id)).toEqual(NOTHING);      // teams, members, machines, usage, usage_counts, sessions, dashboard_links, team_roles, admin_invites, groups, seat_prices, activity
  expect(listed(db, A.id, A.publicId)).toEqual({ counter: A_HELD, held: A_HELD });
  expect(everythingOf(db, A.id)).toEqual(beforeA);    // A's usage and counter among its rows
  expect(usersWithoutRole(db)).toEqual([]);
});

test("a remove-team stopped after its first slice leaves a team the same command removes", async () => {
  const { db, B } = await adminWorld();
  const stop = () => {
    throw new Error("stopped");
  };
  expect(() => run(db, ["remove-team", B.publicId, "--yes"], {}, stop)).toThrow("stopped");
  expect(listed(db, B.id, B.publicId)).toEqual({ counter: 7001, held: 7001 }); // 7,000 usage rows and the row of work counts
  expect(run(db, ["remove-team", B.publicId, "--yes"])).toEqual({ code: 0, lines: ["team removed"] });
  expect(rowsNaming(db, B.id)).toEqual(NOTHING);
});

test("remove-machine waits for another process's write and then succeeds", async () => {
  const { file, db } = fileDb();
  const { A, B } = await adminWorld(db);
  const beforeA = everythingOf(db, A.id);
  const { lockedAt, exited } = await otherProcessLocks(file, HOLD_MS);
  // The real clock: the wait is for another process's lock, which no fake clock can move.
  const startedAt = Date.now();
  const r = run(db, ["remove-machine", B.publicId, B.tia.one.id]);
  const returnedAt = Date.now();
  expect(startedAt).toBeLessThan(lockedAt + HOLD_MS);                // the lock was still held when the command began
  expect(returnedAt).toBeGreaterThanOrEqual(lockedAt + HOLD_MS);
  expect(r).toEqual({ code: 0, lines: ["machine removed"] });
  expect(everythingOf(db, A.id)).toEqual(beforeA);
  expect(await exited).toBe(0);
});
