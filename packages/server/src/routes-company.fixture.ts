import { ACTIVE_DAY_TOKENS, addDays } from "@teamusage/shared";
import type { Hono } from "hono";
import { goodReg, MID, record } from "./app.fixture.js";
import { buildCompany, type CompanyModel } from "./company-model.js";
import type { Db } from "./db.js";
import { addGroup, setMemberGroup } from "./groups.js";
import { teamByPublicId, type DashboardAccess, type StageNames } from "./hosted-teams.js";
import { grantRole, hostedApp, machineIdOf, postFromPage, signIn, type HostedAppOptions } from "./hosted.fixture.js";
import { replaceSeatPrices } from "./seat-prices.js";

/** The date every request asks about, and the server's clock: noon of that day. */
export const TO = "2026-12-03";
export const NOW = Date.parse(`${TO}T12:00:00.000Z`);

const ACME = { kind: "team", org: "Acme", plan: "team_premium" };
/** The email and the machine id that a member of each team has. */
const SAME_EMAIL = "same.person@example.com";

/** The GitHub users, by the callback code that signs each in. No GitHub id is a team's or a member's id. */
const USERS = {
  "code-amy": { id: 9101, login: "amy" },
  "code-olga": { id: 9102, login: "olga" },
  "code-adam": { id: 9103, login: "adam" },
  "code-vera": { id: 9104, login: "vera" },
};

/** Team B's people. Bea's work counts are numbers found nowhere else in an answer. */
export const PEOPLE = {
  bea: { name: "Beatrix Quillon", email: SAME_EMAIL },
  bob: { name: "Bogdan Yarrow", email: "bogdan.yarrow@example.com" },
  cy: { name: "Cyprian Vale", email: "cyprian.vale@example.com" },
  di: { name: "Dinara Osei", email: "dinara.osei@example.com" },
} as const;
export type PersonKey = keyof typeof PEOPLE;
export const BEAS_WORK = { sessions: 7771, edits: 7772, linesAdded: 7774, linesAddedExisting: 7773, linesRemoved: 7775 };
export const BOBS_WORK = { sessions: 3, edits: 41, linesAdded: 52, linesAddedExisting: 13, linesRemoved: 6 };
export const BEAS_CLIENT = "0.5.0";
export const B_SEAT_PRICE = 125;

/** Values of team A, none of which an answer about team B may hold. */
const OF_A = { team: "Aurora Quillfeather Collective", ottoline: "Ottoline Quaxley", thaddeus: "Thaddeus Wrenfield", group: "Zephyr Cartographers", edits: 918273, price: 64321, client: "0.4.9" };

export type Asker = Record<string, string>;
type Member = { memberId: number; token: string };
export type CompanyWorld = {
  db: Db;
  app: Hono;
  A: { id: number; publicId: string };
  B: { id: number; publicId: string };
  members: Record<PersonKey, Member>;
  /** B's owner, admin and viewer, the owner of A, and nobody. */
  askers: Record<"owner" | "admin" | "viewer" | "ownerOfA" | "nobody", Asker>;
  /** Every value of team A that could show in an answer. */
  ofA: string[];
};

export const bearer = (member: Member): Asker => ({ Authorization: `Bearer ${member.token}` });

/** The parsed body of a set-up request that must answer `status`. */
async function answered<T>(res: Promise<Response>, status: number): Promise<T> {
  const answer = await res;
  if (answer.status !== status) throw new Error(`a set-up request answered ${answer.status}`);
  return (await answer.json()) as T;
}

async function createTeam(db: Db, app: Hono, cookie: string, name: string, dashboardAccess: DashboardAccess) {
  const created = await answered<{ team: { id: string }; code: string }>(postFromPage(app, "/api/teams", { name, dashboardAccess }, { Cookie: cookie }), 201);
  return { id: teamByPublicId(db, created.team.id)!.id, publicId: created.team.id, code: created.code };
}

const join = (app: Hono, code: string, person: { name: string; email: string }, machineId: string): Promise<Member> =>
  answered(postFromPage(app, "/api/register", goodReg({ inviteCode: code, ...person, machineId, machineLabel: "laptop" })), 200);

/** `count` active days in a row, the last of them `to`, on the company's account. */
const activeDays = (count: number, to: string, input: number = ACTIVE_DAY_TOKENS) =>
  Array.from({ length: count }, (_, i) => record({ date: addDays(to, -i), model: "opus", input, output: 0, cacheCreate: 0, cacheRead: 0, total: input, account: ACME }));

/** One sync of `member`: usage records, and work counts of the last day when `work` is given. */
async function sync(app: Hono, member: Member, records: unknown[], work?: Record<string, number>, clientVersion?: string): Promise<void> {
  const activity = work && [{ date: TO, agent: "claude", account: ACME, ...work }];
  const headers = { ...bearer(member), ...(clientVersion === undefined ? {} : { "User-Agent": `teamusage/${clientVersion}` }) };
  await answered(postFromPage(app, "/api/usage", { records, activity }, headers), 200);
}

export type CompanyWorldOptions = Omit<HostedAppOptions, "users" | "now"> & { access?: DashboardAccess; stageNames?: StageNames };

