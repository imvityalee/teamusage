// Test helpers only (not part of the CLI bundle): what the tests of a sync with work counts share.
import type { AccountLabel, ActivityRecord } from "@teamusage/shared";
import type { ActivityResult } from "./activity/collect-activity.js";
import { nothingLeftOut } from "./activity/left-out.js";
import type { Db } from "../../server/src/db.js";

export const ACME: AccountLabel = { kind: "team", org: "Acme", plan: "team_premium" };

/** One day's work counts under Acme, each number with digits of its own. */
export const work = (date: string, over: Partial<ActivityRecord> = {}): ActivityRecord => ({
  date, agent: "claude", account: ACME, sessions: 2, edits: 30, linesAdded: 400, linesAddedExisting: 150, linesRemoved: 6000, ...over,
});

/** What a reader returns that read without trouble: `records`, and the days of another login when a test names them. */
export const reading = (records: ActivityRecord[] = [], otherLoginDays?: string[]): ActivityResult => ({
  records,
  files: { read: records.length, skipped: 0, unrecognised: 0 },
  leftOut: nothingLeftOut(),
  ...(otherLoginDays ? { otherLoginDays } : {}),
});

/** The server's usage rows as "date agent" to the account kind (null when not labelled), in that order. */
export function labelsOn(db: Db): Record<string, string | null> {
  const rows = db.prepare("select date, agent, account_kind as kind from usage order by date, agent").all() as { date: string; agent: string; kind: string | null }[];
  return Object.fromEntries(rows.map((r) => [`${r.date} ${r.agent}`, r.kind]));
}
