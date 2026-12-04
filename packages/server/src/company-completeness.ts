import type { Completeness } from "@teamusage/shared";
import { sum } from "./company-math.js";
import type { CompanyMember } from "./company-members.js";
import type { WindowPlanRow } from "./company-plan-rows.js";

/**
 * What is known of one member's data: the last sync, whether work counts were sent, and how much of the usage of
 * `accounts`, the member's accounts in the window, carries no account. The share is over every account's tokens, so
 * it reads the same whatever the score counts.
 */
export function completenessOf(member: CompanyMember, accounts: readonly WindowPlanRow[]): Completeness {
  const tokens = sum(accounts.map((account) => account.scoreTokens));
  const unlabelled = sum(accounts.filter((account) => account.kind === null).map((account) => account.scoreTokens));
  return {
    lastSyncAt: member.lastSyncAt,
    sentWorkCounts: member.sentWorkCounts,
    unlabelledShare: tokens === 0 ? null : unlabelled / tokens,
  };
}
