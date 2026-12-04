import { expect } from "vitest";
import type { Group } from "./groups.js";
import { heldRequest, PUBLIC, settle } from "./hosted.fixture.js";
import { asUser, everythingOf, manageWorld, PEOPLE, removeRoleRow, send, type ManageWorld, type Who } from "./manage.fixture.js";
import { handOver } from "./team-roles.js";

// The world and the requests of the tests of the company view's write routes: groups, a member's group, seat prices.

export const groupsPath = (team: { publicId: string }, id?: number | string): string =>
  `/api/teams/${team.publicId}/groups${id === undefined ? "" : `/${id}`}`;
export const memberPath = (team: { publicId: string }, id: number | string): string => `/api/teams/${team.publicId}/members/${id}`;
export const pricesPath = (team: { publicId: string }): string => `/api/teams/${team.publicId}/seat-prices`;

/** What team `A` pays; the tests of `B` never send these values. */
export const PRICES_A = [
  { planKey: "claude:team_premium", usdMonth: 111 },
  { planKey: "codex:business", usdMonth: 22.5 },
];

export type WriteWorld = ManageWorld & {
  /** `A`'s groups; its first member is in `ops`. */
  groupsA: { ops: Group; lab: Group };
  /** `B`'s one group, with nobody in it. */
  dev: Group;
};

/** Sends a set-up request that must answer `status`; returns its parsed body. */
async function setUp<T>(w: ManageWorld, who: Who, method: string, path: string, body: unknown, status: number): Promise<T> {
  const res = await asUser(w, who, path, { method, body });
  if (res.status !== status) throw new Error(`${method} ${path} answered ${res.status}`);
  return (await res.json()) as T;
}

/** Adds a group to `team` as `who` through the route. */
export async function newGroup(w: ManageWorld, who: Who, team: { publicId: string }, body: { name: string; headcount?: number | null }): Promise<Group> {
  return (await setUp<{ group: Group }>(w, who, "POST", groupsPath(team), body, 201)).group;
}

/**
 * The management world with what the company view's owner types, all through the routes: `A` has the groups Ops (12
 * people) and Lab, its first member in Ops, and the prices `PRICES_A`; then `B` gets the group Dev (40 people). No
 * group of `B` has the id of a team or of a group of `A`.
 */
export async function writeWorld(): Promise<WriteWorld> {
  const w = await manageWorld();
  const ops = await newGroup(w, "ann", w.A, { name: "Ops", headcount: 12 });
  const lab = await newGroup(w, "ann", w.A, { name: "Lab" });
  await setUp(w, "ann", "PATCH", memberPath(w.A, w.A.members[0]!.memberId), { groupId: ops.id }, 200);
  await setUp(w, "ann", "PUT", pricesPath(w.A), { prices: PRICES_A }, 200);
  const dev = await newGroup(w, "bob", w.B, { name: "Dev", headcount: 40 });
  return { ...w, groupsA: { ops, lab }, dev };
}

/** Every row of both teams, to compare before and after a request that must change nothing. */
export const bothTeams = (w: ManageWorld) => ({ A: everythingOf(w.db, w.A.id), B: everythingOf(w.db, w.B.id) });

/** A write as it is sent to a route: its method, its path and its body, if it has one. */
export type Write = { method: string; path: string; body?: unknown };

/** The credentials that are not a GitHub session with a role: none, each team's machine token and each team's member session. */
const noGithubSession = (w: ManageWorld): Record<string, string>[] => [
  {},
  { Authorization: `Bearer ${w.B.sam.one.token}` },
  { Authorization: `Bearer ${w.A.members[0]!.one.token}` },
  { Cookie: w.B.sam.session },
  { Cookie: w.A.memberSession },
];

/** Each write is 401 with no credential, a machine's token and a member's session, and changes no row of either team. */
export async function expectSignedOutRefused(w: ManageWorld, writes: Write[]): Promise<void> {
  const before = bothTeams(w);
  for (const write of writes) {
    for (const headers of noGithubSession(w)) {
      const res = await send(w, write.method, write.path, write.body, { Origin: PUBLIC, ...headers });
      expect(res.status, `${write.method} ${Object.keys(headers).join()}`).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ error: "unauthorized" });
    }
  }
  expect(bothTeams(w)).toEqual(before);
}

/** Each write sent as `who` without the server's Origin, or with another, is 403 and changes no row of either team. */
export async function expectCrossSiteRefused(w: ManageWorld, who: Who, writes: Write[]): Promise<void> {
  const before = bothTeams(w);
  const origins: Record<string, string>[] = [{}, { Origin: "https://elsewhere.example" }];
  for (const write of writes) {
    for (const origin of origins) {
      const res = await send(w, write.method, write.path, write.body, { Cookie: w.cookies[who], ...origin });
      expect(res.status, write.method).toBe(403);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ error: "cross-site request refused" });
    }
  }
  expect(bothTeams(w)).toEqual(before);
}

/** Each request sent as `who` is refused with `status` and `error`, and changes no row of either team. */
export async function expectRefused(w: ManageWorld, who: Who, writes: Write[], status: number, error: string): Promise<void> {
  const before = bothTeams(w);
  for (const write of writes) {
    const res = await asUser(w, who, write.path, { method: write.method, body: write.body });
    expect(res.status, `${who} ${write.method} ${JSON.stringify(write.body)}`).toBe(status);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error });
  }
  expect(bothTeams(w)).toEqual(before);
}

/** How a caller's role goes while their request waits, and the refusal they then get. */
export type RoleLoss = { who: Who; lose: () => void; status: number; error: string };

/** An admin or a viewer of the world loses every role, and is then answered as a caller with none. */
export const losesRole = (w: ManageWorld, who: Who): RoleLoss => ({ who, lose: () => removeRoleRow(w, who), status: 404, error: "team not found" });

/** `B`'s owner bob hands the team to its admin cyd, and is then an admin. */
export const bobHandsOver = (w: ManageWorld): RoleLoss => ({
  who: "bob",
  lose: () => handOver(w.db, w.B.id, PEOPLE.bob.githubId, PEOPLE.cyd.githubId),
  status: 403,
  error: "your role does not allow this",
});

/**
 * The role is read after the body: the caller's role goes while the handler waits for the body of the write; they get
 * the refusal of the role they have left, and no row of either team changes after the role did.
 */
export async function expectRoleReadAfterBody(w: ManageWorld, loss: RoleLoss, write: Required<Write>): Promise<void> {
  const held = heldRequest(w.app, write.path, {
    method: write.method,
    text: JSON.stringify(write.body),
    headers: { "Content-Type": "application/json", Cookie: w.cookies[loss.who], Origin: PUBLIC },
  });
  await settle();                                                     // the handler now waits for the body
  loss.lose();
  const before = bothTeams(w);
  held.finish();
  const res = await held.answer;
  expect(res.status).toBe(loss.status);
  expect(await res.json()).toEqual({ error: loss.error });
  expect(bothTeams(w)).toEqual(before);
}
