import type { Hono } from "hono";
import { goodReg, record } from "./app.fixture.js";
import { createApp } from "./app.js";
import type { AppOptions } from "./app-context.js";
import { now, openDb, type Db } from "./db.js";
import type { GithubClient, GithubUser } from "./github.js";
import { createHostedTeam, hostedTeamCodes, type DashboardAccess, type Role } from "./hosted-teams.js";
import type { Failing } from "./service-status.js";
import type { TeamCreators } from "./team-creators.js";
import type { TeamLimits } from "./team-limits.js";
import { ensureUser } from "./users.js";

/** The hosted test server's own origin. */
export const PUBLIC = "https://teamusage.example";
/** The hosted test server's code key. */
export const KEY = Buffer.alloc(32, 7);
/** The GitHub users the fixture's fake GitHub knows unless a test gives its own, by the callback code that signs each in. */
const USERS: Record<string, GithubUser> = {
  "code-ann": { id: 1, login: "ann" },
  "code-bob": { id: 2, login: "bob" },
  "code-eve": { id: 3, login: "eve" },
};

export type FakeGithub = GithubClient & { calls: { code: string; verifier: string }[] };

/**
 * A GitHub that knows `users` by callback code and records every `fetchUser` call. Like GitHub, it takes a code
 * once: GitHub issues a fresh code for each sign-in, so here a code is taken once per sign-in's verifier.
 */
export function fakeGithub(users: Record<string, GithubUser>): FakeGithub {
  const calls: FakeGithub["calls"] = [];
  const exchanged = new Set<string>();
  return {
    calls,
    authorizeUrl: ({ state, challenge }) => `https://github.test/authorize?state=${state}&challenge=${challenge}`,
    fetchUser: async (a) => {
      calls.push(a);
      const key = `${a.code} ${a.verifier}`;
      const user = users[a.code];
      if (user === undefined || exchanged.has(key)) return null;
      exchanged.add(key);
      return user;
    },
  };
}

/** A GitHub user as the team helpers name one. */
type Person = { githubId: number; login: string };

/** Creates a team owned by `owner`, sealed with the fixture's key; it is named after the owner unless `name` is given. */
export const hostedTeam = (db: Db, owner: Person, dashboardAccess: DashboardAccess, name = owner.login) =>
  createHostedTeam(db, { name, dashboardAccess, owner, codeKey: KEY, maxTeams: 200 });

/** Gives `user` the `role` in team `teamId`, creating the user's row when it has none. */
export function grantRole(db: Db, teamId: number, user: Person, role: Role): void {
  db.prepare("insert into team_roles (team_id, user_id, role, created_at) values (?, ?, ?, ?)").run(teamId, ensureUser(db, user).id, role, now());
}

/**
 * What a test may give a hosted app; `limits` may be made from the database the app opens, `users` replaces the
 * GitHub users its fake GitHub knows, `db` is an existing database to open the app on, `codeKey` replaces the code key,
 * `operators` are the GitHub ids of the service's operators (none unless given), `teamCreators` and `betaContact` the beta gate's
 * settings (open to every account, with no contact, unless given: the tests of other rules need not be listed) and `status` is what GET /api/status
 * reports failing (nothing unless given).
 */
export type HostedAppOptions = Pick<AppOptions, "clientKey" | "logError" | "now" | "stopwatch" | "removal" | "companyBounds"> & {
  limits?: AppOptions["limits"] | ((db: Db) => AppOptions["limits"]);
  maxTeams?: number;
  operators?: ReadonlySet<number>;
  teamCreators?: TeamCreators;
  betaContact?: string | null;
  users?: Record<string, GithubUser>;
  db?: Db;
  codeKey?: Buffer;
  status?: () => Failing[];
};

/** A hosted app on `o.db` or a fresh in-memory database, with the fake GitHub it signs users in with. */
export function hostedApp(o: HostedAppOptions = {}) {
  const db = o.db ?? openDb(":memory:");
  const github = fakeGithub(o.users ?? USERS);
  const app = createApp(db, {
    teamForCode: hostedTeamCodes(db),
    clientKey: o.clientKey,
    logError: o.logError,
    limits: typeof o.limits === "function" ? o.limits(db) : o.limits,
    now: o.now,
    stopwatch: o.stopwatch,
    removal: o.removal,
    companyBounds: o.companyBounds,
    hosted: { github, publicUrl: PUBLIC, codeKey: o.codeKey ?? KEY, maxTeams: o.maxTeams ?? 200, operators: o.operators ?? new Set(), teamCreators: o.teamCreators ?? "anyone", betaContact: o.betaContact ?? null, status: o.status ?? (() => []) },
  });
  return { db, app, github };
}

/** The connection a request arrives on, as the Node server passes it (`from` of main.fixture.ts); an app of `hostedApp` reads none. */
type Connection = Parameters<Hono["request"]>[2];

/**
 * A JSON POST from the server's own pages, which send its origin (`PUBLIC`, or `at.origin` for a server with another
 * address), over `at.conn`; a string body is sent as it is.
 */
export const postFromPage = async (
  app: Hono,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
  at: { origin?: string; conn?: Connection } = {},
): Promise<Response> =>
  app.request(path, {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "Content-Type": "application/json", Origin: at.origin ?? PUBLIC, ...headers },
  }, at.conn);

/** The `name=value` pair of the cookie `name` that the response sets; "" when it sets none. */
export const cookieOf = (res: Response, name: string): string =>
  new RegExp(`${name}=[^;]*`).exec(res.headers.get("set-cookie") ?? "")?.[0] ?? "";

/** True when the response expires `tu_oauth` on the path it was set for. */
export const clearsOauth = (res: Response): boolean =>
  /tu_oauth=;[^,]*Max-Age=0;[^,]*Path=\/auth\/github/.test(res.headers.get("set-cookie") ?? "");

