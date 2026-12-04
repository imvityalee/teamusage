import { openDb, type Db } from "./db.js";
import { markHostedDatabase } from "./db-mode.js";
import { askForLink, recordsOf } from "./hosted.fixture.js";
import { everythingOf, manageWorld, newInvite, T0, type ManageWorld } from "./manage.fixture.js";
import { addGroup } from "./groups.js";
import { replaceSeatPrices } from "./seat-prices.js";
import { forTeam } from "./team-data.js";

/** The usage rows team `B` of `adminWorld` holds: two full slices of 5,000 and one of 2,000. */
export const B_ROWS = 12_000;
/** The rows `manageWorld` uploads for `B`: Sam's machines 4 and 3, Tia's 2. */
const B_UPLOADED = 9;
/** The usage rows team `A` of `adminWorld` holds, all on Ada's machine, whose id is Sam's machine `one`'s. */
export const A_ROWS = 10;
/** The rows each team's count holds: its usage rows and its one row of work counts. */
export const A_HELD = A_ROWS + 1;
export const B_HELD = B_ROWS + 1;
/** The rows `manageWorld` uploads from Sam's machine `one`: models m0 to m3 of the default date and agent. */
const SAM_ONE_UPLOADED = 4;
/** The first model number of the rows added to Sam's machine `one`, past the models `manageWorld` uploads. */
const ADDED_MODELS_FROM = 100;

/** Gives the team a group, a seat price and one row of work counts for the member and machine, as an upload and its owner would. */
function holdCompanyRows(db: Db, teamId: number, who: { memberId: number; machineId: string }): void {
  addGroup(db, teamId, { name: "Dev", headcount: 12 });
  replaceSeatPrices(db, teamId, [{ planKey: "claude:max", usdMonth: 100 }]);
  const workCounts = { date: "2026-11-02", agent: "claude", account: { kind: "team" as const, org: "Acme" }, sessions: 1, edits: 2, linesAdded: 3, linesAddedExisting: 2, linesRemoved: 4 };
  forTeam(db, teamId, { clock: () => T0 }).upsertUsage(who, [], { activity: [workCounts] });
}

/** A team with no row anywhere: what `rowsNaming` reads for a team that was removed. */
export const NOTHING = {
  activity: 0,
  admin_invites: 0,
  dashboard_links: 0,
  groups: 0,
  machines: 0,
  members: 0,
  seat_prices: 0,
  sessions: 0,
  team_roles: 0,
  teams: 0,
  usage: 0,
  usage_counts: 0,
};

/** How many rows of each table carry the team's id (`teams`: its own row). */
export function rowsNaming(db: Db, teamId: number): Record<string, number> {
  const rows = Object.entries(everythingOf(db, teamId)).map(([table, found]) => [table, found.filter((r) => r !== undefined).length]);
  return Object.fromEntries(rows);
}

/** The `users` rows that hold no role in any team. */
export const usersWithoutRole = (db: Db): unknown[] =>
  db.prepare("select * from users u where not exists (select 1 from team_roles r where r.user_id = u.id) order by id").all();

/** Every row of every table, by table, so that a test sees a team, a code or a setting that a command created. */
export function stateOf(db: Db): Record<string, unknown[]> {
  const tables = db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name").all() as { name: string }[];
  return Object.fromEntries(tables.map(({ name }) => [name, db.prepare(`select * from ${name} order by rowid`).all()]));
}

/** Asks for a sign-in link as the machine and leaves it unopened. */
async function pendingLink(w: ManageWorld, token: string): Promise<void> {
  const res = await askForLink(w.app, token);
  if (res.status !== 200) throw new Error(`asking for a sign-in link answered ${res.status}`);
}

/**
 * The management world of `manageWorld` on `db`, marked first as a hosted start marks it, with what the operator's tool
 * must keep apart: each team also has a pending sign-in link (`A` on the machine whose id is Sam's machine `one`, `B` on
 * Sam's machine `one`) and a pending invite, and Sam's machine `one` holds enough rows that `B` holds `B_ROWS`. Ada's
 * machine in `A`, which has Sam's machine id, holds `A_ROWS` rows of the same dates, agents and models as rows of Sam's
 * machine, so a removal that forgot its team would take them. Both are uploaded through the product's upsert at the
 * world's time `T0`.
 */
export async function adminWorld(db: Db = openDb(":memory:")): Promise<ManageWorld> {
  markHostedDatabase(db);
  const w = await manageWorld({ db });
  await pendingLink(w, w.A.members[0]!.one.token);
  await pendingLink(w, w.B.sam.one.token);
  await newInvite(w, "ann", w.A, "viewer");
  await newInvite(w, "bob", w.B, "admin");
  const samOne = { memberId: w.B.sam.memberId, machineId: w.B.sam.one.id };
  forTeam(w.db, w.B.id, { clock: () => T0 }).upsertUsage(samOne, recordsOf(B_ROWS - B_UPLOADED, ADDED_MODELS_FROM));
  const ada = { memberId: w.A.members[0]!.memberId, machineId: w.A.members[0]!.one.id };
  const sameAsSams = [...recordsOf(SAM_ONE_UPLOADED), ...recordsOf(A_ROWS - SAM_ONE_UPLOADED, ADDED_MODELS_FROM)];
  forTeam(w.db, w.A.id, { clock: () => T0 }).upsertUsage(ada, sameAsSams);
  holdCompanyRows(w.db, w.A.id, ada);
  holdCompanyRows(w.db, w.B.id, samOne);
  return w;
}
