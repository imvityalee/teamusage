import { expect, test } from "vitest";
import { hostedApp, PUBLIC, signIn } from "./hosted.fixture.js";
import { MAX_TEAMS_PER_USER } from "./hosted-teams.js";

// The beta gate on POST /api/teams: who may create a team, and that a refusal comes before the body is read.

const USERS = {
  "code-lia": { id: 7101, login: "lia" },
  "code-oto": { id: 7102, login: "oto" },
  "code-una": { id: 7103, login: "una" },
};
const LISTED = 7101;
const OPERATOR = 7102;
const good = { name: "Acme", dashboardAccess: "members" };
const APPROVAL = { error: "team creation is by approval" };

/** A hosted app where only lia is listed and only oto is an operator, unless `over` says otherwise. */
const world = (over: Parameters<typeof hostedApp>[0] = {}) =>
  hostedApp({ users: USERS, teamCreators: new Set([LISTED]), operators: new Set([OPERATOR]), ...over });
type World = ReturnType<typeof world>;

const create = (w: World, cookie: string, body: unknown = good) =>
  w.app.request("/api/teams", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "Content-Type": "application/json", Cookie: cookie, Origin: PUBLIC },
  });
const teamCount = (w: World) => w.db.prepare("select count(*) as n from teams").get();

test("a listed account creates a team", async () => {
  const w = world();
  expect((await create(w, await signIn(w.app, "code-lia"))).status).toBe(201);
  expect(teamCount(w)).toEqual({ n: 1 });
});

test("an operator who is not listed creates a team", async () => {
  const w = world();
  expect((await create(w, await signIn(w.app, "code-oto"))).status).toBe(201);
});

test("with every account allowed, an account on no list creates a team", async () => {
  const w = world({ teamCreators: "anyone" });
  expect((await create(w, await signIn(w.app, "code-una"))).status).toBe(201);
});

test("an account on no list is refused with 403 and no team row", async () => {
  const w = world();
  const res = await create(w, await signIn(w.app, "code-una"));
  expect(res.status).toBe(403);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual(APPROVAL);
  expect(teamCount(w)).toEqual({ n: 0 });
});

test("with an empty list only the operators create a team", async () => {
  const w = world({ teamCreators: new Set() });
  expect((await create(w, await signIn(w.app, "code-lia"))).status).toBe(403);
  expect((await create(w, await signIn(w.app, "code-oto"))).status).toBe(201);
});

test("the refusal comes before the body is read: an invalid or unreadable body still answers 403", async () => {
  const w = world();
  const cookie = await signIn(w.app, "code-una");
  for (const body of [{ name: "" }, {}, "{nope", "[1]"]) {
    const res = await create(w, cookie, body);
    expect(res.status, JSON.stringify(body)).toBe(403);
    expect(await res.json()).toEqual(APPROVAL);
  }
  expect(teamCount(w)).toEqual({ n: 0 });
});

test("a listed account with an invalid body still answers 400", async () => {
  const w = world();
  const res = await create(w, await signIn(w.app, "code-lia"), { name: "" });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid name" });
});

test("the origin and the session are checked before the list", async () => {
  const w = world();
  const cookie = await signIn(w.app, "code-una");
  const foreign = await w.app.request("/api/teams", { method: "POST", body: JSON.stringify(good), headers: { Cookie: cookie, Origin: "https://evil.example" } });
  expect(foreign.status).toBe(403);
  expect(await foreign.json()).toEqual({ error: "cross-site request refused" });
  expect((await create(w, "")).status).toBe(401);
});

test("a listed account still meets the per-account limit and the service limit", async () => {
  const w = world({ maxTeams: MAX_TEAMS_PER_USER + 1 });
  const cookie = await signIn(w.app, "code-lia");
  for (let i = 1; i <= MAX_TEAMS_PER_USER; i++) expect((await create(w, cookie, { ...good, name: `T${i}` })).status).toBe(201);
  const sixth = await create(w, cookie);
  expect(sixth.status).toBe(409);
  expect(await sixth.json()).toEqual({ error: `you already own ${MAX_TEAMS_PER_USER} teams` });

  expect((await create(w, await signIn(w.app, "code-oto"))).status).toBe(201);
  const full = await create(w, await signIn(w.app, "code-oto"));
  expect(full.status).toBe(503);
  expect(await full.json()).toEqual({ error: "sign-ups are paused" });
});

test("refused requests count toward no limit", async () => {
  const w = world({ maxTeams: 1 });
  const unlisted = await signIn(w.app, "code-una");
  for (let i = 0; i < MAX_TEAMS_PER_USER + 1; i++) expect((await create(w, unlisted)).status).toBe(403);
  expect(teamCount(w)).toEqual({ n: 0 });
  expect((await create(w, await signIn(w.app, "code-lia"))).status).toBe(201);
});

test("requests open together from an account on no list all fail and leave no row", async () => {
  const w = world();
  const cookie = await signIn(w.app, "code-una");
  const answers = await Promise.all(Array.from({ length: 4 }, () => create(w, cookie)));
  expect(answers.map((a) => a.status)).toEqual([403, 403, 403, 403]);
  expect(teamCount(w)).toEqual({ n: 0 });
});
