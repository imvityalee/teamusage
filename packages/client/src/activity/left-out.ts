import type { NotCounted } from "./session-reader.js";

/**
 * How much the reader left out of the records, by reason, so that they can be shown as a lower bound. Whole numbers
 * only: no id and no date. The logs of an unknown shape are in the files' counts, as `unrecognised`.
 */
export interface LeftOut {
  /** Session logs without an owner entry: whose they are is not known. */
  filesWithoutOwner: number;
  /** Logs of a company (a session's or a sub-agent's) whose file has no creation time: nothing in them is proven. */
  filesWithoutCreationTime: number;
  /** Messages and edits in a company's logs older than their file (copies, most of them), that no log counted. */
  entriesOlderThanFile: number;
  /** Messages and edits a company's log held before its first owner entry, that no log counted. */
  entriesBeforeOwner: number;
  /** Lines of a company's logs too long to hold, passed over unread. */
  linesTooLong: number;
}
type EntryReason = "entriesOlderThanFile" | "entriesBeforeOwner";

export const nothingLeftOut = (): LeftOut => ({ filesWithoutOwner: 0, filesWithoutCreationTime: 0, entriesOlderThanFile: 0, entriesBeforeOwner: 0, linesTooLong: 0 });

/** Adds up what was left out as the logs are gone through. */
export class LeftOutTally {
  private readonly counts = nothingLeftOut();
  /** Each entry some log did not count, by its id, under the reason of the last log that held it. */
  private readonly entries = new Map<string, EntryReason>();

  fileWithoutOwner(): void {
    this.counts.filesWithoutOwner++;
  }

  /** What a log of a company did not count. */
  add(notCounted: NotCounted): void {
    if (notCounted.noCreationTime) this.counts.filesWithoutCreationTime++;
    this.counts.linesTooLong += notCounted.linesTooLong;
    this.addEntries(notCounted.beforeOwner, "entriesBeforeOwner");
    this.addEntries(notCounted.olderThanFile, "entriesOlderThanFile");
  }

  private addEntries(uuids: string[], reason: EntryReason): void {
    for (const uuid of uuids) this.entries.set(uuid, reason);
  }

  /** The counts, without the entries in `counted`: a copy left out of one log was counted from the log it was written in. */
  result(counted: ReadonlySet<string>): LeftOut {
    const result = { ...this.counts };
    for (const [uuid, reason] of this.entries) if (!counted.has(uuid)) result[reason]++;
    return result;
  }
}
