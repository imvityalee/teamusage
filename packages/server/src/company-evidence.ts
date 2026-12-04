import type { EvidenceDay, MemberEvidence } from "@teamusage/shared";
import type { WorkDayRow } from "./activity-rows.js";
import type { CompanyMember } from "./company-members.js";
import { isActiveDay, type MemberScore } from "./company-scores.js";

const NOT_SENT = { sessions: null, fileEdits: null, linesAdded: null, linesAddedExisting: null, linesRemoved: null };

/** A day's work counts: zeros on a day without a row, unknown for a member who has sent none yet. */
function workOn(row: WorkDayRow | undefined, sentWorkCounts: boolean): Omit<EvidenceDay, "date" | "scoreTokens" | "active"> {
  if (!sentWorkCounts) return NOT_SENT;
  return {
    sessions: row?.sessions ?? 0,
    fileEdits: row?.edits ?? 0,
    linesAdded: row?.linesAdded ?? 0,
    linesAddedExisting: row?.linesAddedExisting ?? 0,
    linesRemoved: row?.linesRemoved ?? 0,
  };
}

/**
 * What one member's score was added up from: the window's days (`dates`, in the order of the score's `days`), each
 * with its tokens and its work counts, and the score's parts.
 */
export function evidenceOf(member: CompanyMember, found: MemberScore, memberWorkDays: Map<string, WorkDayRow> | undefined, dates: readonly string[]): MemberEvidence {
  const { score } = found;
  return {
    memberId: member.id,
    version: score.version,
    score: score.score,
    stage: score.stage,
    parts: score.parts,
    days: dates.map((date, i) => {
      const scoreTokens = found.days[i]!;
      return { date, scoreTokens, active: isActiveDay(scoreTokens), ...workOn(memberWorkDays?.get(date), member.sentWorkCounts) };
    }),
  };
}
