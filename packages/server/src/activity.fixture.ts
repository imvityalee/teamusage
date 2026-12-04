// Test helper only: one day's work counts as the server's tests of them send and store it.
import type { AccountLabel, ActivityRecord } from "@teamusage/shared";

export const ACME: AccountLabel = { kind: "team", org: "Acme", plan: "team_premium" };

/** One day's work counts under Acme, each number with digits of its own. */
export const work = (date: string, over: Partial<ActivityRecord> = {}): ActivityRecord => ({
  date, agent: "claude", account: ACME, sessions: 2, edits: 30, linesAdded: 400, linesAddedExisting: 150, linesRemoved: 6000, ...over,
});
