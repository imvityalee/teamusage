import type { Hono } from "hono";
import { parsePlanKey } from "@teamusage/shared";
import type { RouteContext } from "./app-context.js";
import { crossSite, fail, isObject, readObject } from "./http.js";
import { replaceSeatPrices, SeatPriceError, seatPrices, type SeatPrice } from "./seat-prices.js";
import { githubSession, OWNER_ONLY, teamAccess } from "./team-access.js";
import { usagePlanKeys } from "./team-data.js";

/** Most entries one list of seat prices holds. */
export const MAX_SEAT_PRICES = 20;

const REFUSALS: Record<SeatPriceError["reason"], string> = {
  price: "invalid usdMonth",
  duplicate: "a plan is listed twice",
};

/** True for the key of a plan an account can have; "none", the key of usage without a plan, has no seat. */
const isSeatPlanKey = (v: unknown): v is string => typeof v === "string" && parsePlanKey(v)?.plan != null;

/**
 * The list the body carries, each entry with a known plan and a number for its price; the rules on the price and on
 * a plan given twice are the store's. A string result is the text of the 400 that refuses the body.
 */
function parsePrices(body: Record<string, unknown>): SeatPrice[] | string {
  const { prices } = body;
  if (!Array.isArray(prices) || !prices.every(isObject)) return "invalid prices";
  if (prices.length > MAX_SEAT_PRICES) return "too many prices";
  const list: SeatPrice[] = [];
  for (const { planKey, usdMonth } of prices) {
    if (!isSeatPlanKey(planKey)) return "invalid planKey";
    if (typeof usdMonth !== "number") return REFUSALS.price;
    list.push({ planKey, usdMonth });
  }
  return list;
}

/**
 * Reading a team's seat prices, with the plans its usage names (those a price can be typed for), and replacing the
 * whole list. Mounted only on a hosted server.
 */
export function teamSeatPricesRoutes(app: Hono, ctx: RouteContext): void {
  const hosted = ctx.opts.hosted;
  if (hosted === undefined) return;

  app.get("/api/teams/:team/seat-prices", (c) => {
    c.header("Cache-Control", "no-store");
    const user = githubSession(ctx, c);
    if (user instanceof Response) return user;
    const access = teamAccess(ctx, c, user, OWNER_ONLY);
    if (access instanceof Response) return access;
    return c.json({ prices: seatPrices(ctx.db, access.team.id), plans: usagePlanKeys(ctx.db, access.team.id) });
  });

  app.put("/api/teams/:team/seat-prices", async (c) => {
    c.header("Cache-Control", "no-store");
    const refused = crossSite(c, hosted.publicUrl);
    if (refused) return refused;
    const user = githubSession(ctx, c);
    if (user instanceof Response) return user;
    const body = await readObject(c);
    if (body instanceof Response) return body;
    const prices = parsePrices(body);
    if (typeof prices === "string") return fail(c, 400, prices);
    // The role is read after the body, which a handover may have outrun; nothing is awaited from here to the write.
    const access = teamAccess(ctx, c, user, OWNER_ONLY);
    if (access instanceof Response) return access;
    try {
      replaceSeatPrices(ctx.db, access.team.id, prices);
    } catch (err) {
      if (!(err instanceof SeatPriceError)) throw err;
      return fail(c, 400, REFUSALS[err.reason]);
    }
    return c.json({ prices: seatPrices(ctx.db, access.team.id) });
  });
}
