import { beforeEach, describe, expect, test } from "vitest";
import { adminWorld, B_ROWS, run, stateOf } from "./admin.hosted.fixture.js";
import { openDb, type Db } from "./db.js";
import { markHostedDatabase } from "./db-mode.js";
import { hostedTeam } from "./hosted.fixture.js";
import { everythingOf, T0, teamRow, type ManageWorld } from "./manage.fixture.js";
import { allTeams } from "./operator-teams.js";

const HOSTED_USAGE = [
  "usage: teamusage-admin <command>",
  "  teams                                    list every team",
  "  members <team-id>                        list a team's members and their machines",
  "  remove-member <team-id> <email>          delete a member and all their data",
  "  remove-machine <team-id> <machine-id>    delete one machine and its data",
  "  remove-team <team-id> [--yes]            delete a team and everything it holds; without --yes, only show what it holds",
];
const CODE_ON_TEAM_PAGE = "a hosted team's code is shown and replaced on its team page";
/** A team id in the format `teams` prints that names no team. */
const NO_TEAM_ID = "0123456789abcdef";

/** The day a team was created, as `teams` prints it; the product writes the real date there. */
const createdDay = (db: Db, teamId: number): string => (teamRow(db, teamId) as { created_at: string }).created_at.slice(0, 10);
/** Team `teamId`'s counter of usage rows, as the operator's list reads it. */
const counterOf = (db: Db, publicId: string): number | undefined => allTeams(db).find((t) => t.id === publicId)?.usageRows;

describe("on a hosted database with teams A and B", () => {
  let w: ManageWorld;
  beforeEach(async () => {
    w = await adminWorld();
  });

  test("teams prints every team, newest first", () => {
    expect(run(w.db, ["teams"])).toEqual({
      code: 0,
      lines: [
        `${w.B.publicId}  Borealis Zephyrine Guild  owner @bob  created ${createdDay(w.db, w.B.id)}  2 members  3 machines  ${B_ROWS} rows  last sync ${T0}`,
        `${w.A.publicId}  Aurora Quillfeather Collective  owner @ann  created ${createdDay(w.db, w.A.id)}  5 members  5 machines  0 rows  last sync never`,
      ],
    });
  });

  test("members of B lists only B's people", () => {
    const { sam, tia } = w.B;
    expect(run(w.db, ["members", w.B.publicId])).toEqual({
      code: 0,
      lines: [
        "Sam <sam@example.com>",
        `  ${sam.one.id}  sam-laptop  last sync ${T0}`,
        `  ${sam.two.id}  sam-desktop  last sync ${T0}`,
        "Tia <tia@example.com>",
        `  ${tia.one.id}  tia-laptop  last sync ${T0}`,
      ],
    });
  });

  test("remove-member removes B's member with their sessions, link and rows, and leaves A's member of that email", () => {
    const beforeA = everythingOf(w.db, w.A.id);
    const pauses = { n: 0 };
    expect(run(w.db, ["remove-member", w.B.publicId, "SAM@example.com"], {}, () => pauses.n++)).toEqual({ code: 0, lines: ["member removed"] });
    expect(pauses.n).toBe(2);                                         // Sam's 11,998 rows: two full slices, then 1,998
    const b = everythingOf(w.db, w.B.id);
    expect(b.members!.map((m) => (m as { email: string }).email)).toEqual(["tia@example.com"]);
    for (const table of ["machines", "usage", "sessions", "dashboard_links"]) {
      expect(b[table]!.filter((r) => (r as { member_id: number | null }).member_id === w.B.sam.memberId), table).toEqual([]);
    }
    expect(b.sessions!.filter((s) => (s as { kind: string }).kind === "member")).toHaveLength(1);   // Tia's
    expect(b.dashboard_links).toEqual([]);
    expect(counterOf(w.db, w.B.publicId)).toBe(2);                   // Tia's rows
    expect(b.usage).toHaveLength(2);
    expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
  });

  test("remove-machine removes B's machine with its session, link and rows, and leaves A's machine of that id", () => {
    const beforeA = everythingOf(w.db, w.A.id);
    const pauses = { n: 0 };
    expect(run(w.db, ["remove-machine", w.B.publicId, w.B.sam.one.id], {}, () => pauses.n++)).toEqual({ code: 0, lines: ["machine removed"] });
    expect(pauses.n).toBe(2);                                         // the machine's 11,995 rows: two full slices, then 1,995
    const b = everythingOf(w.db, w.B.id);
    expect(b.machines!.map((m) => (m as { id: string }).id).sort()).toEqual([w.B.sam.two.id, w.B.tia.one.id].sort());
    expect(b.sessions!.filter((s) => (s as { member_id: number | null }).member_id === w.B.sam.memberId)).toEqual([]);
    expect(b.dashboard_links).toEqual([]);
    expect(counterOf(w.db, w.B.publicId)).toBe(5);                   // Sam's machine two: 3, Tia: 2
    expect(b.usage).toHaveLength(5);
    expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
  });

  test("a machine id that only A has, or A's id with B's member or machine, removes nothing", () => {
    const before = stateOf(w.db);
    expect(run(w.db, ["remove-machine", w.B.publicId, w.A.members[1]!.one.id])).toEqual({ code: 1, lines: ["no such machine"] });
    expect(run(w.db, ["remove-member", w.A.publicId, w.B.tia.email])).toEqual({ code: 1, lines: ["no such member"] });
    expect(run(w.db, ["remove-machine", w.A.publicId, w.B.tia.one.id])).toEqual({ code: 1, lines: ["no such machine"] });
    expect(stateOf(w.db)).toEqual(before);
  });

  test("an unknown or malformed team id answers no such team and changes nothing", () => {
    const before = stateOf(w.db);
    for (const id of [NO_TEAM_ID, "not-a-team-id", w.B.publicId.slice(1), `${w.B.publicId}0`]) {
      for (const argv of [["members", id], ["remove-member", id, w.B.tia.email], ["remove-machine", id, w.B.tia.one.id], ["remove-team", id], ["remove-team", id, "--yes"]]) {
        expect(run(w.db, argv), argv.join(" ")).toEqual({ code: 1, lines: ["no such team"] });
      }
    }
    expect(stateOf(w.db)).toEqual(before);
  });

  test("show-invite and rotate-invite point to the team page and change nothing", () => {
    const before = stateOf(w.db);
    for (const argv of [["show-invite"], ["rotate-invite"]]) expect(run(w.db, argv)).toEqual({ code: 1, lines: [CODE_ON_TEAM_PAGE] });
    expect(stateOf(w.db)).toEqual(before);
  });

  test("bad usage prints the hosted usage, exits 2 and changes nothing", () => {
    const before = stateOf(w.db);
    const id = w.B.publicId;
    for (const argv of [
      [],
      ["frobnicate"],
      ["teams", "extra"],
      ["members"],
      ["members", id, "extra"],
      ["remove-member", id],
      ["remove-member", id, "not-an-email"],
      ["remove-member", id, "sam@example.com", "extra"],
      ["remove-machine", id],
      ["remove-machine", id, "XYZ"],
      ["remove-machine", id, w.B.tia.one.id.toUpperCase()],
      ["remove-machine", id, w.B.tia.one.id, "extra"],
      ["remove-team"],
      ["remove-team", id, "--no"],
      ["remove-team", id, "--yes", "extra"],
    ]) {
      expect(run(w.db, argv), argv.join(" ")).toEqual({ code: 2, lines: HOSTED_USAGE });
    }
    expect(stateOf(w.db)).toEqual(before);
  });
});

