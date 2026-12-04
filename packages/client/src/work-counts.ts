import { addDays, validateActivityRecord, type ActivityRecord } from "@teamusage/shared";
import type { ActivityDeps, ActivityResult, LeftOut } from "./activity/collect-activity.js";

/**
 * The longest a sync that waits for its upload waits for the reader of the session logs. A full read took 8 to 30 s on a
 * real machine and 54 s while it was busy; with the waits an upload may make, a sync still ends before another may
 * take its lock.
 */
export const WORK_COUNTS_TIMEOUT_MS = 120_000;
/** The longest a sync that does not wait (the MCP tool's, inside a tool call) waits for the reader. */
export const WORK_COUNTS_QUICK_TIMEOUT_MS = 20_000;
export const WORK_COUNTS_LEFT_OUT = "Work counts are left out of this sync: the session logs could not be read.";

/** The reader of the session logs, as a sync calls it. */
export type CollectActivity = (deps: Partial<ActivityDeps>) => Promise<ActivityResult>;

/** What a sync takes from the session logs; empty when they could not be read. */
export interface WorkCounts {
  /** The work counts to send. */
  activity?: ActivityRecord[];
  /** The reader's tally of what the counts leave out. */
  leftOut?: LeftOut;
  /** With `daysNotOf`: the local days on which the logs show another login. */
  otherLoginDays?: ReadonlySet<string>;
  /** With `daysNotOf`: the first day of the logs that name an owner, when any does. */
  oldestLogDay?: string;
}

export interface Ask {
  /** The first day whose logs are read; undefined reads every log. */
  readFrom: string | undefined;
  /** The first day whose counts are given, `readFrom` or later; undefined gives every day read. */
  sendFrom: string | undefined;
  /** The current login's organisation id, when the days of other logins are wanted. It is passed to the reader only. */
  daysNotOf?: string;
  quiet: boolean;
  /** How long the reader is waited for. */
  timeoutMs: number;
}

/** The local start of the day before `day`: a log with an entry on `day` or later was changed after it, with a day to spare. */
const startOfDayBefore = (day: string): number => new Date(`${addDays(day, -1)}T00:00:00`).getTime();

/** The reader's answer, or a rejection when it has none after `timeoutMs`; the reader is then told to stop. */
async function inTime(read: (signal: AbortSignal) => Promise<ActivityResult>, timeoutMs: number): Promise<ActivityResult> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the session logs took too long to read")), timeoutMs);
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
 * The records dated `from` or later that the server would accept. One with anything beside its eight fields is not
 * among them, so nothing else a reader returned can reach the server.
 */
function recordsToSend(records: ActivityRecord[], from: string | undefined, now: Date): ActivityRecord[] {
  return records
    .map((record) => validateActivityRecord(record, now))
    .filter((record): record is ActivityRecord => typeof record !== "string" && (from === undefined || record.date >= from));
}

/**
 * Reads work counts from the session logs: with `readFrom`, only the logs changed since the day before it are read,
 * and the counts of the days from it on are whole; the days from `sendFrom` on are given. The reader never stops or
 * changes the sync: when it throws or takes longer than `timeoutMs`, nothing is given, and one line says so unless
 * `quiet`.
 */
export async function readWorkCounts(
  deps: { collectActivity: CollectActivity; now: () => Date; log: (line: string) => void },
  { readFrom, sendFrom, daysNotOf, quiet, timeoutMs }: Ask,
): Promise<WorkCounts> {
  const now = deps.now();
  const modifiedSince = readFrom === undefined ? undefined : startOfDayBefore(readFrom);
  try {
    const read = await inTime((signal) => deps.collectActivity({ now, signal, modifiedSince, daysNotOf }), timeoutMs);
    return {
      activity: recordsToSend(read.records, sendFrom, now),
      leftOut: read.leftOut,
      ...(read.otherLoginDays ? { otherLoginDays: new Set(read.otherLoginDays) } : {}),
      ...(read.oldestLogDay === undefined ? {} : { oldestLogDay: read.oldestLogDay }),
    };
  } catch {
    if (!quiet) deps.log(WORK_COUNTS_LEFT_OUT);
    return {};
  }
}
