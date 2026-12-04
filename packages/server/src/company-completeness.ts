import type { Completeness } from "@teamusage/shared";
import { sum } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";

/**
 * What is known of one member's data: the last sync, whether work counts were sent, and how much of the usage on
 * `dates` carries no account. The share is over every account's tokens, so it reads the same whatever the score counts.
 */
export function completenessOf(member: CompanyMember, memberDays: Map<string, MemberDayRow> | undefined, dates: readonly string[]): Completeness {
  const rows = dates.flatMap((date) => memberDays?.get(date) ?? []);
  const tokens = sum(rows.map((row) => row.allScoreTokens));
  return {
    lastSyncAt: member.lastSyncAt,
    sentWorkCounts: member.sentWorkCounts,
    unlabelledShare: tokens === 0 ? null : sum(rows.map((row) => row.unlabelledScoreTokens)) / tokens,
  };
}
