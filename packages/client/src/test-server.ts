// Test helper only (not part of the CLI bundle): a real server on an ephemeral loopback port.
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { serve } from "@hono/node-server";
import type { AppOptions } from "../../server/src/app-context.js";
import { createApp } from "../../server/src/app.js";
import { openDb, type Db } from "../../server/src/db.js";
import { hostedLimits } from "../../server/src/hosted-limits.js";
import { ensureSingleTeam, singleTeamCodes } from "../../server/src/teams.js";

export interface TestServer {
  url: string;
  db: Db;
  close: () => Promise<void>;
}

/** Serves `app` on an ephemeral loopback port. */
async function listen(app: ReturnType<typeof createApp>, db: Db): Promise<TestServer> {
  const server = await new Promise<Server>((resolve) => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, () => resolve(s as Server));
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
  return listen(createApp(db, { teamForCode: singleTeamCodes(ensureSingleTeam(db), () => inviteCode) }), db);
}

/** A volume with room: the disk guard of the limits never refuses. */
const roomyDisk = () => ({ free: 1, total: 1 });

/** A server with a hosted server's limits, `over` replacing any of them, and one team opened by `inviteCode`. */
export async function startLimitedServer(
  inviteCode: string,
  over: Partial<NonNullable<AppOptions["limits"]>> = {},
  now?: () => number,
): Promise<TestServer> {
  const db = openDb(":memory:");
  const limits = { ...hostedLimits({ dataDir: tmpdir(), db, measure: roomyDisk }), ...over };
  return listen(createApp(db, { teamForCode: singleTeamCodes(ensureSingleTeam(db), () => inviteCode), limits, now }), db);
}

export const countRows = (db: Db, table: string): number =>
  (db.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;
