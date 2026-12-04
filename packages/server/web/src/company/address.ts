import { isUsageDate, localIsoDate } from "@teamusage/shared";

/** What the address of `/company` says besides the team: the page's date, and whether the person asked for a view without names. */

/** The page's date: `?to=` when it is a date the server accepts, else today. */
export function pageDate(search: string, now: Date): string {
  const [only, ...more] = new URLSearchParams(search).getAll("to");
  return more.length === 0 && only !== undefined && isUsageDate(only, now) ? only : localIsoDate(now);
}

/** `?names=off`: the server leaves every name out of the answer. */
export const namesOff = (search: string): boolean => new URLSearchParams(search).get("names") === "off";
