import { writing, type Db } from "./db.js";

/** What a team pays a month for one plan; `planKey` is a value of `planKey` in the shared package. */
export type SeatPrice = { planKey: string; usdMonth: number };

/** Most a seat may cost a month. */
export const MAX_SEAT_USD_MONTH = 100_000;

/** A list of seat prices was refused: a price outside 0 to MAX_SEAT_USD_MONTH, or a plan key given twice. */
export class SeatPriceError extends Error {
  constructor(readonly reason: "price" | "duplicate") {
    super(`seat prices refused: ${reason}`);
    this.name = "SeatPriceError";
  }
}

/** The team's seat prices, by plan key. */
export function seatPrices(db: Db, teamId: number): SeatPrice[] {
  return db.prepare("select plan_key as planKey, usd_month as usdMonth from seat_prices where team_id = ? order by plan_key").all(teamId) as SeatPrice[];
}

function assertList(prices: readonly SeatPrice[]): void {
  if (prices.some((p) => !Number.isFinite(p.usdMonth) || p.usdMonth < 0 || p.usdMonth > MAX_SEAT_USD_MONTH)) throw new SeatPriceError("price");
  if (new Set(prices.map((p) => p.planKey)).size < prices.length) throw new SeatPriceError("duplicate");
}

/** Replaces the team's whole list in one write; a refused list changes nothing. */
export function replaceSeatPrices(db: Db, teamId: number, prices: readonly SeatPrice[]): void {
  assertList(prices);
  writing(db, () => {
    db.prepare("delete from seat_prices where team_id = ?").run(teamId);
    const insert = db.prepare("insert into seat_prices (team_id, plan_key, usd_month) values (?, ?, ?)");
    for (const p of prices) insert.run(teamId, p.planKey, p.usdMonth);
  });
}
