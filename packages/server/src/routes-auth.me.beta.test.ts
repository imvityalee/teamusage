import { expect, test } from "vitest";
import { hostedApp, hostedTeam, machineClient, memberSignIn, signIn } from "./hosted.fixture.js";

// What /api/me tells a person about creating a team during the beta: about the asker only, the contact only to an
// unlisted GitHub user.

const USERS = {
  "code-lia": { id: 7101, login: "lia" },
  "code-oto": { id: 7102, login: "oto" },
  "code-una": { id: 7103, login: "una" },
};
const CONTACT = "owner@example.com";

const world = (over: Parameters<typeof hostedApp>[0] = {}) =>
  hostedApp({ users: USERS, teamCreators: new Set([7101]), operators: new Set([7102]), betaContact: CONTACT, ...over });
const meOf = async (w: ReturnType<typeof world>, code: string) =>
  (await w.app.request("/api/me", { headers: { Cookie: await signIn(w.app, code) } })).json();

test("a listed person may create a team and is given no contact", async () => {
  const answer = (await meOf(world(), "code-lia")) as Record<string, unknown>;
  expect(answer).toEqual({ kind: "user", githubId: 7101, login: "lia", teams: [], mayCreateTeam: true });
  expect("betaContact" in answer).toBe(false);
});

test("an operator who is not listed may create a team and is given no contact", async () => {
  const answer = (await meOf(world(), "code-oto")) as Record<string, unknown>;
  expect(answer.mayCreateTeam).toBe(true);
  expect("betaContact" in answer).toBe(false);
});

test("an unlisted person may not, and is given the contact", async () => {
  expect(await meOf(world(), "code-una")).toEqual({ kind: "user", githubId: 7103, login: "una", teams: [], mayCreateTeam: false, betaContact: CONTACT });
});

test("an unlisted person is given null when the owner set no contact", async () => {
  const answer = await meOf(world({ betaContact: null }), "code-una");
  expect(answer).toEqual({ kind: "user", githubId: 7103, login: "una", teams: [], mayCreateTeam: false, betaContact: null });
});

test("with every account allowed, nobody is given the contact", async () => {
  const answer = (await meOf(world({ teamCreators: "anyone" }), "code-una")) as Record<string, unknown>;
  expect(answer.mayCreateTeam).toBe(true);
  expect("betaContact" in answer).toBe(false);
});

test("no answer holds the list or another person's id", async () => {
  const w = world();
  for (const code of ["code-lia", "code-oto", "code-una"]) {
    const text = JSON.stringify(await meOf(w, code));
    const own = USERS[code as keyof typeof USERS].id;
    for (const other of Object.values(USERS).filter((u) => u.id !== own)) expect(text).not.toContain(String(other.id));
  }
});

test("a member's answer is unchanged", async () => {
  const w = world();
  const { team, code } = hostedTeam(w.db, { githubId: 7101, login: "lia" }, "members", "Acme");
  const machine = await machineClient(() => w.app, () => code).register();
  const { token, memberId } = (await machine.json()) as { token: string; memberId: number };
  const answer = await w.app.request("/api/me", { headers: { Cookie: await memberSignIn(w.app, token) } });
  expect(await answer.json()).toEqual({ kind: "member", team: { id: team.publicId, name: "Acme" }, memberId });
});

test("a signed-out visitor still gets 401", async () => {
  const res = await world().app.request("/api/me");
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: "unauthorized" });
});
