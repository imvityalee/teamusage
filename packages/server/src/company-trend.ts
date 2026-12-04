import { scoreOf, type TrendColumn } from "@teamusage/shared";
import { MIN_PEOPLE_DESCRIBED } from "./company-groups.js";
import { addMonths, dayOf, monthOf, monthRange, sum, windowDates } from "./company-math.js";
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
 * days that end on its month's last day; the current month's end on `to` and count every member given. A past column
 * counts a member who had joined by its last day, going by the UTC day of the join.
 */
export function trendColumns(members: readonly CompanyMember[], days: DayIndex, to: string): TrendColumn[] {
  return Array.from({ length: TREND_MONTHS }, (_, i) => {
    const monthsBack = TREND_MONTHS - 1 - i;
    const month = addMonths(monthOf(to), -monthsBack);
    const current = monthsBack === 0;
    const end = current ? to : monthRange(month).to;
    const dates = windowDates(end);
    const present = current ? members : members.filter((member) => wasThere(dayOf(member.joinedAt), days.get(member.id), end, dates));
    return { month, to: end, stages: countStages(present.map((member) => scoreOf(scoreTokensOn(days.get(member.id), dates)).stage)) };
  });
}

/**
 * Whether the 28 days `dates` that end on `end` count a member who joined on `joinedDay`: they had joined by `end`, or
 * the days hold tokens of theirs (a first sync brings the usage from before the day they joined). Otherwise they were
 * not there to be "not started".
 */
export function wasThere(joinedDay: string, memberDays: Map<string, MemberDayRow> | undefined, end: string, dates: readonly string[]): boolean {
  return joinedDay <= end || dates.some((date) => (memberDays?.get(date)?.allTokens ?? 0) > 0);
}

/**
 * The columns for an asker who is not a name viewer: those that count at least `MIN_PEOPLE_DESCRIBED` people. A month
 * of fewer, the asker one of them, would show the others' stages.
 */
export function trendWithoutNames(columns: readonly TrendColumn[]): TrendColumn[] {
  return columns.filter((column) => sum(Object.values(column.stages)) >= MIN_PEOPLE_DESCRIBED);
}
