import { validateActivity, validateBatch, type ActivityRecord, type UsageRecord } from "@teamusage/shared";

/** What a sync's body holds: its usage records and, from a client that sends them, its work counts. */
export type SyncBody = { records: UsageRecord[]; activity?: ActivityRecord[] };

/**
 * Reads the body of `POST /api/usage`. The work counts are optional (an older client sends none) and checked like the
 * usage records: one bad entry refuses the whole body. `now` decides which dates are accepted.
 */
export function parseSyncBody(body: unknown, now: Date): ({ ok: true } & SyncBody) | { ok: false; error: string } {
  const batch = validateBatch(body, now);
  if (!batch.ok) return batch;
  const sent = (body as { activity?: unknown }).activity;
  if (sent === undefined) return batch;
  const activity = validateActivity(sent, now);
  return activity.ok ? { ...batch, activity: activity.records } : activity;
}
