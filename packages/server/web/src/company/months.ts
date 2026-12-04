import type { Lang } from "../lang.js";
import { locale } from "../lang.js";

/** "2026-11" as "Nov" (the trend's label) or "Nov 2026" (a month named with its year), in the page's language. */
export function monthLabel(lang: Lang, month: string, withYear: boolean): string {
  const options: Intl.DateTimeFormatOptions = withYear ? { month: "short", year: "numeric", timeZone: "UTC" } : { month: "short", timeZone: "UTC" };
  return new Intl.DateTimeFormat(locale(lang), options).format(new Date(`${month}-01T00:00:00Z`));
}
