import { parsePlanKey } from "@teamusage/shared";
import { request, type ApiResult } from "../site/http.js";
import { isTeamId } from "../site/team-param.js";
import { teamApi } from "./api.js";

/** The seat price requests of the team page (`src/routes-team-seat-prices.ts`), and the read of the plans the team's usage names. */

/** What the team pays a month for one plan, in US dollars. */
export type SeatPrice = { planKey: string; usdMonth: number };

/** The most a seat may cost a month (`MAX_SEAT_USD_MONTH` in `src/seat-prices.ts`, which a test compares). */
export const MAX_SEAT_USD_MONTH = 100_000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** True for the key of a plan an account can have (not "none", the usage without a plan). */
export const isSeatPlanKey = (v: unknown): v is string => typeof v === "string" && parsePlanKey(v)?.plan != null;

export const isSeatPrice = (v: unknown): v is SeatPrice => isRecord(v) && isSeatPlanKey(v.planKey) && typeof v.usdMonth === "number" && Number.isFinite(v.usdMonth);

/** The owner's seat prices. */
export const getSeatPrices = (team: string): Promise<ApiResult<{ prices: SeatPrice[] }>> => request("GET", teamApi(team, "/seat-prices"));

/** Replaces the whole list of prices; a plan left out of `prices` has none afterwards. */
export const putSeatPrices = (team: string, prices: SeatPrice[]): Promise<ApiResult<{ prices: SeatPrice[] }>> => request("PUT", teamApi(team, "/seat-prices"), { prices });

/**
 * The plans the team's usage named last month: the seats of `GET /api/company` for the 28 days ending on `today`. The page has no
 * lighter read for them; the answer is read for its plan keys and nothing else.
 */
export async function getSeatPlanKeys(team: string, today: string): Promise<ApiResult<string[]>> {
  if (!isTeamId(team)) throw new RangeError("a team's public id is 16 lowercase hex characters");
  const result = await request<{ seats?: { plans?: { planKey?: unknown }[] } }>("GET", `/api/company?${new URLSearchParams({ team, to: today })}`);
  if (result.kind !== "ok") return result;
  const plans = result.value?.seats?.plans;
  return Array.isArray(plans) ? { kind: "ok", value: plans.map((plan) => plan?.planKey).filter(isSeatPlanKey) } : { kind: "failed" };
}
