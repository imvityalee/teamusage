import { addDays } from "@teamusage/shared";
import { expect, test } from "vitest";
import { buildCompany, type CompanyModel } from "./company-model.js";
import { addMachine, addWork, store, usage, WINDOW, type Person } from "./company.fixture.js";
import { openDb, type Db } from "./db.js";
import { addGroup, setMemberGroup } from "./groups.js";
import { createTeam } from "./teams.js";

const TO = WINDOW.to;
/** Bea's work counts on her one day, each a number found nowhere else in the view. */
const BEAS = { sessions: 7771, edits: 7772, added: 7774, existing: 7773, removed: 7775 };

/**
 * A team while its clients are being updated: Design has three members and Engineering four, everyone used an agent
 * on the last day, and Bea of Design alone has a client that sends work counts.
 */
function rollout(): { db: Db; team: number; people: Record<string, Person> } {
  const db = openDb(":memory:");
  createTeam(db, "First");
  const team = createTeam(db, "Rollout");
  const groups = { Design: ["Bea", "Bo", "Cy"], Engineering: ["Di", "Ed", "Flo", "Gus"] };
  const people: Record<string, Person> = {};
  let machine = 50;
  for (const [group, names] of Object.entries(groups)) {
    const groupId = addGroup(db, team, { name: group, headcount: names.length }).id;
    for (const name of names) {
      people[name] = addMachine(db, team, name, ++machine);
      setMemberGroup(db, team, people[name].memberId, groupId);
      store(db, team, people[name], [usage(TO)]);
    }
  }
  addWork(db, team, people.Bea!, TO, BEAS);
  return { db, team, people };
}
const build = (db: Db, team: number) => buildCompany(db, team, TO, { scoreAccounts: "all" });
/** What an asker who may not see names gets of the groups and the tiles. */
const withoutNames = (company: CompanyModel) => ({ groups: company.groupsMerged, tiles: company.tilesWithoutNames });

/** Every number anywhere inside `value`. */
function numbersIn(value: unknown): number[] {
  if (typeof value === "number") return [value];
  return value !== null && typeof value === "object" ? Object.values(value).flatMap(numbersIn) : [];
}

test("one sender in a group of three: nothing an asker without names gets holds that person's work counts", () => {
  const { db, team } = rollout();
  const company = build(db, team);
  expect(company.groups[0]!.work).toEqual({ fileEdits: BEAS.edits, sessions: BEAS.sessions, engagedPeople: 1, medianEngagedDays: 1, senders: 1 });
  expect(company.tiles.work).toMatchObject({ fileEdits: BEAS.edits, linesAdded: BEAS.added, linesAddedExisting: BEAS.existing, linesRemoved: BEAS.removed, sessions: BEAS.sessions, senders: 1 });
  expect(company.tiles.engagedShare).toBe(1);

  const given = withoutNames(company);
  expect(given.groups.map((row) => [row.name, row.connected])).toEqual([["Design", 3], ["Engineering", 4]]);
  expect(given.tiles).toEqual({ ...company.tiles, engagedShare: null, work: null });
  expect(numbersIn(given).filter((n) => Object.values(BEAS).includes(n))).toEqual([]);
  expect(JSON.stringify(given)).not.toMatch(/"(work|senders|engagedPeople|medianEngagedDays|fileEdits|sessions|linesAdded)":\s*[^n]/);
});

test("two senders are still too few; with three the team's work totals reach the asker without names", () => {
  const { db, team, people } = rollout();
  addWork(db, team, people.Di!, TO);
  expect(build(db, team).tilesWithoutNames).toMatchObject({ work: null, engagedShare: null });
  addWork(db, team, people.Ed!, TO, { edits: 0 });
  const company = build(db, team);
  expect(company.tiles.work.senders).toBe(3);
  expect(company.tilesWithoutNames).toEqual(company.tiles);
  expect(company.tilesWithoutNames.engagedShare).toBe(2 / 3);
});

test("the rows without names carry no work counts whoever sent: the team's totals cannot be taken apart by subtracting rows", () => {
  const { db, team, people } = rollout();
  for (const name of ["Bo", "Cy", "Di", "Ed", "Flo", "Gus"]) addWork(db, team, people[name]!, TO);
  const company = build(db, team);
  expect(company.tilesWithoutNames.work).toMatchObject({ senders: 7 });
  for (const row of company.groupsMerged) expect(Object.keys(row).sort()).toEqual(["connected", "groupId", "headcount", "headcountAt", "medianScore", "merged", "name", "notConnected", "stages"]);
});

test("a group's work counts for those who see names never hold lines of code", () => {
  const { db, team } = rollout();
  for (const row of build(db, team).groups) expect(Object.keys(row.work).sort()).toEqual(["engagedPeople", "fileEdits", "medianEngagedDays", "senders", "sessions"]);
});

test("two who sent work counts 60 days ago and one who sent in the window: the totals are one person's, and the view without names has none", () => {
  const { db, team, people } = rollout();
  for (const name of ["Di", "Ed"]) addWork(db, team, people[name]!, addDays(TO, -60));
  const company = build(db, team);
  expect(company.tiles.work).toMatchObject({ fileEdits: BEAS.edits, senders: 3, engagedPeople: 1 });
  expect(company.tilesWithoutNames).toMatchObject({ work: null, engagedShare: null });
  addWork(db, team, people.Flo!, addDays(TO, -1), { edits: 0 });
  addWork(db, team, people.Gus!, addDays(TO, -2));
  expect(build(db, team).tilesWithoutNames.work).toMatchObject({ senders: 5 });
});
