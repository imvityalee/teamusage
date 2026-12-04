import { addDays, validateActivityRecord, type ActivityRecord } from "@teamusage/shared";
import type { ActivityDeps, ActivityResult, LeftOut } from "./activity/collect-activity.js";

/**
 * The longest a sync waits for the reader of the session logs. A full read took 8 to 30 s on a real machine and 54 s
 * while it was busy; with the waits an upload may make, a sync still ends before another may take its lock.
 */
export const WORK_COUNTS_TIMEOUT_MS = 120_000;
export const WORK_COUNTS_LEFT_OUT = "Work counts are left out of this sync: the session logs could not be read.";

/** The reader of the session logs, as a sync calls it. */
export type CollectActivity = (deps: Partial<ActivityDeps>) => Promise<ActivityResult>;

/** What a sync takes from the session logs; empty when they could not be read. */
export interface WorkCounts {
  /** The work counts to send: the days of the sync's window. */
  activity?: ActivityRecord[];
  /** The reader's tally of what the counts leave out. */
  leftOut?: LeftOut;
  /** With `daysNotOf`: the local days on which the logs show another login. */
  otherLoginDays?: ReadonlySet<string>;
}

interface Ask {
  /** The first day of the sync's window; undefined for all history. */
  since: string | undefined;
  /** The current login's organisation id, when the days of other logins are wanted. It is passed to the reader only. */
  daysNotOf?: string;
  quiet: boolean;
}

/** The local start of the day before `since`: a log with an entry on `since` or later was changed after it, with a day to spare. */
const startOfDayBefore = (since: string): number => new Date(`${addDays(since, -1)}T00:00:00`).getTime();

/** The reader's answer, or a rejection when it has none after WORK_COUNTS_TIMEOUT_MS; the reader is then told to stop. */
async function inTime(read: (signal: AbortSignal) => Promise<ActivityResult>): Promise<ActivityResult> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the session logs took too long to read")), WORK_COUNTS_TIMEOUT_MS);
  });
  try {
    return await Promise.race([read(stop.signal), tooLate]);
  } catch (e) {
    stop.abort();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The records dated in the window that the server would accept. One with anything beside its eight fields is not
 * among them, so nothing else a reader returned can reach the server.
 */
function recordsToSend(records: ActivityRecord[], since: string | undefined, now: Date): ActivityRecord[] {
  return records
    .map((record) => validateActivityRecord(record, now))
    .filter((record): record is ActivityRecord => typeof record !== "string" && (since === undefined || record.date >= since));
}

/**
 * Reads the work counts of a sync's window from the session logs: with `since`, only the logs changed since the day
 * before it are read and only the days from it on are given. The reader never stops or changes the sync: when it
 * throws or takes too long, nothing is given, and one line says so unless `quiet`.
 */
export async function readWorkCounts(
  deps: { collectActivity: CollectActivity; now: () => Date; log: (line: string) => void },
  { since, daysNotOf, quiet }: Ask,
): Promise<WorkCounts> {
  const now = deps.now();
  const modifiedSince = since === undefined ? undefined : startOfDayBefore(since);
  try {
    const read = await inTime((signal) => deps.collectActivity({ now, signal, modifiedSince, daysNotOf }));
    return {
      activity: recordsToSend(read.records, since, now),
      leftOut: read.leftOut,
      ...(read.otherLoginDays ? { otherLoginDays: new Set(read.otherLoginDays) } : {}),
    };
  } catch {
    if (!quiet) deps.log(WORK_COUNTS_LEFT_OUT);
    return {};
  }
}
