import type { CompanyView } from "@teamusage/shared";
import { expect, test } from "vitest";
import { tilesWithoutWork } from "./company-tiles.js";
import { trendWithoutNames } from "./company-trend.js";
import { memberSignIn } from "./hosted.fixture.js";
import { setDashboardAccess } from "./team-settings.js";
import { ask, asSent, bearer, BOBS_WORK, builtFor, companyWorld, memberIdsIn, namesBut, type Asker, type CompanyWorld, type CompanyWorldOptions } from "./routes-company.fixture.js";

// The member rows of the access table. Bob of team B asks, from his machine and from a browser his machine signed in.

const BASE = ["scoreAccounts", "scoreVersion", "to"];
const TEAM = ["groups", "stages", "tiles", "trend"];
const NAMES = ["attention", "clients", "people"];
/** Any key of the seats and their money. */
const MONEY = /"(seats|usdMonth|seatCost|apiCost|priceSet)":/;
const sorted = (...keys: string[][]) => keys.flat().sort();

const VIA = ["token", "session"] as const;
type Via = (typeof VIA)[number];
const bobAs = async (w: CompanyWorld, via: Via): Promise<Asker> => (via === "token" ? bearer(w.members.bob) : { Cookie: await memberSignIn(w.app, w.members.bob.token) });

/** Bob's answer in a team with `settings`: its text and its parsed body. */
async function bobsView(settings: CompanyWorldOptions, via: Via, query: Record<string, string> = {}) {
  const w = await companyWorld(settings);
  const res = await ask(w, await bobAs(w, via), "/api/company", query);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const text = await res.text();
  expect(w.ofA.filter((value) => text.includes(value))).toEqual([]);
  return { w, text, view: JSON.parse(text) as CompanyView, built: builtFor(w) };
}

/** Bob's own score as the builders give it. */
function bobsOwn(w: CompanyWorld, built: ReturnType<typeof builtFor>) {
  const { score, stage, isNew } = built.people.find((row) => row.memberId === w.members.bob.memberId)!;
  return asSent({ score, stage, isNew, evidence: built.evidenceFor(w.members.bob.memberId) });
}

/** Nothing in `text` names another person, and no member id in `view` is another's. */
function holdsOnlyBob(w: CompanyWorld, text: string, view: CompanyView): void {
  expect(namesBut("bob").filter((value) => text.includes(value))).toEqual([]);
  expect(memberIdsIn(view).filter((id) => id !== w.members.bob.memberId)).toEqual([]);
}

test.each(VIA)("dashboard open to members, names on (%s): own score, the team's parts and the people by name; no seats", async (via) => {
  const { w, text, view, built } = await bobsView({ access: "members", stageNames: "members" }, via);
  expect(Object.keys(view).sort()).toEqual(sorted(BASE, ["me"], TEAM, NAMES));
  expect(view.me).toEqual(bobsOwn(w, built));
  expect(view.me!.evidence.memberId).toBe(w.members.bob.memberId);
  expect(view.me!.evidence.days.at(-1)).toMatchObject({ fileEdits: BOBS_WORK.edits, linesAdded: BOBS_WORK.linesAdded, linesRemoved: BOBS_WORK.linesRemoved });
  expect(view.tiles).toEqual(asSent(built.tiles));
  expect(view.groups).toEqual(asSent(built.groups));
  expect(view.people).toEqual(asSent(built.people));
  expect(view.people).toHaveLength(4);
  expect(view.attention).toEqual(asSent(built.attention));
  expect(view.clients).toHaveLength(4);
  expect(text).not.toMatch(MONEY);
});

