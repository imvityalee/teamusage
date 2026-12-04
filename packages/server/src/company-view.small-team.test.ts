import type { CompanyView } from "@teamusage/shared";
import { expect, test } from "vitest";
import { ACTIVE, TO } from "./company-builders.fixture.js";
import { buildCompany } from "./company-model.js";
import { companyViewFor, sightOf, type CompanyAsker } from "./company-view.js";
import { addMachine, store, twoTeams, usage, type Person } from "./company.fixture.js";
import type { Db } from "./db.js";
import type { StageNames } from "./hosted-teams.js";
import { forTeam } from "./team-data.js";
import { createTeam } from "./teams.js";

// A team of fewer than three: a member who knows their own score would read the other's from the median, the stage
// counts, the trend or a group's row. Such an asker gets their own score and nothing of the team.

const BASE = ["scoreAccounts", "scoreVersion", "to"];
const TEAM = ["groups", "stages", "tiles", "trend"];
const sorted = (...keys: string[][]) => keys.flat().sort();
/** `count` active days in a row ending on `TO`. */
const activeUsage = (count: number) => Array.from({ length: count }, (_, i) => usage(`2026-12-${String(3 - i).padStart(2, "0")}`, { counts: { input: ACTIVE, output: 0, cacheCreate: 0, cacheRead: 0 } }));

/** Team B with Bea (three active days) and Bob (one); team A, with its own people, is there to be left out. */
function teamOfTwo(): { db: Db; B: number; bea: Person; bob: Person } {
  const { db, B, bea, bob, A, ann } = twoTeams();
  store(db, B, bea, activeUsage(3));
  store(db, B, bob, activeUsage(1));
  store(db, A, ann, activeUsage(3));
  return { db, B, bea, bob };
}

/** Cy joins team `B` on the first of December, with one active day: a third person, absent from every past month. */
function addCy(db: Db, B: number): Person {
  const machineId = "c".repeat(32);
  const { memberId } = forTeam(db, B, { clock: () => "2026-12-01T08:00:00.000Z" }).registerMachine({ name: "Cy", email: "cy@example.com", machineId, machineLabel: "cy" });
  const cy = { memberId, machineId };
  store(db, B, cy, activeUsage(1));
  return cy;
}

/** The view of team `team` on `TO` for `asker` in a team with `stageNames`. */
function viewFor(db: Db, team: number, asker: CompanyAsker, stageNames: StageNames = "admins", namesOff = false): CompanyView {
  return companyViewFor(buildCompany(db, team, TO, { scoreAccounts: "all" }), asker, sightOf(asker, stageNames, namesOff), () => []);
}
const member = (who: Person): CompanyAsker => ({ memberId: who.memberId, teamNumbers: true });

test("a team of one: its member without names gets their own score and nothing of the team", () => {
  const { db } = teamOfTwo();
  const team = createTeam(db, "Solo");
  const solo = addMachine(db, team, "Sol", 70);
  store(db, team, solo, activeUsage(2));
  expect(Object.keys(viewFor(db, team, member(solo))).sort()).toEqual(sorted(BASE, ["me"]));
});

test("a team of two: a member without names gets their own score, and no median, stage count, trend or group row", () => {
  const { db, B, bob } = teamOfTwo();
  for (const namesOff of [false, true]) {
    const view = viewFor(db, B, member(bob), "admins", namesOff);
    expect(Object.keys(view).sort()).toEqual(sorted(BASE, ["me"]));
    expect(view.me!.evidence.memberId).toBe(bob.memberId);
  }
});

test("a team of two: a name viewer keeps the team's parts, with names and without", () => {
  const { db, B, bob } = teamOfTwo();
  expect(viewFor(db, B, member(bob), "members").tiles!.medianScore).not.toBeNull();
  expect(Object.keys(viewFor(db, B, member(bob), "members", true)).sort()).toEqual(sorted(BASE, ["me", "attentionCounts"], TEAM));
  expect(viewFor(db, B, { memberId: null, teamNumbers: true }, "admins", true).stages).toBeDefined();
});

test("a team of three: a member without names gets the median, the stages and the groups, no work; the trend's months of fewer than three are left out", () => {
  const { db, B, bob } = teamOfTwo();
  addCy(db, B);
  const view = viewFor(db, B, member(bob));
  expect(Object.keys(view).sort()).toEqual(sorted(BASE, ["me"], TEAM));
  expect(view.tiles).toMatchObject({ connected: 3, work: null, engagedShare: null });
  expect(view.tiles!.medianScore).not.toBeNull();
  expect(Object.values(view.stages!).reduce((a, b) => a + b, 0)).toBe(3);
  expect(view.groups).toMatchObject([{ groupId: null, connected: 3 }]);
  // October and November counted Bea and Bob only; July to September nobody. December counts all three.
  expect(view.trend!.map((column) => column.month)).toEqual(["2026-12"]);
  const named = viewFor(db, B, member(bob), "members");
  expect(named.trend!.map((column) => [column.month, Object.values(column.stages).reduce((a, b) => a + b, 0)])).toEqual([
    ["2026-07", 0],
    ["2026-08", 0],
    ["2026-09", 0],
    ["2026-10", 2],
    ["2026-11", 2],
    ["2026-12", 3],
  ]);
});
