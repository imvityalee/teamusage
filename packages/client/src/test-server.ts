// Test helper only (not part of the CLI bundle): a real server on an ephemeral loopback port.
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { serve } from "@hono/node-server";
import type { AppOptions } from "../../server/src/app-context.js";
import { createApp } from "../../server/src/app.js";
import { openDb, type Db } from "../../server/src/db.js";
import { hostedApp, hostedTeam, PUBLIC } from "../../server/src/hosted.fixture.js";
import type { GithubUser } from "../../server/src/github.js";
import { hostedLimits } from "../../server/src/hosted-limits.js";
import type { DashboardAccess } from "../../server/src/hosted-teams.js";
import { ensureSingleTeam, singleTeamCodes } from "../../server/src/teams.js";

export interface TestServer {
  url: string;
  db: Db;
  close: () => Promise<void>;
}

type Handler = ReturnType<typeof createApp>["fetch"];

/** Serves `handler` on an ephemeral loopback port. */
async function listen(handler: Handler, db: Db): Promise<TestServer> {
  const server = await new Promise<Server>((resolve) => {
    const s = serve({ fetch: handler, port: 0, hostname: "127.0.0.1" }, () => resolve(s as Server));
  });
  const { port } = server.address() as AddressInfo;
  let closed = false;
  return {
    url: `http://127.0.0.1:${port}`,
    db,
    close: () =>
      new Promise<void>((resolve) => {
        if (closed) return resolve();
        closed = true;
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** A server whose one team is opened by `inviteCode`. */
export async function startServer(inviteCode: string): Promise<TestServer> {
  const db = openDb(":memory:");
  return listen(createApp(db, { teamForCode: singleTeamCodes(ensureSingleTeam(db), () => inviteCode) }).fetch, db);
}

/** A volume with room: the disk guard of the limits never refuses. */
const roomyDisk = () => ({ free: 1, total: 1 });

/** A team of a hosted test server: the code that opens it, its public id, and the sign-in code of its owner's fake GitHub account. */
export interface HostedTestTeam {
  code: string;
  publicId: string;
  ownerSignIn: string;
}

type App = ReturnType<typeof createApp>;

/** A hosted test server: `app` answers in process what the server answers over HTTP, and `origin` is the address its own pages send. */
export type HostedTestServer = TestServer & { app: App; origin: string; members: HostedTestTeam; admins: HostedTestTeam };

/** The fake GitHub accounts of the owners, by sign-in code; their ids differ from every team id and from each other. */
const OWNERS: Record<string, GithubUser> = {
  "sign-in-bystander": { id: 303, login: "eve" },
  "sign-in-members": { id: 101, login: "ann" },
  "sign-in-admins": { id: 202, login: "bob" },
};

function teamOf(db: Db, signIn: string, access: DashboardAccess, name: string): HostedTestTeam {
  const { id: githubId, login } = OWNERS[signIn]!;
  const { team, code } = hostedTeam(db, { githubId, login }, access, name);
  return { code, publicId: team.publicId, ownerSignIn: signIn };
}

/**
 * A hosted server with a hosted server's limits, `over` replacing any of them, and `now` as its clock. It holds three
 * teams, so that no team's id is 1: a bystander's, "Every member" (`members`) and "Admins only" (`admins`).
 */
export async function startHostedServer(over: Partial<NonNullable<AppOptions["limits"]>> = {}, now?: () => number): Promise<HostedTestServer> {
  const { db, app } = hostedApp({
    users: OWNERS,
    now,
    limits: (opened) => ({ ...hostedLimits({ dataDir: tmpdir(), db: opened, measure: roomyDisk }), ...over }),
  });
  teamOf(db, "sign-in-bystander", "members", "Bystanders");
  const members = teamOf(db, "sign-in-members", "members", "Every member");
  const admins = teamOf(db, "sign-in-admins", "admins", "Admins only");
  return { ...(await listen(app.fetch, db)), app, origin: PUBLIC, members, admins };
}

/** What a server behind a front saw: the path of each request and its body as text. */
export type SeenRequest = { path: string; body: string };

/**
 * A self-hosted server behind a front that answers some paths itself, as an older server or a faulty one would:
 * `answer` returns the response for a path, or undefined to let the server answer. Every request is recorded in `seen`.
 */
export async function startServerBehind(
  inviteCode: string,
  answer: (path: string) => Response | undefined,
): Promise<TestServer & { seen: SeenRequest[] }> {
  const db = openDb(":memory:");
  const server = createApp(db, { teamForCode: singleTeamCodes(ensureSingleTeam(db), () => inviteCode) });
  const seen: SeenRequest[] = [];
  const front: Handler = async (request, env, ctx) => {
    const path = new URL(request.url).pathname;
    seen.push({ path, body: await request.clone().text() });
    return answer(path) ?? server.fetch(request, env, ctx);
  };
  return { ...(await listen(front, db)), seen };
}

export const countRows = (db: Db, table: string): number =>
  (db.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;
