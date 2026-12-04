import { ACTIVE_DAY_TOKENS, scoreOf, type MemberStage, type MemberStageCounts, type Score } from "@teamusage/shared";
import { dayOf, windowDates } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";

/** Each member's days of usage, by date. */
export type DayIndex = Map<number, Map<string, MemberDayRow>>;

/** A member's score for one window: the 28 daily values it was computed from, oldest first, and whether the member joined inside the window. */
export type MemberScore = { days: number[]; score: Score; isNew: boolean };

/** Whether the score calls a day with that many score tokens active. */
export const isActiveDay = (scoreTokens: number): boolean => scoreTokens >= ACTIVE_DAY_TOKENS;

/** A member's score tokens on each of `dates`; 0 on a day without a row. */
export function scoreTokensOn(memberDays: Map<string, MemberDayRow> | undefined, dates: readonly string[]): number[] {
  return dates.map((date) => memberDays?.get(date)?.scoreTokens ?? 0);
}

/** The score of every member for the 28 days ending on `to`; a member without usage scores 0. */
export function memberScores(members: readonly CompanyMember[], days: DayIndex, to: string): Map<number, MemberScore> {
  const dates = windowDates(to);
  const firstDay = dates[0]!;
  return new Map(
    members.map((member) => {
      const values = scoreTokensOn(days.get(member.id), dates);
      return [member.id, { days: values, score: scoreOf(values), isNew: dayOf(member.joinedAt) >= firstDay }];
    }),
  );
}

/** How many of `stages` are at each of the four stages a member can be at. */
export function countStages(stages: Iterable<MemberStage>): MemberStageCounts {
  const counts: MemberStageCounts = { daily: 0, regular: 0, occasional: 0, not_started: 0 };
  for (const stage of stages) counts[stage] += 1;
  return counts;
}
