import type { UsageRecord } from "@teamusage/shared";
import type { Config } from "./config.js";

/** The records a history pass labels with the current login whatever their date; every other record is labelled as in a plain pass. */
export type HistoryScope = (record: UsageRecord) => boolean;

/** --label-history: every Claude and Codex day, on the person's word that the current logins were used all along. */
export const ALL_HISTORY: HistoryScope = () => true;

/**
 * The pass a sync runs by itself: every Claude day but those on which the session logs show another login, so that a
 * second account's day is not labelled as the current one's. Codex days are left to --label-history.
 */
export const claudeHistoryExcept = (days: ReadonlySet<string>): HistoryScope => (record) => record.agent === "claude" && !days.has(record.date);

/**
 * Whether this sync should label the Claude history by itself: the first sync of a config, and the first one of a
 * config whose history was never labelled. Only a sync that waits for the server runs it (the history pass doubles
 * the requests, and a sync that does not wait would fail on the server's limit after its plain pass was stored); any
 * other leaves it to the next one. A dry run shows what a waiting sync would do.
 */
export function automaticHistoryDue(
  cfg: Pick<Config, "lastSuccessfulSync" | "historyLabelled">,
  opts: { history: boolean; patient: boolean; dryRun: boolean },
): boolean {
  const neverLabelled = cfg.lastSuccessfulSync === undefined || cfg.historyLabelled !== true;
  return neverLabelled && !opts.history && (opts.patient || opts.dryRun);
}

/** How many days of Claude usage a pass leaves without a label. */
export const unlabelledClaudeDays = (records: UsageRecord[]): number =>
  new Set(records.filter((r) => r.agent === "claude" && r.account === undefined).map((r) => r.date)).size;
