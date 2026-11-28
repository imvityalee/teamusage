import { afterEach, beforeEach, expect, test } from "vitest";
import { allTeams } from "./operator-teams.js";
import { asUser, expectAnswer, manageWorld, notGithubSessions, PEOPLE, send, type ManageWorld, type Who } from "./manage.fixture.js";

const LIST = "/api/operator/teams";
/** The operator: eve, who has no role in any team; her GitHub id equals no team, user or member id of the world. */
const OPERATOR: Who = "eve";
/** The world's room for teams, a value of its own. */
const MAX_TEAMS = 37;

let w: ManageWorld;
let logged: string[];
beforeEach(async () => {
  logged = [];
  w = await manageWorld({ operators: new Set([PEOPLE[OPERATOR].githubId]), maxTeams: MAX_TEAMS, logError: (line) => logged.push(line) });
});
afterEach(() => {
  for (const name of [w.A.name, w.B.name]) expect(logged.join("\n")).not.toContain(name);
});

/** The answer's status, the headers that matter and its body. */
const answerOf = async (res: Response) => ({
  status: res.status,
  cacheControl: res.headers.get("cache-control"),
  contentType: res.headers.get("content-type"),
  body: await res.json(),
});

test("without a GitHub session the list is refused with 401", async () => {
  // Nobody, a machine token of `B` and a member's session of `B`.
  for (const headers of notGithubSessions(w)) await expectAnswer(await send(w, "GET", LIST, undefined, headers), 401, "unauthorized");
});

test("a GitHub user who is not an operator gets the answer of a path that does not exist", async () => {
  const unknownPath = await answerOf(await asUser(w, OPERATOR, "/api/operator/nothing"));
  expect(unknownPath).toEqual({ status: 404, cacheControl: "no-store", contentType: "application/json", body: { error: "not found" } });
  // The owner of `B`, then the owner of the largest team, `A`.
  for (const who of ["bob", "ann"] as const) expect(await answerOf(await asUser(w, who, LIST))).toEqual(unknownPath);
});

test("the operator, who has no team, gets every team and the server's room for teams", async () => {
  const res = await asUser(w, OPERATOR, LIST);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const body = (await res.json()) as { teams: { id: string }[]; maxTeams: number };
  expect(body).toEqual({ teams: allTeams(w.db), maxTeams: MAX_TEAMS });
  expect(body.teams.map((t) => t.id)).toEqual([w.B.publicId, w.A.publicId]);
});

test("an operator who also owns a team gets the list", async () => {
  const v = await manageWorld({ operators: new Set([PEOPLE.bob.githubId]) });
  const res = await asUser(v, "bob", LIST);
  expect(res.status).toBe(200);
  expect(((await res.json()) as { teams: unknown[] }).teams).toHaveLength(2);
});

test("the list answers no POST", async () => {
  await expectAnswer(await asUser(w, OPERATOR, LIST, { method: "POST", body: {} }), 404, "not found");
});
