import type { Context } from "hono";
import type { AppOptions, RouteContext } from "./app-context.js";
import { bearerToken } from "./http.js";
import { teamStatsBusyAnswer } from "./limit-answers.js";
import { statsAccess, type StatsAccess } from "./stats-access.js";
import { createStatsBudget } from "./stats-budget.js";
import { authenticate } from "./team-data.js";

/** What the routes that read a team's statistics share: who asks, and the team's time for them. */

/** A team's statistics time: one budget for every statistics route of the server. */
export type StatsWork = {
  /** The answer when the team's statistics have used up their minute; otherwise null. */
  busy(c: Context, teamId: number): Response | null;
  /** Runs `work` and, on a hosted server, spends the time it took for the team, whether it returns or throws. */
  timed<T>(teamId: number, work: () => T): T;
};

/** The statistics time of a server with `limits`; a self-hosted server has none, so nothing is busy and nothing is spent. */
export function createStatsWork(o: { limits: AppOptions["limits"]; now: () => number; stopwatch: () => number }): StatsWork {
  const budget = o.limits && createStatsBudget({ msPerMinute: o.limits.teamStatsMsPerMinute, now: o.now });
  return {
    busy(c, teamId) {
      const wait = budget?.retryAfter(teamId) ?? null;
      return wait === null ? null : teamStatsBusyAnswer(c, wait);
    },
    timed(teamId, work) {
      if (!budget) return work();
      const start = o.stopwatch();
      try {
        return work();
      } finally {
        budget.spend(teamId, o.stopwatch() - start);
      }
    },
  };
}

/**
 * Which team the request reads and as whom: by its bearer token, its session and its `team` parameter. `ownScoreSessions`
 * is `statsAccess`'s: only the company view sets it.
 */
export function requestStatsAccess(ctx: RouteContext, c: Context, o: { ownScoreSessions?: boolean } = {}): StatsAccess {
  const { db, opts } = ctx;
  const token = bearerToken(c);
  const teams = c.req.queries("team") ?? [];
  return statsAccess(db, {
    demoTeamId: opts.demoTeamId,
    token,
    who: token ? authenticate(db, token) : null,
    session: ctx.session(c),
    // A repeated `team` is ambiguous, so it names no team rather than the first one given.
    teamParam: teams.length === 1 ? teams[0] : undefined,
    codeSessions: !opts.hosted,
    ownScoreSessions: o.ownScoreSessions,
  });
}
