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
 * Whether this sync should label the Claude history by itself: once for a config, unless --label-history already
 * labelled it. A config without a successful sync runs it whatever its flags say: its sync state was forgotten
 * because the server may have lost this machine's rows, the labels with them (a machine that registered again also
 * forgets its flags, so the sync after the one that resent everything labels the history). Only a sync that waits for the server
 * runs it (the history pass doubles the requests, and a sync that does not wait would fail on the server's limit
 * after its plain pass was stored); any other leaves it to the next one. A dry run shows what a waiting sync would do.
 */
export function automaticHistoryDue(
  cfg: Pick<Config, "lastSuccessfulSync" | "historyLabelled" | "claudeHistoryLabelled">,
  opts: { history: boolean; patient: boolean; dryRun: boolean },
): boolean {
  const labelled = cfg.historyLabelled === true || cfg.claudeHistoryLabelled === true;
  const due = cfg.lastSuccessfulSync === undefined || !labelled;
  return due && !opts.history && (opts.patient || opts.dryRun);
}

/** The days of Claude usage a pass the sync runs by itself labels and leaves, as counts. */
export interface AutomaticLabels {
  /** Days labelled that the session logs cover (the logs' oldest day or later), on which they show no other login. */
  coveredDays: number;
  /** Days labelled that are older than the session logs: nothing shows which login they were. */
  olderDays: number;
  /** Days left without a label: the logs show another login on them. */
  unlabelledDays: number;
}

/** Counts what the pass did with the Claude days of `records`; `oldestLogDay` is the first day the logs cover, if any. */
export function automaticLabels(records: UsageRecord[], oldestLogDay: string | undefined): AutomaticLabels {
  const claude = records.filter((r) => r.agent === "claude");
  const labelled = new Set(claude.filter((r) => r.account !== undefined).map((r) => r.date));
  const covered = [...labelled].filter((date) => oldestLogDay !== undefined && date >= oldestLogDay).length;
  return {
    coveredDays: covered,
    olderDays: labelled.size - covered,
    unlabelledDays: new Set(claude.filter((r) => r.account === undefined).map((r) => r.date)).size,
  };
}
