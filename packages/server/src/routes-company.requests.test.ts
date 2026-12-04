import { expect, test } from "vitest";
import { testCaps, testLimits } from "./hosted.fixture.js";
import { ask, bearer, companyWorld, type CompanyWorld } from "./routes-company.fixture.js";
import { COMPANY_BOUNDS } from "./stats-bounds.js";

// What GET /api/company and its evidence refuse, and what every answer of theirs carries.

const PATHS = ["/api/company", "/api/company/evidence"] as const;
/** The query that makes a request of `path` complete. */
const memberOf = (path: (typeof PATHS)[number]): Record<string, string> => (path === "/api/company" ? {} : { member: "me" });
const answer = async (res: Response) => ({ status: res.status, cache: res.headers.get("cache-control"), body: (await res.json()) as unknown });
const refused = (status: number, error: string) => ({ status, cache: "no-store", body: { error } });

test.each(PATHS)("%s: signed out is 401; a role holder of another team, or of none, finds no such team", async (path) => {
  const w = await companyWorld();
  expect(await answer(await ask(w, w.askers.nobody, path, memberOf(path)))).toEqual(refused(401, "unauthorized"));
  expect(await answer(await ask(w, { Authorization: "Bearer not-a-token" }, path, memberOf(path)))).toEqual(refused(401, "unauthorized"));
  const res = await ask(w, w.askers.ownerOfA, path, { member: String(w.members.bea.memberId) });
  const text = await res.clone().text();
  expect(await answer(res)).toEqual(refused(404, "team not found"));
  expect(text).not.toContain("Borealis");
  expect(await answer(await ask(w, w.askers.owner, path, { team: "nope" }))).toEqual(refused(400, "invalid query"));
});

test.each(PATHS)("%s: `to` is one real date, no later than tomorrow by the server's clock", async (path) => {
  const w = await companyWorld();
  const asker = bearer(w.members.bea);
  for (const to of ["", "yesterday", "2026-13-01", "2026-02-30", "2026-12-3", "2026-12-05", "2027-01-01"]) {
    expect(await answer(await ask(w, asker, path, { ...memberOf(path), to }))).toEqual(refused(400, "invalid date"));
  }
  const without = await w.app.request(`${path}?team=${w.B.publicId}&member=me`, { headers: asker });
  expect(await answer(without)).toEqual(refused(400, "invalid date"));
  const twice = await w.app.request(`${path}?team=${w.B.publicId}&member=me&to=2026-12-03&to=2026-12-02`, { headers: asker });
  expect(await answer(twice)).toEqual(refused(400, "invalid query"));
  for (const to of ["2026-12-04", "2026-12-03", "2026-11-20"]) expect((await ask(w, asker, path, { ...memberOf(path), to })).status).toBe(200);
});

test.each(PATHS)("%s: `names` is absent or `off`", async (path) => {
  const w = await companyWorld();
  for (const names of ["on", "OFF", ""]) {
    expect(await answer(await ask(w, bearer(w.members.bob), path, { ...memberOf(path), names }))).toEqual(refused(400, "invalid query"));
  }
});

// Each statistics request takes 60 ms by the stopwatch, and a team has 100 ms a minute.
function busyWorld(): Promise<CompanyWorld> {
  let reading = 0;
  return companyWorld({ limits: testLimits(testCaps({ membersPerTeam: 9 }), { teamStatsMsPerMinute: 100 }), stopwatch: () => (reading += 60) });
}

test.each(PATHS)("%s: a team that used up its statistics time gets the busy answer, and the other team does not", async (path) => {
  const w = await busyWorld();
  const asker = bearer(w.members.bob);
  for (let i = 0; i < 2; i++) expect((await ask(w, asker, path, memberOf(path))).status).toBe(200);
  const res = await ask(w, asker, path, memberOf(path));
  expect(res.headers.get("retry-after")).toBe("60");
  expect(await answer(res)).toEqual({ status: 429, cache: "no-store", body: { error: "this team's statistics are busy; try again in a minute", limit: "team-stats" } });
  const ofA = await w.app.request("/api/company?to=2026-12-03&team=" + w.A.publicId, { headers: w.askers.ownerOfA });
  expect(ofA.status).toBe(200);
});

test("the company view and the dashboard's statistics spend one budget", async () => {
  const w = await busyWorld();
  const asker = bearer(w.members.bob);
  const stats = () => w.app.request("/api/stats?from=2026-11-01&to=2026-11-10&member=me", { headers: asker });
  expect((await stats()).status).toBe(200);
  expect((await ask(w, asker, "/api/company")).status).toBe(200);
  expect((await stats()).status).toBe(429);
  expect((await ask(w, asker, "/api/company")).status).toBe(429);
});

test.each(PATHS)("%s: a team past a bound of the company view gets the too large answer, with the text of that bound", async (path) => {
  const tooLarge = (error: string) => ({ status: 409, cache: "no-store", body: { error, limit: "stats" } });
  const days = await companyWorld({ companyBounds: { ...COMPANY_BOUNDS, memberDays: 25 } });
  expect(await answer(await ask(days, bearer(days.members.bob), path, memberOf(path)))).toEqual(tooLarge("this team is too large for the company view"));
  const plans = await companyWorld({ companyBounds: { ...COMPANY_BOUNDS, memberPlans: 2 } });
  expect(await answer(await ask(plans, bearer(plans.members.bob), path, memberOf(path)))).toEqual(
    tooLarge("this team's usage has too many different agents, models or accounts to show"),
  );
  const fits = await companyWorld({ companyBounds: { ...COMPANY_BOUNDS, memberDays: 26 } });
  expect((await ask(fits, bearer(fits.members.bob), path, memberOf(path))).status).toBe(200);
});

test("reading writes nothing: no row of the database changes over every kind of answer", async () => {
  const w = await companyWorld({ access: "members", stageNames: "members" });
  const changes = () => (w.db.prepare("select total_changes() as n").get() as { n: number }).n;
  const before = changes();
  for (const asker of [w.askers.owner, w.askers.viewer, bearer(w.members.bob), w.askers.ownerOfA, w.askers.nobody]) {
    for (const names of [{}, { names: "off" }] as Record<string, string>[]) {
      await ask(w, asker, "/api/company", names);
      await ask(w, asker, "/api/company/evidence", { member: String(w.members.bea.memberId), ...names });
    }
  }
  expect((await ask(w, w.askers.owner, "/api/company")).status).toBe(200);
  expect(changes()).toBe(before);
});
