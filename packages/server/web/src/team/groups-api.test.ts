import { afterEach, describe, expect, test, vi } from "vitest";
import { MAX_GROUPS_PER_TEAM, MAX_HEADCOUNT as SERVER_MAX_HEADCOUNT } from "../../../src/groups.js";
import { MAX_SEAT_USD_MONTH as SERVER_MAX_SEAT_USD_MONTH } from "../../../src/seat-prices.js";
import { GROUP_NOT_FOUND, MEMBER_NOT_FOUND } from "../../../src/routes-team-groups.js";
import { addGroup, changeGroup, getGroups, MAX_HEADCOUNT, removeGroup, setMemberGroup } from "./groups-api.js";
import { GROUP_REFUSALS, MAX_GROUPS } from "./groups-failure.js";
import { getSeatPlanKeys, getSeatPrices, MAX_SEAT_USD_MONTH, putSeatPrices } from "./prices-api.js";
import { json } from "../site/page.fixture.js";

const T = "5a5a5a5a5a5a5a5a";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(reply: () => Response) {
  const fetchStub = vi.fn(async (_url: string, _init: RequestInit) => reply());
  vi.stubGlobal("fetch", fetchStub);
  return fetchStub;
}

describe("each request sends its method, path and body, same-origin", () => {
  test.each([
    ["getGroups", () => getGroups(T), `/api/teams/${T}/groups`, "GET", undefined],
    ["addGroup", () => addGroup(T, { name: "Mobile", headcount: 12 }), `/api/teams/${T}/groups`, "POST", { name: "Mobile", headcount: 12 }],
    ["changeGroup", () => changeGroup(T, 11, { headcount: null }), `/api/teams/${T}/groups/11`, "PATCH", { headcount: null }],
    ["removeGroup", () => removeGroup(T, 11), `/api/teams/${T}/groups/11`, "DELETE", undefined],
    ["setMemberGroup", () => setMemberGroup(T, 4, null), `/api/teams/${T}/members/4`, "PATCH", { groupId: null }],
    ["getSeatPrices", () => getSeatPrices(T), `/api/teams/${T}/seat-prices`, "GET", undefined],
    ["putSeatPrices", () => putSeatPrices(T, [{ planKey: "claude:pro", usdMonth: 20 }]), `/api/teams/${T}/seat-prices`, "PUT", { prices: [{ planKey: "claude:pro", usdMonth: 20 }] }],
    ["getSeatPlanKeys", () => getSeatPlanKeys(T, "2026-12-03"), `/api/company?team=${T}&to=2026-12-03`, "GET", undefined],
  ] as const)("%s", async (_name, call, url, method, body) => {
    const fetchStub = stubFetch(() => json({ seats: { plans: [] } }));
    await call();
    const [sentUrl, init] = fetchStub.mock.calls[0] as [string, RequestInit];
    expect([sentUrl, init.method, init.credentials, init.body === undefined ? undefined : JSON.parse(String(init.body))]).toEqual([url, method, "same-origin", body]);
  });

  test("an id that is not a number or a team that is not a public id is refused before any request", async () => {
    const fetchStub = stubFetch(() => json({}));
    expect(() => removeGroup(T, 1.5)).toThrow(RangeError);
    expect(() => changeGroup(T, -1, {})).toThrow(RangeError);
    expect(() => setMemberGroup(T, 0, null)).toThrow(RangeError);
    expect(() => getGroups("../x")).toThrow(RangeError);
    await expect(getSeatPlanKeys("x", "2026-12-03")).rejects.toThrow(RangeError);
    expect(fetchStub).not.toHaveBeenCalled();
  });
});

test("the plan keys are the seats' plans of the company answer, and nothing else of it", async () => {
  stubFetch(() => json({ seats: { plans: [{ planKey: "claude:pro" }, { planKey: "none" }, { planKey: "x:y" }, { planKey: "codex:plus" }] }, members: ["private"] }));
  expect(await getSeatPlanKeys(T, "2026-12-03")).toEqual({ kind: "ok", value: ["claude:pro", "codex:plus"] });
  stubFetch(() => json({ to: "2026-12-03" }));
  expect(await getSeatPlanKeys(T, "2026-12-03")).toEqual({ kind: "failed" });
});

describe("what the page holds equal to the server's", () => {
  test("the limits", () => {
    expect([MAX_HEADCOUNT, MAX_GROUPS, MAX_SEAT_USD_MONTH]).toEqual([SERVER_MAX_HEADCOUNT, MAX_GROUPS_PER_TEAM, SERVER_MAX_SEAT_USD_MONTH]);
  });

  test("the texts of its refusals", () => {
    expect(Object.keys(GROUP_REFUSALS)).toContain(GROUP_NOT_FOUND);
    expect(Object.keys(GROUP_REFUSALS)).toContain(MEMBER_NOT_FOUND);
    expect(Object.keys(GROUP_REFUSALS)).toContain(`this team has ${MAX_GROUPS_PER_TEAM} groups; delete one first`);
  });
});
