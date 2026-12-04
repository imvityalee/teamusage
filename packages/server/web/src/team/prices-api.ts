import { parsePlanKey } from "@teamusage/shared";
import { request, type ApiResult } from "../site/http.js";
import { isRecord } from "../site/is-record.js";
import { teamApi } from "./api.js";

/** The seat price requests of the team page (`src/routes-team-seat-prices.ts`). */

/** What the team pays a month for one plan, in US dollars. */
export type SeatPrice = { planKey: string; usdMonth: number };

/** The seat prices route's answer: the prices set, and the plans the team's stored usage names (absent from an older server's answer). */
export type SeatPrices = { prices: SeatPrice[]; plans?: string[] };

/** The most a seat may cost a month (`MAX_SEAT_USD_MONTH` in `src/seat-prices.ts`, which a test compares). */
export const MAX_SEAT_USD_MONTH = 100_000;

/** True for the key of a plan an account can have (not "none", the usage without a plan). */
const isSeatPlanKey = (v: unknown): v is string => typeof v === "string" && parsePlanKey(v)?.plan != null;

export const isSeatPrice = (v: unknown): v is SeatPrice => isRecord(v) && isSeatPlanKey(v.planKey) && typeof v.usdMonth === "number" && Number.isFinite(v.usdMonth);

/** The plan keys of an answer, none when it has no `plans`; a key that is not a plan's is left out. */
export const plansOf = (answer: { plans?: unknown }): string[] => (Array.isArray(answer.plans) ? answer.plans.filter(isSeatPlanKey) : []);

/** The owner's seat prices and the plans to price. */
export const getSeatPrices = (team: string): Promise<ApiResult<SeatPrices>> => request("GET", teamApi(team, "/seat-prices"));

/** Replaces the whole list of prices; a plan left out of `prices` has none afterwards. */
export const putSeatPrices = (team: string, prices: SeatPrice[]): Promise<ApiResult<{ prices: SeatPrice[] }>> => request("PUT", teamApi(team, "/seat-prices"), { prices });
