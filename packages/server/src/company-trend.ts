import { scoreOf, type TrendColumn } from "@teamusage/shared";
import { addMonths, dayOf, monthOf, monthRange, windowDates } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { DateRange, MemberDayRow } from "./company-rows.js";
import { countStages, scoreTokensOn, type DayIndex } from "./company-scores.js";

/** The trend's columns: calendar months, the month of the view's date last. */
const TREND_MONTHS = 6;

/** The days the trend reads: from the first day of its first month to `to`. Every column's window lies inside it. */
export function trendRange(to: string): DateRange {
  return { from: monthRange(addMonths(monthOf(to), -(TREND_MONTHS - 1))).from, to };
}

/**
 * The stage counts of each of the six months that end with the month of `to`, oldest first. A column scores the 28
 * days that end on its month's last day; the current month's end on `to`.
 */
export function trendColumns(members: readonly CompanyMember[], days: DayIndex, to: string): TrendColumn[] {
  return Array.from({ length: TREND_MONTHS }, (_, i) => {
    const monthsBack = TREND_MONTHS - 1 - i;
    const month = addMonths(monthOf(to), -monthsBack);
    const current = monthsBack === 0;
    const end = current ? to : monthRange(month).to;
    const dates = windowDates(end);
    const present = current ? members : members.filter((member) => wasThere(member, days.get(member.id), end, dates));
    return { month, to: end, stages: countStages(present.map((member) => scoreOf(scoreTokensOn(days.get(member.id), dates)).stage)) };
  });
}

/**
 * Whether a past column counts the member: they had joined by its last day, or its window holds tokens of theirs (a
 * first sync brings the usage from before the day they joined). Otherwise they were not there to be "not started".
 */
function wasThere(member: CompanyMember, memberDays: Map<string, MemberDayRow> | undefined, end: string, dates: readonly string[]): boolean {
  return dayOf(member.joinedAt) <= end || dates.some((date) => (memberDays?.get(date)?.allTokens ?? 0) > 0);
}
