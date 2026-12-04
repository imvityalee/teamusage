import type { ActivityRecord, UsageRecord } from "@teamusage/shared";
import { labelRecords, type Logins } from "./account.js";
import type { LeftOut } from "./activity/collect-activity.js";
import type { ConfigUpdate } from "./config.js";
import { ALL_HISTORY, automaticLabels, claudeHistoryExcept, type AutomaticLabels, type HistoryScope } from "./history-pass.js";
import type { SyncWork } from "./sync-work.js";
import type { Deps, SyncResult } from "./sync.js";
import { withinWindow } from "./usage-window.js";

/** What a sync collected; SyncResult adds what the server did with it. */
type Collected = Pick<SyncResult, "days" | "agents" | "records" | "outOfWindow">;

/** The history pass of a plan: asked for with --label-history, or run by the sync itself, with what that did to the Claude days. */
export type PlannedHistory = { automatic: false } | ({ automatic: true } & AutomaticLabels);

/** The record lists to upload, in order, the work counts that go with them, and what they hold. */
export interface UploadPlan {
  passes: UsageRecord[][];
  /** The work counts of the days the sync sends; none when the session logs could not be read. */
  activity: ActivityRecord[];
  /** The reader's tally of what the work counts leave out, when it read the logs. */
  leftOut?: LeftOut;
  /** Set when the last pass is a history pass. */
  history?: PlannedHistory;
  /** What the config remembers of the read of the session logs once the plan was uploaded. */
  logsState: Pick<ConfigUpdate, "workCountsBackfilled" | "logsReadAt">;
  summary: Collected;
}

export interface PlanOptions {
  /** --label-history. */
  history: boolean;
  dryRun: boolean;
}

type Pass = ReturnType<typeof withinWindow>;

/** Copies exactly the UsageRecord fields, so nothing else collect() returned can reach the server. */
function onlyRecordFields(r: UsageRecord): UsageRecord {
  const { date, agent, model, input, output, cacheCreate, cacheRead, total, costUsd, unpriced } = r;
  return { date, agent, model, input, output, cacheCreate, cacheRead, total, costUsd, unpriced };
}

const summarize = ({ records, leftOut }: Pass): Collected => ({
  days: new Set(records.map((r) => r.date)).size,
  agents: [...new Set(records.map((r) => r.agent))].sort(),
  records: records.length,
  outOfWindow: leftOut,
});

/**
 * Collects and labels what to upload, and leaves out the records the server would refuse by date, so the summary, a
 * dry run and every upload see only what will be sent. The work counts are those `work` read. A plain sync is one pass
 * from `since`. A sync with a history pass sends a normal pass first (labels only today and yesterday, as a plain sync
 * does), so the totals on the server are already equal when the history pass (all history, labelled by its scope)
 * arrives: it can then only fill labels and plans that are missing, never replace one. A dry run shows only the
 * history pass, and the count left out is its own.
 *
 * The history pass is --label-history's, or the sync's own when `work.labelling` is set: the days of other logins were
 * asked of the session logs, which happens only for a company login whose pass is due, and the logs gave them.
 * Otherwise the sync is a plain one and nothing is labelled by itself.
 */
export async function planUpload(deps: Deps, labels: { logins: Logins; today: string }, since: string | undefined, work: SyncWork, opts: PlanOptions): Promise<UploadPlan> {
  const ownScope = work.labelling && claudeHistoryExcept(work.labelling.otherLoginDays);
  const scope = opts.history ? ALL_HISTORY : ownScope;
  const read = { activity: work.activity ?? [], leftOut: work.leftOut, logsState: work.state };

  const pass = async (from: string | undefined, history?: HistoryScope): Promise<Pass> => {
    const labelled = labelRecords((await deps.collect(from)).map(onlyRecordFields), labels.logins, labels.today, { history });
    return withinWindow(labelled, deps.now());
  };
  if (!scope) {
    const plain = await pass(since);
    return { ...read, passes: [plain.records], summary: summarize(plain) };
  }
  const all = await pass(undefined, scope);
  const passes = opts.dryRun ? [all] : [await pass(since), all];
  const history: PlannedHistory = opts.history ? { automatic: false } : { automatic: true, ...automaticLabels(all.records, work.labelling?.oldestLogDay) };
  return { ...read, passes: passes.map((p) => p.records), history, summary: summarize(all) };
}

/** What a sync that uploaded `plan` writes to the config besides the day and the agents: the labelling done and the logs read. */
export function stateAfter(plan: UploadPlan): ConfigUpdate {
  const labelled = plan.history === undefined ? {} : plan.history.automatic ? { claudeHistoryLabelled: true } : { historyLabelled: true };
  return { ...labelled, ...plan.logsState };
}
