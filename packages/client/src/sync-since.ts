import { addDays } from "@teamusage/shared";

/** A sync sends again the two days before the last successful one: their totals may have grown since. */
const twoDaysBefore = (day: string): string => addDays(day, -2);

/** undefined = all history; otherwise two calendar days before the last successful sync. */
export function syncSince(lastSuccessfulSync: string | undefined): string | undefined {
  return lastSuccessfulSync === undefined ? undefined : twoDaysBefore(lastSuccessfulSync);
}

/** The first day of a sync's window: `syncSince`, and for a config that never synced what a sync of `today` would start from. */
export function windowStart(lastSuccessfulSync: string | undefined, today: string): string {
  return twoDaysBefore(lastSuccessfulSync ?? today);
}
