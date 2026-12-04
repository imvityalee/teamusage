import type { ActivityRecord, UsageRecord } from "@teamusage/shared";
import { labelRecords, type Logins } from "./account.js";
import type { LeftOut } from "./activity/collect-activity.js";
import { ALL_HISTORY, claudeHistoryExcept, unlabelledClaudeDays, type HistoryScope } from "./history-pass.js";
import type { Deps, SyncResult } from "./sync.js";
import { withinWindow } from "./usage-window.js";
import { readWorkCounts } from "./work-counts.js";

/** What a sync collected; SyncResult adds what the server did with it. */
type Collected = Pick<SyncResult, "days" | "agents" | "records" | "outOfWindow">;

/** The history pass of a plan: asked for with --label-history, or run by the sync itself, which leaves some Claude days unlabelled. */
export type PlannedHistory = { automatic: false } | { automatic: true; unlabelledDays: number };

/** The record lists to upload, in order, the work counts that go with them, and what they hold. */
export interface UploadPlan {
  passes: UsageRecord[][];
  /** The work counts of the days the sync sends; none when the session logs could not be read. */
  activity: ActivityRecord[];
  /** The reader's tally of what the work counts leave out, when it read the logs. */
  leftOut?: LeftOut;
  /** Set when the last pass is a history pass. */
  history?: PlannedHistory;
  summary: Collected;
}

export interface PlanOptions {
  /** --label-history. */
  history: boolean;
  /** The sync may label the Claude history by itself (see `automaticHistoryDue`). */
  automatic: boolean;
  dryRun: boolean;
  quiet: boolean;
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
 * dry run and every upload see only what will be sent. A plain sync is one pass from `since`, with the work counts of
 * the days from `since`. A sync with a history pass sends a normal pass first (labels only today and yesterday, as a
 * plain sync does), so the totals on the server are already equal when the history pass (all history, labelled by its
 * scope) arrives: it can then only fill labels and plans that are missing, never replace one. Its work counts are of
 * all history too. A dry run shows only the history pass, and the count left out is its own.
 *
 * The history pass is --label-history's, or the sync's own when `opts.automatic`: then the session logs are asked for
 * the days of another login than the current one, and the pass runs only when there is a Claude login with an
 * organisation and the logs could be read. Otherwise the sync is a plain one and nothing is labelled by itself.
 */
export async function planUpload(deps: Deps, labels: { logins: Logins; today: string }, since: string | undefined, opts: PlanOptions): Promise<UploadPlan> {
  const organisationId = opts.automatic && labels.logins.claude !== null ? deps.claudeOrganisationId() : undefined;
  const allHistory = opts.history || organisationId !== undefined;
  const work = await readWorkCounts(deps, { since: allHistory ? undefined : since, daysNotOf: organisationId, quiet: opts.quiet });
  const ownScope = organisationId !== undefined && work.otherLoginDays ? claudeHistoryExcept(work.otherLoginDays) : undefined;
  const scope = opts.history ? ALL_HISTORY : ownScope;
  const counts = { activity: work.activity ?? [], leftOut: work.leftOut };

  const pass = async (from: string | undefined, history?: HistoryScope): Promise<Pass> => {
    const labelled = labelRecords((await deps.collect(from)).map(onlyRecordFields), labels.logins, labels.today, { history });
    return withinWindow(labelled, deps.now());
  };
  if (!scope) {
    const plain = await pass(since);
    return { ...counts, passes: [plain.records], summary: summarize(plain) };
  }
  const all = await pass(undefined, scope);
  const passes = opts.dryRun ? [all] : [await pass(since), all];
  const history: PlannedHistory = opts.history ? { automatic: false } : { automatic: true, unlabelledDays: unlabelledClaudeDays(all.records) };
  return { ...counts, passes: passes.map((p) => p.records), history, summary: summarize(all) };
}
