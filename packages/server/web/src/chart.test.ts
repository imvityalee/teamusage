import type { Stats } from "@teamusage/shared";
import { Window } from "happy-dom";
import { describe, expect, test } from "vitest";
import { bySeries, buckets, niceTicks, seriesTotals, seriesValues, shortTick } from "./chart.js";
import { drawChart } from "./chart-draw.js";

function days(n: number): Stats["daily"] {
  const start = Date.UTC(2026, 4, 1);
  return Array.from({ length: n }, (_, i) => {
    const byAgent = { claude: 1000 + i, codex: i % 3 === 0 ? 0 : 7 * i };
    return {
      date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      byAgent,
      costByAgent: { claude: (i + 1) / 100, codex: 0.005 },
    };
  });
}

const sum = (rows: { byAgent: Record<string, number> }[]) =>
  rows.reduce((s, r) => s + Object.values(r.byAgent).reduce((a, b) => a + b, 0), 0);

describe("buckets", () => {
  test("45 days stay daily", () => {
    const input = days(45);
    const out = buckets(input);
    expect(out).toHaveLength(45);
    expect(out[0]).toEqual({ first: "2026-05-01", last: "2026-05-01", byAgent: input[0]?.byAgent, costByAgent: input[0]?.costByAgent });
  });

  test("46 days become 7-day bars", () => {
    expect(buckets(days(46))).toHaveLength(7);
  });

  test("180 days become 26 weekly buckets with a first and last day, and the same total", () => {
    const input = days(180);
    const out = buckets(input);
    expect(out).toHaveLength(26);
    expect(out[0]).toMatchObject({ first: "2026-05-01", last: "2026-05-07" });
    expect(out[1]).toMatchObject({ first: "2026-05-08", last: "2026-05-14" });
    expect(out[25]).toMatchObject({ first: "2026-10-23", last: "2026-10-27" });
    expect(out[0]?.byAgent.claude).toBe([0, 1, 2, 3, 4, 5, 6].reduce((s, i) => s + 1000 + i, 0));
    expect(out[0]?.costByAgent.codex).toBeCloseTo(0.035, 10);
    expect(sum(out)).toBe(sum(input));
  });

  test("no days, no buckets", () => {
    expect(buckets([])).toEqual([]);
  });

  test("agent ids are plain keys, even __proto__", () => {
    const input = days(100).map((d) => ({
      date: d.date,
      byAgent: Object.fromEntries([["__proto__", 5]]),
      costByAgent: Object.fromEntries([["__proto__", 0.5]]),
    }));
    const out = buckets(input);
    expect(Object.getPrototypeOf(out[0]?.byAgent)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(out[0]?.byAgent, "__proto__")?.value).toBe(35);
    expect(Object.getPrototypeOf(out[0]?.costByAgent)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(out[0]?.costByAgent, "__proto__")?.value).toBeCloseTo(3.5, 10);
  });
});

