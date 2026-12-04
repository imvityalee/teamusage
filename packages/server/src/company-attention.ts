import type { AttentionEntry, CompanyAttention } from "@teamusage/shared";
import { dayOf, daysFrom } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";

/** A member not seen for more than this many days needs attention; for more than the second number, more of it. */
export const NOT_SEEN_DAYS = 7;
export const LONG_NOT_SEEN_DAYS = 30;

/** Each member's latest day with any tokens among `rows`; a member without such a day is absent. */
export function lastActiveDays(rows: readonly MemberDayRow[]): Map<number, string> {
  const last = new Map<number, string>();
  for (const row of rows) {
    if (row.allTokens > 0 && row.date > (last.get(row.memberId) ?? "")) last.set(row.memberId, row.date);
  }
  return last;
}

/**
 * The members not seen for more than 7 days before `to`, and for more than 30; a member is in one list at most. A
 * member without usage is counted from the day they joined, so one who joined within the last 7 days is not listed.
 */
export function attentionOf(members: readonly CompanyMember[], lastActive: ReadonlyMap<number, string>, to: string): CompanyAttention {
  const attention: CompanyAttention = { notSeen7: [], notSeen30: [] };
  for (const member of members) {
    const lastActiveDay = lastActive.get(member.id) ?? null;
    const notSeenDays = daysFrom(lastActiveDay ?? dayOf(member.joinedAt), to);
    const entry: AttentionEntry = { memberId: member.id, lastActiveDay, lastSyncAt: member.lastSyncAt };
    if (notSeenDays > LONG_NOT_SEEN_DAYS) attention.notSeen30.push(entry);
    else if (notSeenDays > NOT_SEEN_DAYS) attention.notSeen7.push(entry);
  }
  return attention;
}
