import { addDays, parseIsoDate, WINDOW_DAYS } from "@teamusage/shared";
import type { DateRange } from "./company-rows.js";

// Small helpers the company view's builders share: a median, a sum, and the arithmetic of windows and months.

const DAY_MS = 86_400_000;
const MONTHS = 12;

/** The middle value; of an even count, the mean of the middle two; null of nothing. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

/** The score's window that ends on `to`: its first and last day. */
export function windowRange(to: string): DateRange {
  return { from: addDays(to, -(WINDOW_DAYS - 1)), to };
}

/** Every day of the score's window that ends on `to`, oldest first. */
export function windowDates(to: string): string[] {
  return Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(to, i - (WINDOW_DAYS - 1)));
}

/** Every day of `range`, oldest first. */
export function datesOf(range: DateRange): string[] {
  return Array.from({ length: daysFrom(range.from, range.to) + 1 }, (_, i) => addDays(range.from, i));
}

/**
 * The calendar day of an ISO time, in UTC. A usage date is the day of the machine that sent it, in its own time zone,
 * so the day a person saw when the time was stored is this day, the day before it or the day after it.
 */
export const dayOf = (isoTime: string): string => isoTime.slice(0, 10);

/** The earliest and the latest local day an ISO time can have been, anywhere. */
export const earliestLocalDayOf = (isoTime: string): string => addDays(dayOf(isoTime), -1);
export const latestLocalDayOf = (isoTime: string): string => addDays(dayOf(isoTime), 1);

/** The month of a date, `YYYY-MM`. */
export const monthOf = (date: string): string => date.slice(0, 7);

/** The month `months` after `month` (before it when negative). */
export function addMonths(month: string, months: number): string {
  const [year, monthOfYear] = month.split("-").map(Number) as [number, number];
  const index = year * MONTHS + (monthOfYear - 1) + months;
  return `${String(Math.floor(index / MONTHS)).padStart(4, "0")}-${String((index % MONTHS) + 1).padStart(2, "0")}`;
}

/** A calendar month from its first to its last day. */
export function monthRange(month: string): DateRange {
  return { from: `${month}-01`, to: addDays(`${addMonths(month, 1)}-01`, -1) };
}

/** How many days `to` is after `from`; negative when it is before. Both are valid dates. */
export function daysFrom(from: string, to: string): number {
  return (parseIsoDate(to)! - parseIsoDate(from)!) / DAY_MS;
}

/** The rows of each member by date. */
export function indexByMemberAndDate<T extends { memberId: number; date: string }>(rows: readonly T[]): Map<number, Map<string, T>> {
  const index = new Map<number, Map<string, T>>();
  for (const row of rows) {
    const days = index.get(row.memberId) ?? new Map<string, T>();
    days.set(row.date, row);
    index.set(row.memberId, days);
  }
  return index;
}
