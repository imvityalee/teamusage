import { expect, test } from "vitest";
import { record } from "./app.fixture.js";
import { pricesPath } from "./company-writes.fixture.js";
import { postFromPage, testCaps, testLimits } from "./hosted.fixture.js";
import { asUser, everythingOf, manageWorld, type Machine, type ManageWorld } from "./manage.fixture.js";

// GET /api/teams/:team/seat-prices names the plans the team's stored usage holds, beside the prices.

const TEAM_PREMIUM = { kind: "team", org: "Acme", plan: "team_premium" };

/** One upload from `machine`: a record of each `[agent, account]`, each of its own model. */
async function uploadPlans(w: ManageWorld, machine: Machine, accounts: [string, object | undefined][]): Promise<void> {
  const records = accounts.map(([agent, account], i) => record({ agent, model: `plan-model-${i}`, ...(account && { account }) }));
  const res = await postFromPage(w.app, "/api/usage", { records }, { Authorization: `Bearer ${machine.token}` });
  if (res.status !== 200) throw new Error(`an upload answered ${res.status}`);
}

async function plansWorld(stopwatch: () => number): Promise<ManageWorld> {
  const w = await manageWorld({ limits: testLimits(testCaps()), stopwatch });
  // Read in the index's order, an enterprise account's plan comes before a personal one's: the answer is sorted all the same.
  await uploadPlans(w, w.B.sam.one, [
    ["claude", { kind: "enterprise", org: "Acme", plan: "pro" }],
    ["claude", TEAM_PREMIUM],
    ["claude", { kind: "personal", plan: "max_5x" }],
    ["codex", { kind: "personal", plan: "plus" }],
    ["claude", { kind: "personal" }],
    ["claude", undefined],
    ["gemini", undefined],
  ]);
  await uploadPlans(w, w.B.tia.one, [["claude", TEAM_PREMIUM]]);
  await uploadPlans(w, w.A.members[0]!.one, [["claude", { kind: "enterprise", org: "Other", plan: "enterprise" }], ["codex", { kind: "team", plan: "business" }]]);
  return w;
}

test("the owner reads the plans the team's usage names, once each and sorted, without usage that names none; each team its own", async () => {
  let watched = 0;
  const w = await plansWorld(() => {
    watched += 1;
    return 0;
  });
  const changes = () => (w.db.prepare("select total_changes() as n").get() as { n: number }).n;
  const [before, watchedBefore] = [changes(), watched];

  const ofB = await asUser(w, "bob", pricesPath(w.B));
  expect(ofB.status).toBe(200);
  expect(await ofB.json()).toEqual({ prices: [], plans: ["claude:max_5x", "claude:pro", "claude:team_premium", "codex:plus"] });
  expect(await (await asUser(w, "ann", pricesPath(w.A))).json()).toEqual({ prices: [], plans: ["claude:enterprise", "codex:business"] });

  expect(changes()).toBe(before);
  expect(watched).toBe(watchedBefore);
});

test("a team without usage of a plan names no plan; a price for a plan nobody used is still listed with the prices", async () => {
  const w = await manageWorld();
  const put = await asUser(w, "bob", pricesPath(w.B), { method: "PUT", body: { prices: [{ planKey: "claude:pro", usdMonth: 20 }] } });
  expect(await put.json()).toEqual({ prices: [{ planKey: "claude:pro", usdMonth: 20 }] });
  expect(await (await asUser(w, "bob", pricesPath(w.B))).json()).toEqual({ prices: [{ planKey: "claude:pro", usdMonth: 20 }], plans: [] });
  expect(everythingOf(w.db, w.B.id).seat_prices).toHaveLength(1);
});
