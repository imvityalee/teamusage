import type { UsageRecord } from "@teamusage/shared";
import { labelRecords, type Logins } from "./account.js";
import type { Deps, SyncResult } from "./sync.js";
import { withinWindow } from "./usage-window.js";

/** What a sync collected; SyncResult adds what the server did with it. */
type Collected = Pick<SyncResult, "days" | "agents" | "records" | "outOfWindow">;

/** The record lists to upload, in order, and what they hold. */
export interface UploadPlan {
  passes: UsageRecord[][];
  summary: Collected;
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
 * dry run and every upload see only what will be sent. A plain sync is one pass from `since`. With --label-history a
 * normal pass goes first (labels only today and yesterday, as a plain sync does), so the totals on the server are
 * already equal when the history pass (all history, every day labelled) arrives: it can then only fill labels and
 * plans that are missing, never replace one. A dry run shows only the history pass, and the count left out is its own.
 */
export async function planUpload(
  deps: Deps,
  labels: { logins: Logins; today: string },
  since: string | undefined,
  opts: { history: boolean; dryRun: boolean },
): Promise<UploadPlan> {
  const pass = async (from: string | undefined, labelAll: boolean): Promise<Pass> => {
    const labelled = labelRecords((await deps.collect(from)).map(onlyRecordFields), labels.logins, labels.today, { history: labelAll });
    return withinWindow(labelled, deps.now());
  };
  if (!opts.history) {
    const plain = await pass(since, false);
    return { passes: [plain.records], summary: summarize(plain) };
  }
  const all = await pass(undefined, true);
  const passes = opts.dryRun ? [all] : [await pass(since, false), all];
  return { passes: passes.map((p) => p.records), summary: summarize(all) };
}