describe("series", () => {
  test("bySeries follows the fixed order, whatever the totals; other agents share the last one", () => {
    expect(bySeries({ copilot: 99, claude: 1, codex: 0 })).toEqual([1, 0, 0, 0, 99, 0]);
    expect(bySeries({ zed: 5, cursor: 1, gemini: 2 })).toEqual([0, 0, 2, 0, 0, 6]);
    expect(bySeries({})).toEqual([0, 0, 0, 0, 0, 0]);
  });

  test("bySeries leaves out negative and non-finite values", () => {
    expect(bySeries({ claude: -3, codex: Number.NaN, gemini: 4 })).toEqual([0, 0, 4, 0, 0, 0]);
  });

  test("bySeries keeps __proto__ an ordinary agent", () => {
    expect(bySeries(Object.fromEntries([["__proto__", 5]]))).toEqual([0, 0, 0, 0, 0, 5]);
  });

  test("seriesValues reads tokens or cost, and seriesTotals sums each series over the bars", () => {
    const data = buckets(days(2));
    expect(seriesValues(data, "tokens")).toEqual([[1000, 0, 0, 0, 0, 0], [1001, 7, 0, 0, 0, 0]]);
    const cost = seriesValues(data, "cost");
    expect(cost[1]).toEqual([0.02, 0.005, 0, 0, 0, 0]);
    expect(seriesTotals(seriesValues(data, "tokens"))).toEqual([2001, 7, 0, 0, 0, 0]);
    expect(seriesTotals([])).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("axis steps", () => {
  test("niceTicks are round steps from zero up to or past the maximum", () => {
    expect(niceTicks(24.8e6)).toEqual([0, 10e6, 20e6, 30e6]);
    expect(niceTicks(100)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(0.9)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  test("niceTicks of nothing, a negative or a non-finite maximum is just zero", () => {
    expect(niceTicks(0)).toEqual([0]);
    expect(niceTicks(-5)).toEqual([0]);
    expect(niceTicks(Number.NaN)).toEqual([0]);
    expect(niceTicks(Number.POSITIVE_INFINITY)).toEqual([0]);
  });

  test("shortTick writes a round number short", () => {
    expect(shortTick(0)).toBe("0");
    expect(shortTick(500)).toBe("500");
    expect(shortTick(2500)).toBe("2.5K");
    expect(shortTick(25e6)).toBe("25M");
    expect(shortTick(3e9)).toBe("3B");
    expect(shortTick(1.5e12)).toBe("1.5T");
    expect(shortTick(0.25)).toBe("0.25");
  });
});

describe("drawChart", () => {
  const draw = (...rows: number[][]) =>
    drawChart(new Window().document as unknown as Document, {
      labels: rows.map((_, i) => `d${i}`),
      values: rows,
      tick: shortTick,
      ariaLabel: "Tokens",
    }, 600);
  const classes = (g: Element) => [...g.querySelectorAll("rect:not(.col), path")].map((s) => s.getAttribute("class"));

  test("stacks the fixed order bottom to top, with the whole column first and no tooltip", () => {
    const { bars } = draw([20, 0, 0, 0, 10, 15]);
    const bar = bars[0] as Element;
    expect(bar.firstElementChild?.getAttribute("class")).toBe("col");
    expect(classes(bar)).toEqual(["ag-claude", "ag-copilot", "ag-other"]);
    expect(bar.querySelector("title")).toBeNull();
  });

  test("an agent keeps its colour whatever else is shown", () => {
    expect(classes(draw([0, 10, 0, 0, 0, 0]).bars[0] as Element)).toEqual(["ag-codex"]);
    expect(draw([0, 10, 0, 0, 0, 0]).bars[0]?.querySelector("path")?.getAttribute("class")).toBe("ag-codex");
    expect(classes(draw([100, 10, 0, 0, 0, 0]).bars[0] as Element)).toEqual(["ag-claude", "ag-codex"]);
  });

  test("segments are separated by a 2-unit gap and only the top one is rounded", () => {
    const bar = draw([50, 50, 0, 0, 0, 0]).bars[0] as Element;
    const bottom = bar.querySelector("rect:not(.col)") as Element;
    const top = bar.querySelector("path") as Element;
    expect(bar.querySelectorAll("rect:not(.col)")).toHaveLength(1);
    expect(bar.querySelectorAll("path")).toHaveLength(1);
    const bottomTop = Number(bottom.getAttribute("y"));
    // The top segment's path starts at its bottom-left corner, 2 units above the segment below.
    const start = /^M\s*([\d.]+)[ ,]([\d.]+)/.exec(top.getAttribute("d") ?? "");
    expect(Number(start?.[2])).toBeCloseTo(bottomTop - 2, 5);
    expect(top.getAttribute("d")).toMatch(/[aAqQ]/);
  });

  test("keeps role=img and its summary label", () => {
    const { svg } = draw([1, 0, 0, 0, 0, 0]);
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Tokens");
  });

  test("returns one group per bar and the column width; axis labels are round steps", () => {
    const { svg, bars, barWidth } = draw([24_800_000, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0]);
    expect(bars).toHaveLength(2);
    expect(barWidth).toBe((600 - 48) / 2);
    const texts = [...svg.querySelectorAll("text")].map((t) => t.textContent);
    expect(texts).toEqual(expect.arrayContaining(["0", "10M", "20M", "30M"]));
  });

  describe("a bar's width", () => {
    const at900 = (count: number) =>
      drawChart(new Window().document as unknown as Document, {
        labels: Array.from({ length: count }, (_, i) => `d${i}`),
        values: Array.from({ length: count }, () => [10, 10, 0, 0, 0, 0]),
        tick: shortTick,
        ariaLabel: "Tokens",
      }, 900);
    const segment = (g: Element) => g.querySelector("rect:not(.col)") as Element;

    test("one bar is capped at 56 and centred in its column", () => {
      const { bars, barWidth } = at900(1);
      expect(barWidth).toBe(852);
      expect(Number(segment(bars[0] as Element).getAttribute("width"))).toBe(56);
      expect(Number(segment(bars[0] as Element).getAttribute("x"))).toBeCloseTo(48 + (852 - 56) / 2, 5);
    });

    test("many bars use 72% of their column", () => {
      const { bars, barWidth } = at900(20);
      expect(barWidth).toBeCloseTo(42.6, 5);
      const g = bars[3] as Element;
      expect(Number(segment(g).getAttribute("width"))).toBeCloseTo(42.6 * 0.72, 1);
      expect(Number(segment(g).getAttribute("x"))).toBeCloseTo(48 + 3 * 42.6 + (42.6 - 42.6 * 0.72) / 2, 1);
    });
  });
});