test.each(VIA)("dashboard open to members, names off (%s): own score and the team's parts, nobody else by name or by work counts", async (via) => {
  const { w, text, view, built } = await bobsView({ access: "members", stageNames: "admins" }, via);
  expect(Object.keys(view).sort()).toEqual(sorted(BASE, ["me"], TEAM));
  expect(view.me).toEqual(bobsOwn(w, built));
  expect(view.stages).toEqual(asSent(built.stages));
  expect(view.trend).toEqual(asSent(trendWithoutNames(built.trend)));
  // November counted Bea and Cy, October Di alone: months that would show one person's stage.
  expect(view.trend!.map((column) => column.month)).toEqual(["2026-12"]);
  expect(view.tiles).toEqual(asSent(tilesWithoutWork(built.tiles)));
  expect(view.tiles!.medianScore).not.toBeNull();
  expect(view.groups).toEqual(asSent(built.groupsMerged));
  expect(view.groups).toMatchObject([{ merged: true, connected: 4 }]);
  expect(JSON.stringify(view.groups)).not.toContain("work");
  holdsOnlyBob(w, text, view);
  expect(text).not.toMatch(MONEY);
  expect(text).not.toMatch(/"(people|attention|attentionCounts|clients)":/);
});

test.each(["admins", "members"] as const)("dashboard limited to admins (names for %s): the member's own score and nothing of the team", async (stageNames) => {
  const { w, text, view, built } = await bobsView({ access: "admins", stageNames }, "token");
  expect(Object.keys(view).sort()).toEqual(sorted(BASE, ["me"]));
  expect(view.me).toEqual(bobsOwn(w, built));
  holdsOnlyBob(w, text, view);
});

test("dashboard limited to admins: the member's machine gets its own evidence and nobody else's", async () => {
  const w = await companyWorld({ access: "admins", stageNames: "members" });
  const own = await ask(w, bearer(w.members.bob), "/api/company/evidence", { member: "me" });
  expect(own.status).toBe(200);
  expect(await own.json()).toEqual(asSent(builtFor(w).evidenceFor(w.members.bob.memberId)));
  expect((await ask(w, bearer(w.members.bob), "/api/company/evidence", { member: String(w.members.bea.memberId) })).status).toBe(403);
});

test("dashboard limited to admins: a browser the member's machine signed in before the limit is signed out", async () => {
  const w = await companyWorld({ access: "members" });
  const session = await bobAs(w, "session");
  setDashboardAccess(w.db, w.B.id, "admins");
  expect((await ask(w, session, "/api/company")).status).toBe(401);
  expect((await ask(w, session, "/api/company/evidence", { member: "me" })).status).toBe(401);
});

test.each(VIA)("names=off for a member who sees names (%s): no people and no lists, the two counts stay, the own score stays", async (via) => {
  const { w, text, view, built } = await bobsView({ access: "members", stageNames: "members" }, via, { names: "off" });
  expect(Object.keys(view).sort()).toEqual(sorted(BASE, ["me", "attentionCounts"], TEAM));
  expect(view.me).toEqual(bobsOwn(w, built));
  expect(view.attentionCounts).toEqual({ notSeen7: 1, notSeen30: 1 });
  expect(view.tiles).toEqual(asSent(built.tilesWithoutNames));
  expect(view.groups).toEqual(asSent(built.groupsMerged));
  holdsOnlyBob(w, text, view);
});

test("names=off changes nothing for a member who sees no names, and gives no count of the people not seen", async () => {
  const { w, view } = await bobsView({ access: "members", stageNames: "admins" }, "token");
  const res = await ask(w, bearer(w.members.bob), "/api/company", { names: "off" });
  const text = await res.text();
  expect(JSON.parse(text)).toEqual(view);
  expect(text).not.toContain("attention");
  const limited = await bobsView({ access: "admins" }, "token", { names: "off" });
  expect(Object.keys(limited.view).sort()).toEqual(sorted(BASE, ["me"]));
});

test("a page for a day before the member joined holds no score of theirs", async () => {
  const { view } = await bobsView({ access: "members", stageNames: "members" }, "token", { to: "2026-10-01" });
  expect(Object.keys(view).sort()).toEqual(sorted(BASE, TEAM, NAMES));
  expect(view.people).toEqual([]);
  expect(view.clients).toEqual([]);
});
