import type { Context, Hono } from "hono";
import { isDisplayName, isEmail } from "@teamusage/shared";
import type { RouteContext } from "./app-context.js";
import { clientVersionOf } from "./client-version.js";
import { bearerToken, fail, readJson } from "./http.js";
import { createLimiter, MINUTE_MS } from "./limiter.js";
import { limitAnswer, secondsToUtcMidnight } from "./limit-answers.js";
import { parseSyncBody, type SyncBody } from "./sync-body.js";
import { authenticate, isMachineId, MachineOwnedError, type MachineIdentity } from "./team-data.js";
import { LimitError } from "./team-limits.js";

/** True when `now` is the machine `before`: the same team, member and machine. */
const sameMachine = (now: MachineIdentity | null, before: MachineIdentity): boolean =>
  now !== null && now.teamId === before.teamId && now.memberId === before.memberId && now.machineId === before.machineId;

type RegisterInput = { name: string; email: string; machineId: string; machineLabel: string };

function parseRegister(b: Record<string, unknown>): RegisterInput | string {
  const { name, email, machineId, machineLabel } = b;
  if (!isDisplayName(name)) return "invalid name";
  if (!isEmail(email)) return "invalid email";
  if (!isMachineId(machineId)) return "invalid machineId";
  if (!isDisplayName(machineLabel)) return "invalid machineLabel";
  return { name: name.trim(), email: email.trim(), machineId, machineLabel: machineLabel.trim() };
}

/** The routes a machine uses: registering with an invite code and sending usage with its token. */
export function machineRoutes(app: Hono, ctx: RouteContext): void {
  const { db, opts, team, teamOfInvite } = ctx;
  const limits = opts.limits && {
    team: opts.limits.team,
    uploads: createLimiter({ max: opts.limits.uploadsPerMinute, windowMs: MINUTE_MS, now: ctx.now }),
    teamRecords: createLimiter({ max: opts.limits.teamUploadRecordsPerMinute, windowMs: MINUTE_MS, now: ctx.now }),
  };

  /** The answer to a request a limit refused; any other error is rethrown. */
  const refused = (c: Context, err: unknown): Response => {
    if (!(err instanceof LimitError) || !limits) throw err;
    const wait = err.limit === "team-rows-per-day" ? secondsToUtcMidnight(ctx.now()) : undefined;
    return limitAnswer(c, err.limit, limits.team, wait);
  };

  /** The answer when the machine has used up its minute; otherwise counts this upload. */
  const tooManyUploads = (c: Context, who: { teamId: number; machineId: string }): Response | null => {
    if (!limits) return null;
    const key = `${who.teamId}:${who.machineId}`;
    const wait = limits.uploads.retryAfter(key);
    if (wait !== null) return limitAnswer(c, "uploads", limits.team, wait);
    limits.uploads.count(key);
    return null;
  };

  /** The answer when the team's machines have sent their budget of records this minute. */
  const teamOverBudget = (c: Context, teamId: number): Response | null => {
    if (!limits) return null;
    const wait = limits.teamRecords.retryAfter(String(teamId));
    return wait === null ? null : limitAnswer(c, "team-uploads", limits.team, wait);
  };

  /**
   * Refuses the batch when its token no longer opens the machine `who` it opened before the body was read, or when the
   * team has used up its budget; otherwise counts it against the budget (its usage records and its work counts alike)
   * and stores it, with the version its client names. Nothing here is awaited, so no removal and no other upload of
   * the team comes between the checks and the store.
   */
  const store = (c: Context, token: string, who: MachineIdentity, { records, activity }: SyncBody): Response => {
    // The machine may have been removed, or its team deleted, while this body was read.
    if (!sameMachine(authenticate(db, token), who)) return fail(c, 401, "unauthorized");
    // Other uploads of the team may have been counted while this body was read.
    const overBudget = teamOverBudget(c, who.teamId);
    if (overBudget) return overBudget;
    const entries = records.length + (activity?.length ?? 0);
    if (entries > 0) limits?.teamRecords.count(String(who.teamId), entries);
    try {
      const clientVersion = clientVersionOf(c.req.header("User-Agent"));
      return c.json(team(who.teamId).upsertUsage(who, records, { activity, clientVersion }));
    } catch (err) {
      return refused(c, err);
    }
  };

  app.post("/api/register", async (c) => {
    c.header("Cache-Control", "no-store");
    const entry = await teamOfInvite(c);
    if (entry instanceof Response) return entry;
    const input = parseRegister(entry.body);
    if (typeof input === "string") return fail(c, 400, input);
    try {
      return c.json(team(entry.teamId).registerMachine(input));
    } catch (err) {
      if (err instanceof MachineOwnedError) return fail(c, 409, "machine already registered to another member");
      return refused(c, err);
    }
  });

  app.post("/api/usage", async (c) => {
    c.header("Cache-Control", "no-store");
    const token = bearerToken(c);
    // Identity comes only from the token; nothing in the body can influence it.
    const who = token ? authenticate(db, token) : null;
    if (!token || !who) return fail(c, 401, "unauthorized");
    const outOfUploads = tooManyUploads(c, who);
    if (outOfUploads) return outOfUploads;
    const overBudget = teamOverBudget(c, who.teamId);
    if (overBudget) return overBudget;
    const body = await readJson(c);
    if (body === undefined) return fail(c, 400, "invalid JSON body");
    const sync = parseSyncBody(body, new Date(ctx.now()));
    if (!sync.ok) return fail(c, 400, sync.error);
    return store(c, token, who, sync);
  });
}
