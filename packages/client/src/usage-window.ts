import { MIN_USAGE_DATE, isUsageDate, type UsageRecord } from "@teamusage/shared";

/** The records whose date the server accepts at `now` (MIN_USAGE_DATE to tomorrow in UTC), in their order, and how many were left out. */
export function withinWindow(records: UsageRecord[], now: Date): { records: UsageRecord[]; leftOut: number } {
  const accepted = records.filter((r) => isUsageDate(r.date, now));
  return { records: accepted, leftOut: records.length - accepted.length };
}

export const leftOutMessage = (count: number): string =>
  `Left out ${count} records dated outside ${MIN_USAGE_DATE} to tomorrow; the server does not accept them.`;
