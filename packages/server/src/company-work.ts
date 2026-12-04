import type { WorkTotals } from "@teamusage/shared";
import type { WorkDayRow } from "./activity-rows.js";
import { median, sum } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import { isActiveDay, type MemberScore } from "./company-scores.js";

/** Each member's days of work counts, by date. */
export type WorkIndex = Map<number, Map<string, WorkDayRow>>;

/** One member's work counts over the window. The lines are for the group and team totals: no list of people shows them. */
export type MemberWork = {
  /** Days with a file edit. */
  engagedDays: number;
  fileEdits: number;
  linesAdded: number;
  linesAddedExisting: number;
  linesRemoved: number;
  sessions: number;
};

/** A day with a file edit. */
export const isEngagedDay = (row: WorkDayRow | undefined): boolean => row !== undefined && row.edits > 0;

/** The member's work on `dates` added up; null for a member who has never sent work counts, which is not zero work. */
export function memberWork(member: CompanyMember, memberDays: Map<string, WorkDayRow> | undefined, dates: readonly string[]): MemberWork | null {
  if (!member.sentWorkCounts) return null;
  const rows = dates.flatMap((date) => memberDays?.get(date) ?? []);
  return {
    engagedDays: rows.filter(isEngagedDay).length,
    fileEdits: sum(rows.map((row) => row.edits)),
    linesAdded: sum(rows.map((row) => row.linesAdded)),
    linesAddedExisting: sum(rows.map((row) => row.linesAddedExisting)),
    linesRemoved: sum(rows.map((row) => row.linesRemoved)),
    sessions: sum(rows.map((row) => row.sessions)),
  };
}

/** The work of several people added up; those who sent no work counts (null) add nothing and are not in the median. */
export function workTotals(works: readonly (MemberWork | null)[]): WorkTotals {
  const sent = works.filter((work) => work !== null);
  return {
    fileEdits: sum(sent.map((work) => work.fileEdits)),
    linesAdded: sum(sent.map((work) => work.linesAdded)),
    linesAddedExisting: sum(sent.map((work) => work.linesAddedExisting)),
    linesRemoved: sum(sent.map((work) => work.linesRemoved)),
    sessions: sum(sent.map((work) => work.sessions)),
    engagedPeople: sent.filter((work) => work.engagedDays > 0).length,
    medianEngagedDays: median(sent.map((work) => work.engagedDays)),
  };
}

/**
 * Of the active days of the members who sent work counts, the share that also had a file edit; null when they had no
 * active day. `dates` are the window's days, in the order of each score's `days`.
 */
export function engagedShare(members: readonly CompanyMember[], scores: ReadonlyMap<number, MemberScore>, work: WorkIndex, dates: readonly string[]): number | null {
  let active = 0;
  let activeAndEngaged = 0;
  for (const member of members.filter((m) => m.sentWorkCounts)) {
    const memberWorkDays = work.get(member.id);
    scores.get(member.id)!.days.forEach((scoreTokens, i) => {
      if (!isActiveDay(scoreTokens)) return;
      active += 1;
      if (isEngagedDay(memberWorkDays?.get(dates[i]!))) activeAndEngaged += 1;
    });
  }
  return active === 0 ? null : activeAndEngaged / active;
}