describe("on a hosted database of its own", () => {
  const hostedDb = (): Db => {
    const db = openDb(":memory:");
    markHostedDatabase(db);
    return db;
  };

  test("a team name with a control character prints ? in its place", () => {
    const db = hostedDb();
    const { team } = hostedTeam(db, { githubId: 9101, login: "kit" }, "members", "Kestrel\u0007Works\u007f");
    expect(run(db, ["teams"]).lines).toEqual([`${team.publicId}  Kestrel?Works?  owner @kit  created ${createdDay(db, team.id)}  0 members  0 machines  0 rows  last sync never`]);
  });

  test("with no team, every command answers and creates no team, code or setting", () => {
    const db = hostedDb();
    const before = stateOf(db);
    expect(run(db, ["teams"])).toEqual({ code: 0, lines: ["no teams"] });
    for (const argv of [["members", NO_TEAM_ID], ["remove-member", NO_TEAM_ID, "a@x.com"], ["remove-machine", NO_TEAM_ID, "a".repeat(32)], ["remove-team", NO_TEAM_ID, "--yes"]]) {
      expect(run(db, argv), argv.join(" ")).toEqual({ code: 1, lines: ["no such team"] });
    }
    for (const argv of [["show-invite"], ["rotate-invite"]]) expect(run(db, argv)).toEqual({ code: 1, lines: [CODE_ON_TEAM_PAGE] });
    expect(run(db, ["members"]).code).toBe(2);
    expect(stateOf(db)).toEqual(before);
  });
});
