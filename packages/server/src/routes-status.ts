import type { Hono } from "hono";
import type { RouteContext } from "./app-context.js";

/** GET /api/status for an outside monitor: "ok", or the names of what fails; nothing else. Mounted only on a hosted server. */
export function statusRoutes(app: Hono, ctx: RouteContext): void {
  const hosted = ctx.opts.hosted;
  if (hosted === undefined) return;

  app.get("/api/status", (c) => {
    c.header("Cache-Control", "no-store");
    const failing = hosted.status();
    return failing.length === 0 ? c.json({ ok: true }) : c.json({ ok: false, failing }, 503);
  });
}
