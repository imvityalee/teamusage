import { ACTIVE_DAY_TOKENS, scoreOf, type MemberStage, type MemberStageCounts, type Score } from "@teamusage/shared";
import { latestLocalDayOf } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";

/** Each member's days of usage, by date. */
export type DayIndex = Map<number, Map<string, MemberDayRow>>;

/**
 * A member's score for one window: the 28 daily values it was computed from, oldest first, and whether the member
 * joined inside the window. The join is a UTC time and the window's days are local ones, so `isNew` goes by the latest
 * local day the join can have been: it stays a day too long rather than ending a day early.
 */
export type MemberScore = { days: number[]; score: Score; isNew: boolean };

/** Whether the score calls a day with that many score tokens active. */
export const isActiveDay = (scoreTokens: number): boolean => scoreTokens >= ACTIVE_DAY_TOKENS;

/** A member's score tokens on each of `dates`; 0 on a day without a row. */
export function scoreTokensOn(memberDays: Map<string, MemberDayRow> | undefined, dates: readonly string[]): number[] {
  return dates.map((date) => memberDays?.get(date)?.scoreTokens ?? 0);
}

/** The score of every member for the window's 28 `dates`, oldest first; a member without usage scores 0. */
export function memberScores(members: readonly CompanyMember[], days: DayIndex, dates: readonly string[]): Map<number, MemberScore> {
  const firstDay = dates[0]!;
  return new Map(
    members.map((member) => {
      const values = scoreTokensOn(days.get(member.id), dates);
      return [member.id, { days: values, score: scoreOf(values), isNew: latestLocalDayOf(member.joinedAt) >= firstDay }];
    }),
  );
}

/** How many of `stages` are at each of the four stages a member can be at. */
export function countStages(stages: Iterable<MemberStage>): MemberStageCounts {
  const counts: MemberStageCounts = { daily: 0, regular: 0, occasional: 0, not_started: 0 };
  for (const stage of stages) counts[stage] += 1;
  return counts;
}
