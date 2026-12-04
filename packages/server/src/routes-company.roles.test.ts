import { SCORE_VERSION, type CompanyView } from "@teamusage/shared";
import { expect, test } from "vitest";
import { ask, asSent, BEAS_CLIENT, BEAS_WORK, BOBS_WORK, B_SEAT_PRICE, builtFor, companyWorld, memberIdsIn, namesBut, NOW, PEOPLE, type CompanyWorld } from "./routes-company.fixture.js";

// The first row of the access table: owner, admin and viewer of team B, with names and with `names=off`.

const ROLES = ["owner", "admin", "viewer"] as const;
const BASE = ["scoreAccounts", "scoreVersion", "to"];
const SYNCED = new Date(NOW).toISOString();

/** The answer's status, text and parsed body. */
async function viewOf(res: Response): Promise<{ text: string; view: CompanyView }> {
  expect(res.status).toBe(200);
  const text = await res.text();
  return { text, view: JSON.parse(text) as CompanyView };
}
const nothingOfA = (w: CompanyWorld, text: string) => expect(w.ofA.filter((value) => text.includes(value))).toEqual([]);

test.each(ROLES)("the %s of a team limited to its admins gets every part with names, and no score of their own", async (role) => {
  const w = await companyWorld({ access: "admins" });
  const res = await ask(w, w.askers[role], "/api/company");
  expect(res.headers.get("cache-control")).toBe("no-store");
  const { text, view } = await viewOf(res);
  const built = asSent(builtFor(w));
  const { bea, bob, cy, di } = w.members;

  expect(Object.keys(view).sort()).toEqual([...BASE, "attention", "clients", "groups", "people", "seats", "stages", "tiles", "trend"].sort());
  expect(view).toMatchObject({ scoreVersion: SCORE_VERSION, to: "2026-12-03", scoreAccounts: "all" });
  expect(view.tiles).toEqual(built.tiles);
  expect(view.tiles!.work).toMatchObject({ fileEdits: BEAS_WORK.edits + BOBS_WORK.edits, linesAdded: BEAS_WORK.linesAdded + BOBS_WORK.linesAdded, senders: 2 });
  expect(view.stages).toEqual(built.stages);
  expect(view.trend).toEqual(built.trend);
  expect(view.groups).toEqual(built.groups);
  expect(view.groups!.map((row) => [row.name, row.merged, "work" in row])).toEqual([["Design", false, true], ["Engineering", false, true]]);
  expect(view.people).toEqual(built.people);
  expect(view.people!.map((row) => row.name)).toEqual([PEOPLE.bea.name, PEOPLE.bob.name, PEOPLE.cy.name, PEOPLE.di.name]);
  expect(view.attention).toEqual(built.attention);
  expect([view.attention!.notSeen7.map((entry) => entry.memberId), view.attention!.notSeen30.map((entry) => entry.memberId)]).toEqual([[cy.memberId], [di.memberId]]);
  expect(view.seats).toEqual(built.seats);
  expect(view.seats!.plans).toMatchObject([{ planKey: "claude:team_premium", seats: 2, usdMonth: B_SEAT_PRICE }]);
  expect(view.clients).toEqual([
    { memberId: bea.memberId, version: BEAS_CLIENT, lastSyncAt: SYNCED },
    { memberId: bob.memberId, version: null, lastSyncAt: SYNCED },
    { memberId: cy.memberId, version: null, lastSyncAt: SYNCED },
    { memberId: di.memberId, version: null, lastSyncAt: SYNCED },
  ]);
  nothingOfA(w, text);
});

test("the people rows hold no lines of code and no email", async () => {
  const w = await companyWorld();
  const { view } = await viewOf(await ask(w, w.askers.owner, "/api/company"));
  const rows = JSON.stringify([view.people, view.groups, view.attention, view.clients]);
  expect(rows).not.toMatch(/lines/i);
  expect(rows).not.toContain("@");
});

test.each(ROLES)("with names=off the %s gets no people, no list of names and no work counts of one person; two counts stay", async (role) => {
  const w = await companyWorld();
  const { text, view } = await viewOf(await ask(w, w.askers[role], "/api/company", { names: "off" }));
  const built = asSent(builtFor(w));

  expect(Object.keys(view).sort()).toEqual([...BASE, "attentionCounts", "groups", "seats", "stages", "tiles", "trend"].sort());
  expect(view.attentionCounts).toEqual({ notSeen7: 1, notSeen30: 1 });
  expect(view.tiles).toEqual(built.tilesWithoutNames);
  expect(view.tiles!.work).toBeNull();
  expect(view.groups).toEqual(built.groupsMerged);
  expect(view.groups).toMatchObject([{ merged: true, groupId: null, connected: 4 }]);
  expect(view.seats).toEqual(built.seats);
  expect(memberIdsIn(view)).toEqual([]);
  expect(namesBut().filter((value) => text.includes(value))).toEqual([]);
  nothingOfA(w, text);
});

test("names=off takes names from the answer and leaves the rest as it is", async () => {
  const w = await companyWorld();
  const { view: named } = await viewOf(await ask(w, w.askers.owner, "/api/company"));
  const { view: nameless } = await viewOf(await ask(w, w.askers.owner, "/api/company", { names: "off" }));
  for (const part of ["scoreVersion", "to", "scoreAccounts", "stages", "trend", "seats"] as const) expect(nameless[part]).toEqual(named[part]);
});

test("the view is built with the team's own choice of the accounts the score counts", async () => {
  const w = await companyWorld();
  // The route that changes this setting is not built yet; this is the statement it will run.
  w.db.prepare("update teams set score_accounts = 'company' where id = ?").run(w.B.id);
  const { view } = await viewOf(await ask(w, w.askers.owner, "/api/company"));
  expect(view.scoreAccounts).toBe("company");
});
