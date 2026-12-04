import { isCompanyAccount } from "@teamusage/shared";
import type { Logins } from "./account.js";
import type { Config, ConfigUpdate } from "./config.js";
import { automaticHistoryDue } from "./history-pass.js";
import { windowStart } from "./sync-since.js";
import type { Deps } from "./sync.js";
import { readWorkCounts, WORK_COUNTS_QUICK_TIMEOUT_MS, WORK_COUNTS_TIMEOUT_MS, type WorkCounts } from "./work-counts.js";

/** What the pass that labels the Claude history takes from the logs: the days of other logins, and the first day the logs cover. */
export interface LabellingDays {
  otherLoginDays: ReadonlySet<string>;
  oldestLogDay?: string;
}

/** What a sync took from the session logs, and what its config remembers of the read once the upload succeeded. */
export interface SyncWork extends Pick<WorkCounts, "activity" | "leftOut"> {
  /** Set when this sync labels the Claude history by itself: it asked for these days and the logs gave them. */
  labelling?: LabellingDays;
  state: Pick<ConfigUpdate, "workCountsBackfilled" | "logsReadAt">;
}

type WorkDeps = Pick<Deps, "collectActivity" | "claudeOrganisationId" | "logsChangedSince" | "now" | "log">;
type WorkConfig = Pick<Config, "lastSuccessfulSync" | "historyLabelled" | "claudeHistoryLabelled" | "workCountsBackfilled" | "logsReadAt">;
/** `history`: --label-history; `patient`: the sync waits for its upload (every sync but the MCP tool's). */
export interface WorkOptions {
  history: boolean;
  patient: boolean;
  dryRun: boolean;
  quiet: boolean;
}

/**
 * The organisation whose history the sync labels by itself: the current Claude login's, when the pass is due and the
 * login is a company's (the kinds work counts are kept for). Under any other login nothing is labelled and the pass
 * stays due, so a personal login never labels the days of a company's.
 */
function organisationToLabel(deps: WorkDeps, cfg: WorkConfig, logins: Logins, opts: WorkOptions): string | undefined {
  const company = logins.claude !== null && isCompanyAccount(logins.claude);
  return company && automaticHistoryDue(cfg, opts) ? deps.claudeOrganisationId() : undefined;
}

/** Whether a log changed since the last read a successful sync made; true when no such read is known. */
async function changedSinceLastRead(deps: WorkDeps, cfg: WorkConfig): Promise<boolean> {
  const readAt = cfg.logsReadAt === undefined ? Number.NaN : Date.parse(cfg.logsReadAt);
  return Number.isNaN(readAt) || deps.logsChangedSince(readAt);
}

/**
 * Reads what a sync needs of the session logs, as little as it may.
 *
 * Every log is read only twice in a config's life, both by a sync that waits (a dry run shows what one would do): once
 * to send the work counts of every day the logs hold (`workCountsBackfilled` is unset), and once for the pass that
 * labels the Claude history, which needs the days of other logins. Any other sync reads its window, the days it sends
 * usage for: the counts of older days are sent once and never again, since the logs of days at the edge of what Claude
 * Code keeps are no longer whole and would replace fuller counts on the server. So a labelling pass after the backfill
 * reads every log and still gives the window's days only, and so does --label-history.
 *
 * A window read is skipped when no log changed since the last read of a successful sync. A sync that does not wait
 * reads its window only and for a short time, and leaves both full reads to the next that waits.
 */
export async function readSyncWork(deps: WorkDeps, cfg: WorkConfig, labels: { logins: Logins; today: string }, opts: WorkOptions): Promise<SyncWork> {
  const waits = opts.patient || opts.dryRun;
  const backfill = waits && cfg.workCountsBackfilled !== true;
  const daysNotOf = organisationToLabel(deps, cfg, labels.logins, opts);
  const readAll = backfill || daysNotOf !== undefined;
  if (!readAll && !(await changedSinceLastRead(deps, cfg))) return { activity: [], state: {} };

  const window = windowStart(cfg.lastSuccessfulSync, labels.today);
  const readAt = deps.now().toISOString();
  const counts = await readWorkCounts(deps, {
    readFrom: readAll ? undefined : window,
    sendFrom: backfill ? undefined : window,
    daysNotOf,
    quiet: opts.quiet,
    timeoutMs: waits ? WORK_COUNTS_TIMEOUT_MS : WORK_COUNTS_QUICK_TIMEOUT_MS,
  });
  const { activity, leftOut, otherLoginDays, oldestLogDay } = counts;
  if (activity === undefined) return { state: {} };
  return {
    activity,
    leftOut,
    ...(daysNotOf !== undefined && otherLoginDays ? { labelling: { otherLoginDays, oldestLogDay } } : {}),
    state: { logsReadAt: readAt, ...(backfill ? { workCountsBackfilled: true } : {}) },
  };
}
