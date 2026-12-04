import type { GroupWork, WorkTotals } from "@teamusage/shared";
import type { WorkDayRow } from "./activity-rows.js";
import { median, sum } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";

/** Each member's days of work counts, by date. */
export type WorkIndex = Map<number, Map<string, WorkDayRow>>;

/** One member's work counts over the window. The lines are for the team's totals: no group and no list of people shows them. */
export type MemberWork = {
  /** Days with a file edit. */
  engagedDays: number;
  /** Days with a session or a file edit. */
  workedDays: number;
  fileEdits: number;
  linesAdded: number;
  linesAddedExisting: number;
  linesRemoved: number;
  sessions: number;
};

/** A day with a file edit. */
export const isEngagedDay = (row: WorkDayRow): boolean => row.edits > 0;
/** A day with a session or a file edit. */
export const isWorkedDay = (row: WorkDayRow): boolean => row.sessions > 0 || row.edits > 0;

/** The member's work on `dates` added up; null for a member who has sent no work counts, which is not zero work. */
export function memberWork(member: CompanyMember, memberDays: Map<string, WorkDayRow> | undefined, dates: readonly string[]): MemberWork | null {
  if (!member.sentWorkCounts) return null;
  const rows = dates.flatMap((date) => memberDays?.get(date) ?? []);
  return {
    engagedDays: rows.filter(isEngagedDay).length,
    workedDays: rows.filter(isWorkedDay).length,
    fileEdits: sum(rows.map((row) => row.edits)),
    linesAdded: sum(rows.map((row) => row.linesAdded)),
    linesAddedExisting: sum(rows.map((row) => row.linesAddedExisting)),
    linesRemoved: sum(rows.map((row) => row.linesRemoved)),
    sessions: sum(rows.map((row) => row.sessions)),
  };
}

const senders = (works: readonly (MemberWork | null)[]): MemberWork[] => works.filter((work) => work !== null);

/**
 * How many people the window's work counts are about: those with a day with a session or a file edit in it. A sender
 * whose counts are all from before the window adds nothing to its totals, so is not one of them.
 */
export const peopleAtWork = (works: readonly (MemberWork | null)[]): number => senders(works).filter((work) => work.workedDays > 0).length;

/** The work of a group's people added up, without lines; those who sent no work counts (null) add nothing and are not in the median. */
export function groupWork(works: readonly (MemberWork | null)[]): GroupWork {
  const sent = senders(works);
  return {
    fileEdits: sum(sent.map((work) => work.fileEdits)),
    sessions: sum(sent.map((work) => work.sessions)),
    engagedPeople: sent.filter((work) => work.engagedDays > 0).length,
    medianEngagedDays: median(sent.map((work) => work.engagedDays)),
    senders: sent.length,
  };
}

/** The work of the team's people added up: a group's counts and the lines. */
export function workTotals(works: readonly (MemberWork | null)[]): WorkTotals {
  const sent = senders(works);
  return {
    ...groupWork(works),
    linesAdded: sum(sent.map((work) => work.linesAdded)),
    linesAddedExisting: sum(sent.map((work) => work.linesAddedExisting)),
    linesRemoved: sum(sent.map((work) => work.linesRemoved)),
  };
}

/**
 * Over the people who sent work counts: their days with a file edit ÷ their days with a session or a file edit; null
 * when they had no such day. Tokens play no part in it.
 */
export function engagedShare(works: readonly (MemberWork | null)[]): number | null {
  const sent = senders(works);
  const workedDays = sum(sent.map((work) => work.workedDays));
  return workedDays === 0 ? null : sum(sent.map((work) => work.engagedDays)) / workedDays;
}
