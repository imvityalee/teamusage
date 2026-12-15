import { describe, expect, test } from "vitest";
import { getStats } from "./stats.js";
import { M1, newTeam, Q, rec, seedFilters } from "./stats.fixture.js";

/** `daily[].costByAgent`: the day's cost per agent, which follows the same filters as `byAgent`. */

describe("a day's cost by agent", () => {
  const day = (s: ReturnType<typeof getStats>, date: string) => s.daily.find((d) => d.date === date);

  test("follows the agent filter, with the same agents as byAgent", () => {
    const { db, team } = seedFilters();
    const all = day(getStats(db, team, Q), "2026-11-02");
    expect(Object.keys(all?.costByAgent ?? {})).toEqual(Object.keys(all?.byAgent ?? {}));
    expect(all?.costByAgent).toEqual({ claude: 1.3 });
    const codex = getStats(db, team, { ...Q, agents: ["codex"] });
    expect(day(codex, "2026-11-03")).toMatchObject({ byAgent: { codex: 40 }, costByAgent: { codex: 0.4 } });
    expect(day(codex, "2026-11-02")).toMatchObject({ byAgent: {}, costByAgent: {} });
    for (const d of codex.daily) expect(Object.keys(d.costByAgent)).toEqual(Object.keys(d.byAgent));
  });

  test("an agent id __proto__ is an ordinary own key", () => {
    const { db, team, data } = newTeam();
    const r = data.registerMachine({ name: "Cy", email: "cy@x.com", machineId: M1, machineLabel: "l" });
    data.upsertUsage({ memberId: r.memberId, machineId: M1 }, [rec("2026-11-02", "__proto__", "m", 5), rec("2026-11-02", "x", "y", 7)]);
    const d = day(getStats(db, team, Q), "2026-11-02");
    expect(Object.hasOwn(d?.costByAgent ?? {}, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(d?.costByAgent)).toBe(Object.prototype);
    expect(Object.entries(d?.costByAgent ?? {}).sort()).toEqual([["__proto__", 0.05], ["x", 0.07]]);
  });

  test("is rounded to 6 decimals", () => {
    const { db, team, data } = newTeam();
    const r = data.registerMachine({ name: "Cy", email: "cy@x.com", machineId: M1, machineLabel: "l" });
    data.upsertUsage({ memberId: r.memberId, machineId: M1 }, [
      rec("2026-11-02", "a", "m1", 5, { costUsd: 0.1000004 }),
      rec("2026-11-02", "a", "m2", 5, { costUsd: 0.2000004 }),
    ]);
    expect(day(getStats(db, team, Q), "2026-11-02")?.costByAgent).toEqual({ a: 0.300001 });
  });
});
