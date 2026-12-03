import { writing, type Db } from "./db.js";

/** What a team pays a month for one plan; `planKey` is a value of `planKey` in the shared package. */
export type SeatPrice = { planKey: string; usdMonth: number };

/** The team's seat prices, by plan key. */
export function seatPrices(db: Db, teamId: number): SeatPrice[] {
  return db.prepare("select plan_key as planKey, usd_month as usdMonth from seat_prices where team_id = ? order by plan_key").all(teamId) as SeatPrice[];
}

/** Replaces the team's whole list in one write; a negative or non-finite price refuses the list and changes nothing. */
export function replaceSeatPrices(db: Db, teamId: number, prices: readonly SeatPrice[]): void {
  if (prices.some((p) => !Number.isFinite(p.usdMonth) || p.usdMonth < 0)) throw new RangeError("a seat price is not a number of at least 0");
  writing(db, () => {
    db.prepare("delete from seat_prices where team_id = ?").run(teamId);
    const insert = db.prepare("insert into seat_prices (team_id, plan_key, usd_month) values (?, ?, ?)");
    for (const p of prices) insert.run(teamId, p.planKey, p.usdMonth);
  });
}
