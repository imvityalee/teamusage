import type { Stats } from "@teamusage/shared";
import { OTHER_SERIES, SERIES_CLASS, seriesOf } from "./agents.js";

/** The chart's data: days folded into bars, agents folded into the fixed series, and round axis steps. Drawing is in chart-draw.ts. */

/** What the bars measure. */
export type Metric = "tokens" | "cost";

export interface Bucket {
  /** The bar's first and last day, YYYY-MM-DD; the same day for a daily bar. */
  first: string;
  last: string;
  byAgent: Record<string, number>;
  costByAgent: Record<string, number>;
}

/** Ranges longer than this many days are drawn as weekly bars. */
export const WEEKLY_AFTER_DAYS = 45;

/** The sums of `key` over `days`, by agent. Agent ids are data: a Map plus fromEntries keeps `__proto__` an ordinary own key. */
function sumBy(days: Stats["daily"], key: "byAgent" | "costByAgent"): Record<string, number> {
  const sums = new Map<string, number>();
  for (const day of days) {
    for (const [agent, n] of Object.entries(day[key] ?? {})) sums.set(agent, (sums.get(agent) ?? 0) + n);
  }
  return Object.fromEntries(sums) as Record<string, number>;
}

/** One bar per day up to WEEKLY_AFTER_DAYS days, otherwise one per 7 days, counted from the first day. */
export function buckets(daily: Stats["daily"]): Bucket[] {
  const step = daily.length > WEEKLY_AFTER_DAYS ? 7 : 1;
  const out: Bucket[] = [];
  for (let i = 0; i < daily.length; i += step) {
    const days = daily.slice(i, i + step);
    out.push({ first: days[0]?.date ?? "", last: days[days.length - 1]?.date ?? "", byAgent: sumBy(days, "byAgent"), costByAgent: sumBy(days, "costByAgent") });
  }
  return out;
}

/** A bar's values by series, in the fixed bottom-to-top order (see agents.ts); every other agent shares the last one. */
export function bySeries(byAgent: Record<string, number>): number[] {
  const out = Array.from({ length: OTHER_SERIES + 1 }, () => 0);
  for (const [agent, n] of Object.entries(byAgent)) {
    const i = seriesOf(agent);
    out[i] = (out[i] ?? 0) + (Number.isFinite(n) && n > 0 ? n : 0);
  }
  return out;
}

/** Bar by series, for the metric. */
export function seriesValues(data: Bucket[], metric: Metric): number[][] {
  return data.map((b) => bySeries(metric === "cost" ? b.costByAgent : b.byAgent));
}

/** Each series' sum over all the bars. */
export function seriesTotals(values: number[][]): number[] {
  return SERIES_CLASS.map((_, k) => values.reduce((sum, row) => sum + (row[k] ?? 0), 0));
}

/** Round steps from zero to a round number at or above `max`: 24.8M → 0, 10M, 20M, 30M. */
export function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0) || !Number.isFinite(max)) return [0];
  const raw = max / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  const count = Math.ceil(max / step - 1e-9);
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

const trim = (n: number): string => String(Math.round(n * 100) / 100);

/** A short axis label for a round number: 25000000 → "25M", 2500 → "2.5K". */
export function shortTick(n: number): string {
  if (n >= 1e15) return `${trim(n / 1e15)}Q`;
  if (n >= 1e12) return `${trim(n / 1e12)}T`;
  if (n >= 1e9) return `${trim(n / 1e9)}B`;
  if (n >= 1e6) return `${trim(n / 1e6)}M`;
  if (n >= 1e3) return `${trim(n / 1e3)}K`;
  return trim(n);
}