/**
 * Two hosted teams at noon of `TO`. Team B is the one asked about: `access` and `stageNames` are its settings. Bea
 * (daily, alone in Design, a company seat, a client that names its version) and Bob (two active days) sent work counts;
 * Cy was last seen 13 days ago and Di 44; the three are Engineering. Team A was made first, so no member id of B is a
 * team id; its Ottoline has Bea's email and machine id, and its numbers, group, price and names are larger and its own.
 */
export async function companyWorld(o: CompanyWorldOptions = {}): Promise<CompanyWorld> {
  const { access = "members", stageNames = "admins", ...appOptions } = o;
  const { db, app } = hostedApp({ ...appOptions, users: USERS, now: () => NOW });
  const cookieOf = async (code: keyof typeof USERS): Promise<Asker> => ({ Cookie: await signIn(app, code) });
  const [amy, olga] = [await cookieOf("code-amy"), await cookieOf("code-olga")];

  const A = await createTeam(db, app, amy.Cookie!, OF_A.team, "members");
  const ottoline = await join(app, A.code, { name: OF_A.ottoline, email: SAME_EMAIL }, MID);
  const thaddeus = await join(app, A.code, { name: OF_A.thaddeus, email: "thaddeus.wrenfield@example.com" }, machineIdOf(2));
  await sync(app, ottoline, activeDays(28, TO, 9 * ACTIVE_DAY_TOKENS), { sessions: 9, edits: OF_A.edits, linesAdded: 8, linesAddedExisting: 7, linesRemoved: 6 }, OF_A.client);
  await sync(app, thaddeus, activeDays(3, addDays(TO, -40)));
  setMemberGroup(db, A.id, ottoline.memberId, addGroup(db, A.id, { name: OF_A.group, headcount: 88 }).id);
  replaceSeatPrices(db, A.id, [{ planKey: "claude:team_premium", usdMonth: OF_A.price }]);

  const B = await createTeam(db, app, olga.Cookie!, "Borealis Zephyrine Guild", access);
  // The route that changes this setting is not built yet; this is the statement it will run.
  db.prepare("update teams set stage_names = ? where id = ?").run(stageNames, B.id);
  const bea = await join(app, B.code, PEOPLE.bea, MID);
  const bob = await join(app, B.code, PEOPLE.bob, machineIdOf(2));
  const cy = await join(app, B.code, PEOPLE.cy, machineIdOf(3));
  const di = await join(app, B.code, PEOPLE.di, machineIdOf(4));
  await sync(app, bea, activeDays(22, TO), BEAS_WORK, BEAS_CLIENT);
  await sync(app, bob, activeDays(2, TO), BOBS_WORK);
  await sync(app, cy, activeDays(1, addDays(TO, -13)));
  await sync(app, di, activeDays(1, addDays(TO, -44)));
  setMemberGroup(db, B.id, bea.memberId, addGroup(db, B.id, { name: "Design", headcount: 5 }).id);
  const engineering = addGroup(db, B.id, { name: "Engineering", headcount: 3 }).id;
  for (const member of [bob, cy, di]) setMemberGroup(db, B.id, member.memberId, engineering);
  replaceSeatPrices(db, B.id, [{ planKey: "claude:team_premium", usdMonth: B_SEAT_PRICE }]);
  grantRole(db, B.id, { githubId: USERS["code-adam"].id, login: "adam" }, "admin");
  grantRole(db, B.id, { githubId: USERS["code-vera"].id, login: "vera" }, "viewer");

  const askers = { owner: olga, admin: await cookieOf("code-adam"), viewer: await cookieOf("code-vera"), ownerOfA: amy, nobody: {} };
  return { db, app, A, B, members: { bea, bob, cy, di }, askers, ofA: [...Object.values(OF_A).map(String), A.publicId] };
}

/** `GET path` of the company API as `asker`, about team B on `TO` unless `query` says otherwise. */
export async function ask(w: CompanyWorld, asker: Asker, path: "/api/company" | "/api/company/evidence", query: Record<string, string> = {}): Promise<Response> {
  const params = new URLSearchParams({ team: w.B.publicId, to: TO, ...query });
  return w.app.request(`${path}?${params}`, { headers: asker });
}

/** Every value held under the key `memberId` anywhere in `value`. */
export function memberIdsIn(value: unknown): number[] {
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, held]) => (key === "memberId" ? [held as number] : memberIdsIn(held)));
}

/** The names and emails of B's people other than `but`, and Bea's work counts: what a view without names never holds. */
export function namesBut(but?: PersonKey): string[] {
  const others = (Object.keys(PEOPLE) as PersonKey[]).filter((key) => key !== but);
  return [...others.flatMap((key) => [PEOPLE[key].name, PEOPLE[key].email]), ...Object.values(BEAS_WORK).map(String)];
}

/** Team B's whole view as the builders give it, and the same as an answer carries it. */
export const builtFor = (w: CompanyWorld): CompanyModel => buildCompany(w.db, w.B.id, TO, { scoreAccounts: "all" });
export const asSent = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
