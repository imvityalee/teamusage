import { beforeEach, expect, test } from "vitest";
import { openDb, type Db } from "./db.js";
import { insertHostedTeam } from "./migrations/earlier-version.fixture.js";
import { replaceSeatPrices, seatPrices } from "./seat-prices.js";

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
  replaceSeatPrices(db, B, []);
  expect(seatPrices(db, A)).toEqual([{ planKey: "claude:max", usdMonth: 100 }]);
});

test("a negative or non-finite price refuses the whole list and keeps the old one", () => {
  const kept = [{ planKey: "claude:max", usdMonth: 100 }];
  replaceSeatPrices(db, B, kept);
  for (const bad of [-0.01, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => replaceSeatPrices(db, B, [{ planKey: "codex:plus", usdMonth: 5 }, { planKey: "claude:pro", usdMonth: bad }])).toThrow(RangeError);
  }
  expect(seatPrices(db, B)).toEqual(kept);
});

test("a list that fails part-way (a plan key twice) changes nothing: the replacement is one write", () => {
  const kept = [{ planKey: "claude:max", usdMonth: 100 }];
  replaceSeatPrices(db, B, kept);
  expect(() => replaceSeatPrices(db, B, [{ planKey: "codex:plus", usdMonth: 5 }, { planKey: "codex:plus", usdMonth: 6 }])).toThrow(/UNIQUE constraint failed/);
  expect(seatPrices(db, B)).toEqual(kept);
});
