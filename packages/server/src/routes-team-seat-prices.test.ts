import { beforeEach, expect, test } from "vitest";
import { createApp } from "./app.js";
import {
  bobHandsOver,
  expectCrossSiteRefused,
  expectRefused,
  expectRoleReadAfterBody,
  expectSignedOutRefused,
  PRICES_A,
  pricesPath,
  writeWorld,
  type Write,
  type WriteWorld,
} from "./company-writes.fixture.js";
import { openDb } from "./db.js";
import { PUBLIC } from "./hosted.fixture.js";
import { asUser, everythingOf, type Who } from "./manage.fixture.js";
import { MAX_SEAT_PRICES } from "./routes-team-seat-prices.js";
import { MAX_SEAT_USD_MONTH } from "./seat-prices.js";

// Team B (owner bob, admin cyd, viewer dee) acts; team A (owner ann) holds the prices that must not change.
let w: WriteWorld;
beforeEach(async () => {
  w = await writeWorld();
});

const LIST = [
  { planKey: "codex:plus", usdMonth: 20 },
  { planKey: "claude:max_20x", usdMonth: 199.99 },
];
/** `LIST` as the server answers it: by plan key. */
const LIST_SORTED = [LIST[1], LIST[0]];
const put = (who: Who, prices: unknown) => asUser(w, who, pricesPath(w.B), { method: "PUT", body: { prices } });
/** The list of prices `who` reads; the plans beside it have tests of their own. */
const read = async (who: Who, team: { publicId: string }) => ({ prices: ((await (await asUser(w, who, pricesPath(team))).json()) as { prices: unknown }).prices });
const rows = (teamId: number) => everythingOf(w.db, teamId).seat_prices;
const putList = (): Required<Write> => ({ method: "PUT", path: pricesPath(w.B), body: { prices: LIST } });
const refusedLists = (lists: unknown[]): Write[] => lists.map((prices) => ({ ...putList(), body: { prices } }));

test("the owner reads the team's prices by plan key; a team with none has an empty list", async () => {
  const res = await asUser(w, "bob", pricesPath(w.B));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({ prices: [], plans: [] });
  expect(await read("ann", w.A)).toEqual({ prices: PRICES_A });
});

test("the owner replaces the whole list; the same list twice leaves the same rows; an empty list clears it", async () => {
  const beforeA = everythingOf(w.db, w.A.id);
  const first = await put("bob", LIST);
  expect(first.status).toBe(200);
  expect(first.headers.get("cache-control")).toBe("no-store");
  expect(await first.json()).toEqual({ prices: LIST_SORTED });
  const once = rows(w.B.id);
  expect(once).toHaveLength(2);
  expect(await (await put("bob", LIST)).json()).toEqual({ prices: LIST_SORTED });
  expect(rows(w.B.id)).toEqual(once);
  const replaced = [{ planKey: "claude:team_standard", usdMonth: 0 }, { planKey: "claude:enterprise", usdMonth: MAX_SEAT_USD_MONTH }];
  expect((await put("bob", replaced)).status).toBe(200);
  expect(await read("bob", w.B)).toEqual({ prices: [replaced[1], replaced[0]] });
  expect(await (await put("bob", [])).json()).toEqual({ prices: [] });
  expect(rows(w.B.id)).toEqual([]);
  expect(everythingOf(w.db, w.A.id)).toEqual(beforeA);
});

test("a list with a refused entry is 400 and leaves the stored list as it was", async () => {
  expect((await put("bob", LIST)).status).toBe(200);
  const good = { planKey: "claude:pro", usdMonth: 20 };
  const planKeys = ["claude:ultra", "codex:max_20x", "gemini:pro", "none", "claude", "", 5, null, undefined];
  await expectRefused(w, "bob", refusedLists(planKeys.map((planKey) => [good, { planKey, usdMonth: 5 }])), 400, "invalid planKey");
  const prices = [-0.01, -5, MAX_SEAT_USD_MONTH + 0.01, "20", null, true, undefined];
  await expectRefused(w, "bob", refusedLists(prices.map((usdMonth) => [good, { planKey: "codex:pro", usdMonth }])), 400, "invalid usdMonth");
  // JSON has no word for infinity, but a number past the largest double is read as one.
  await expectRefused(w, "bob", [{ ...putList(), body: '{"prices":[{"planKey":"claude:pro","usdMonth":1e999}]}' }], 400, "invalid usdMonth");
  await expectRefused(w, "bob", refusedLists([[good, { ...good, usdMonth: 30 }]]), 400, "a plan is listed twice");
  await expectRefused(w, "bob", refusedLists([undefined, null, "claude:pro", { planKey: "claude:pro", usdMonth: 5 }, [good, null], [good, "x"], [[good]]]), 400, "invalid prices");
  await expectRefused(w, "bob", [{ ...putList(), body: "{not json" }], 400, "invalid JSON body");
  await expectRefused(w, "bob", [{ ...putList(), body: "[]" }], 400, "body must be an object");
  expect(await read("bob", w.B)).toEqual({ prices: LIST_SORTED });
});

test(`a list of more than ${MAX_SEAT_PRICES} entries is 400; one of ${MAX_SEAT_PRICES} is read entry by entry`, async () => {
  expect(MAX_SEAT_PRICES).toBe(20);
  const entries = (n: number) => Array.from({ length: n }, () => ({ planKey: "claude:pro", usdMonth: 20 }));
  await expectRefused(w, "bob", refusedLists([entries(MAX_SEAT_PRICES + 1)]), 400, "too many prices");
  await expectRefused(w, "bob", refusedLists([entries(MAX_SEAT_PRICES)]), 400, "a plan is listed twice");
});

test("an admin and a viewer are 403 on the list and on its replacement; a caller with no role gets the answer of a missing team", async () => {
  const both = [{ method: "GET", path: pricesPath(w.B) }, putList()];
  for (const who of ["cyd", "dee"] as const) await expectRefused(w, who, both, 403, "your role does not allow this");
  for (const who of ["ann", "zoe", "eve"] as const) await expectRefused(w, who, both, 404, "team not found");
  await expectRefused(w, "zoe", [{ method: "GET", path: pricesPath(w.A) }], 403, "your role does not allow this");
});

test("no credential, a machine's token and a member's session are 401", async () => {
  await expectSignedOutRefused(w, [{ method: "GET", path: pricesPath(w.B) }, putList()]);
});

test("a replacement without the server's Origin is 403 and changes nothing", async () => {
  await expectCrossSiteRefused(w, "bob", [putList()]);
});

test("the role is read after the body: an owner who hands the team over while the body is read sets no price", async () => {
  await expectRoleReadAfterBody(w, bobHandsOver(w), putList());
});

test("self-hosted, the routes do not exist", async () => {
  const plain = createApp(openDb(":memory:"), { teamForCode: () => null });
  const requests: Write[] = [{ method: "GET", path: pricesPath(w.B) }, putList()];
  for (const write of requests) {
    const res = await plain.request(write.path, { method: write.method, body: JSON.stringify(write.body), headers: { "Content-Type": "application/json", Origin: PUBLIC } });
    expect(res.status, write.method).toBe(404);
    expect(await res.json()).toEqual({ error: "not found" });
  }
});
