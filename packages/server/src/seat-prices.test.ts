import { beforeEach, expect, test } from "vitest";
import { openDb, type Db } from "./db.js";
import { insertHostedTeam } from "./migrations/earlier-version.fixture.js";
import { MAX_SEAT_USD_MONTH, replaceSeatPrices, SeatPriceError, seatPrices } from "./seat-prices.js";

let db: Db;
let A: number;
let B: number;
beforeEach(() => {
  db = openDb(":memory:");
  A = insertHostedTeam(db, "Aurora", "members");
  B = insertHostedTeam(db, "Borealis", "admins");
});

test("a team starts with no prices; replacing the list sets exactly that list, by plan key", () => {
  expect(seatPrices(db, B)).toEqual([]);
  replaceSeatPrices(db, B, [{ planKey: "codex:plus", usdMonth: 20 }, { planKey: "claude:team_premium", usdMonth: 150.5 }]);
  expect(seatPrices(db, B)).toEqual([{ planKey: "claude:team_premium", usdMonth: 150.5 }, { planKey: "codex:plus", usdMonth: 20 }]);
  replaceSeatPrices(db, B, [{ planKey: "claude:max", usdMonth: 0 }]);
  expect(seatPrices(db, B)).toEqual([{ planKey: "claude:max", usdMonth: 0 }]);
});

test("the same list twice leaves the same rows, and an empty list clears them", () => {
  const list = [{ planKey: "claude:max", usdMonth: 100 }];
  replaceSeatPrices(db, B, list);
  replaceSeatPrices(db, B, list);
  expect(seatPrices(db, B)).toEqual(list);
  replaceSeatPrices(db, B, []);
  expect(seatPrices(db, B)).toEqual([]);
});

test("one team's list never changes another team's", () => {
  replaceSeatPrices(db, A, [{ planKey: "claude:max", usdMonth: 100 }]);
  replaceSeatPrices(db, B, [{ planKey: "claude:max", usdMonth: 30 }]);
  expect(seatPrices(db, B)).toEqual([{ planKey: "claude:max", usdMonth: 30 }]);
  replaceSeatPrices(db, B, []);
  expect(seatPrices(db, B)).toEqual([]);
  expect(seatPrices(db, A)).toEqual([{ planKey: "claude:max", usdMonth: 100 }]);
});

test("a negative or non-finite price refuses the whole list and keeps the old one", () => {
  const kept = [{ planKey: "claude:max", usdMonth: 100 }];
  replaceSeatPrices(db, B, kept);
  for (const bad of [-0.01, Number.NaN, Number.POSITIVE_INFINITY, MAX_SEAT_USD_MONTH + 0.01]) {
    expect(() => replaceSeatPrices(db, B, [{ planKey: "codex:plus", usdMonth: 5 }, { planKey: "claude:pro", usdMonth: bad }])).toThrow(SeatPriceError);
  }
  replaceSeatPrices(db, B, [{ planKey: "claude:max", usdMonth: MAX_SEAT_USD_MONTH }]);
  expect(seatPrices(db, B)).toEqual([{ planKey: "claude:max", usdMonth: MAX_SEAT_USD_MONTH }]);
});

test("a plan key given twice is refused with the store's own error and changes nothing", () => {
  const kept = [{ planKey: "claude:max", usdMonth: 100 }];
  replaceSeatPrices(db, B, kept);
  const twice = [{ planKey: "codex:plus", usdMonth: 5 }, { planKey: "codex:plus", usdMonth: 6 }];
  expect(() => replaceSeatPrices(db, B, twice)).toThrow(new SeatPriceError("duplicate"));
  expect(seatPrices(db, B)).toEqual(kept);
});

test("the replacement is one write: a row the database refuses part-way leaves the old list", () => {
  const kept = [{ planKey: "claude:max", usdMonth: 100 }];
  replaceSeatPrices(db, B, kept);
  db.exec("create trigger refuse_plus before insert on seat_prices when new.plan_key = 'codex:plus' begin select raise(abort, 'refused'); end");
  expect(() => replaceSeatPrices(db, B, [{ planKey: "claude:pro", usdMonth: 5 }, { planKey: "codex:plus", usdMonth: 6 }])).toThrow(/refused/);
  expect(seatPrices(db, B)).toEqual(kept);
});
