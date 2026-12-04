import type { ActivityRecord, UsageRecord } from "@teamusage/shared";

/**
 * The body of one upload: usage records, and work counts when there are any. A server that does not know work counts
 * reads the records and passes over the rest; without work counts the body is what every earlier client sent.
 */
export interface UploadBody {
  records: UsageRecord[];
  activity?: ActivityRecord[];
}

export const uploadBody = (records: UsageRecord[], activity: ActivityRecord[] = []): UploadBody =>
  activity.length > 0 ? { records, activity } : { records };

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * The work counts in lists of whole days, each of at most `size` records unless one day alone has more: the server
 * replaces a machine's day with what one request holds for it, so a day is never split over two.
 */
function wholeDays(activity: ActivityRecord[], size: number): ActivityRecord[][] {
  const days = new Map<string, ActivityRecord[]>();
  for (const record of activity) days.set(record.date, [...(days.get(record.date) ?? []), record]);
  const out: ActivityRecord[][] = [];
  for (const day of days.values()) {
    const last = out.at(-1);
    if (last && last.length + day.length <= size) last.push(...day);
    else out.push([...day]);
  }
  return out;
}

/**
 * The bodies of a sync's uploads, in order: each pass's records in requests of at most `size`, and the work counts
 * with the first of them, in lists of whole days. Work counts beyond the requests the records make go in requests
 * without records.
 */
export function uploadBodies(passes: UsageRecord[][], activity: ActivityRecord[], size: number): UploadBody[] {
  const records = passes.flatMap((pass) => chunks(pass, size));
  const counts = wholeDays(activity, size);
  return Array.from({ length: Math.max(records.length, counts.length) }, (_, i) => uploadBody(records[i] ?? [], counts[i]));
}
