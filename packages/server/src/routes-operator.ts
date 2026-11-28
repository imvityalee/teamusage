import type { Hono } from "hono";
import type { RouteContext } from "./app-context.js";
import { allTeams } from "./operator-teams.js";
import { githubSession } from "./team-access.js";

/** The operator's list of every team. Mounted only on a hosted server. */
export function operatorRoutes(app: Hono, ctx: RouteContext): void {
  const hosted = ctx.opts.hosted;
  if (hosted === undefined) return;

  // Every answer under /api/operator is no-store, a path that does not exist included.
  app.use("/api/operator/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });

  app.get("/api/operator/teams", (c) => {
    const user = githubSession(ctx, c);
    if (user instanceof Response) return user;
    // Anyone else gets the answer of a path that does not exist: the list is not shown to be there.
    if (!hosted.operators.has(user.githubId)) return c.notFound();
    return c.json({ teams: allTeams(ctx.db), maxTeams: hosted.maxTeams });
  });
}