/**
 * Follows `startPath`, then calls the callback with the GitHub callback `code`, the state and `tu_oauth` cookie the start
 * gave, and the browser's other cookies `headers.Cookie`; returns the callback's answer.
 */
export async function finishSignIn(app: Hono, startPath: string, code: string, headers: { Cookie?: string } = {}): Promise<Response> {
  const start = await app.request(startPath);
  const state = new URL(start.headers.get("location") ?? "").searchParams.get("state") ?? "";
  const cookie = [headers.Cookie, cookieOf(start, "tu_oauth")].filter(Boolean).join("; ");
  return app.request(`/auth/github/callback?code=${encodeURIComponent(code)}&state=${state}`, { headers: { Cookie: cookie } });
}

/** Signs in through start and callback with the GitHub callback `code` from a browser holding `headers.Cookie`; returns the `tu_session` cookie. */
export async function signIn(app: Hono, code: string, headers: { Cookie?: string } = {}): Promise<string> {
  const res = await finishSignIn(app, "/auth/github/start", code, headers);
  const session = cookieOf(res, "tu_session");
  if (!session) throw new Error(`signing in with ${code} failed`);
  return session;
}

/** Asks for a sign-in link as the machine `token`, over `conn`. */
export const askForLink = async (app: Hono, token: string, conn?: Connection): Promise<Response> =>
  app.request("/api/dashboard-link", { method: "POST", headers: { Authorization: `Bearer ${token}` } }, conn);

/** Asks for a sign-in link as the machine `token`; returns the link's token. */
export async function dashboardLinkToken(app: Hono, token: string): Promise<string> {
  const linked = await askForLink(app, token);
  if (linked.status !== 200) throw new Error(`asking for a sign-in link answered ${linked.status}`);
  return ((await linked.json()) as { path: string }).path.slice("/open#".length);
}

/** Signs a browser in as the machine `token`'s member: asks for a link and opens it; returns the `tu_session` cookie. */
export async function memberSignIn(app: Hono, token: string): Promise<string> {
  const opened = await postFromPage(app, "/api/dashboard-link/open", { token: await dashboardLinkToken(app, token) });
  const session = cookieOf(opened, "tu_session");
  if (!session) throw new Error(`opening a sign-in link answered ${opened.status}`);
  return session;
}

/**
 * Sends a request whose body the test finishes later. It carries Content-Length, as a real client's request does, so the
 * handler runs up to its wait for the body (without the header Hono's body limit reads the whole body first).
 */
export function heldRequest(
  app: Hono,
  path: string,
  a: { method: string; text: string; headers: Record<string, string> },
): { answer: Promise<Response>; finish: () => void } {
  const bytes = new TextEncoder().encode(a.text);
  let finish = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      finish = () => {
        controller.enqueue(bytes);
        controller.close();
      };
    },
  });
  const request = new Request(new URL(path, PUBLIC), {
    method: a.method,
    body,
    duplex: "half",
    headers: { ...a.headers, "Content-Length": String(bytes.length) },
  } as RequestInit);
  return { answer: Promise.resolve(app.request(request)), finish: () => finish() };
}

/** Lets every handler that is running reach its next wait. */
export const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** Sends an upload of `records` as the machine `token` and holds it while the handler waits for its body. */
export async function heldUpload(app: Hono, token: string, records: unknown[]): Promise<ReturnType<typeof heldRequest>> {
  const held = heldRequest(app, "/api/usage", { method: "POST", text: JSON.stringify({ records }), headers: { Authorization: `Bearer ${token}` } });
  await settle();                                                     // the handler now waits for the body
  return held;
}

/** Caps for a test's team, each a value of its own, with room on the volume unless `over` says otherwise. */
export const testCaps = (over: Partial<TeamLimits> = {}): TeamLimits => ({
  membersPerTeam: 5, machinesPerMember: 6, rowsPerMachine: 1000, rowsPerTeam: 1001, rowsAddedPerDay: 1002, storageLow: () => false, ...over,
});

/**
 * A hosted app's limits for a test: `team` as given, three uploads a minute per machine, and each team budget and the
 * days a team keeps out of the way unless `over` sets them.
 */
export const testLimits = (team: TeamLimits, over: Partial<NonNullable<AppOptions["limits"]>> = {}): NonNullable<AppOptions["limits"]> => ({
  team,
  uploadsPerMinute: 3,
  teamUploadRecordsPerMinute: 1_000_000,
  teamStatsMsPerMinute: 2_000_000,
  usageDaysKept: 100_000,
  ...over,
});

/** A valid machine id for machine `n`: its hex digits padded with zeros to 32. */
export const machineIdOf = (n: number): string => n.toString(16).padStart(32, "0");

/** `n` records of different models, numbered from `from`. */
export const recordsOf = (n: number, from = 0): ReturnType<typeof record>[] => Array.from({ length: n }, (_, i) => record({ model: `m${from + i}` }));

/** What a machine does against a hosted app and a team's invite code, both read when a call is made, so a test may replace them. */
export function machineClient(app: () => Hono, code: () => string) {
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => postFromPage(app(), path, body, headers);
  const register = (over: Record<string, unknown> = {}) => post("/api/register", goodReg({ inviteCode: code(), ...over }));
  const join = async (over: Record<string, unknown> = {}) => ((await (await register(over)).json()) as { token: string }).token;
  const uploadRaw = (token: string, text: string) => post("/api/usage", text, { Authorization: `Bearer ${token}` });
  const upload = (token: string, records: unknown[]) => uploadRaw(token, JSON.stringify({ records }));
  return { post, register, join, uploadRaw, upload };
}
