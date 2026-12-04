import { createReadStream, type ReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { localIsoDate } from "@teamusage/shared";
import type { EditLines } from "./applied-edit.js";
import { timeOfLine } from "./entry-time.js";
import { classifyEntry, type LogEntry } from "./log-entry.js";
import { MAX_LINE_CHARS, parseLine, splitLines } from "./log-lines.js";

export interface LogMoment {
  uuid: string;
  day: string; // YYYY-MM-DD, the machine's local day
}
export interface LogEdit extends LogMoment, EditLines {}

/** What a log held that was not counted, and why. The ids stay on this machine. */
export interface NotCounted {
  /** The file system gave no creation time for the file, so nothing in it was counted. */
  noCreationTime: boolean;
  /** The messages and edits before the log's first owner entry. */
  beforeOwner: string[];
  /** The messages and edits after it that are older than the file. */
  olderThanFile: string[];
  /** How many lines were too long to hold and were passed over. */
  linesTooLong: number;
}

/** What one log holds for the work counts. The ids stay on this machine. */
export interface SessionReading {
  /** Each organisation its owner entries name, once; null for an owner entry without one. Empty without an owner entry. */
  owners: (string | null)[];
  /** The sessions this one was continued in. */
  continuedIn: string[];
  /** The person's own messages that the log proves were written under its owner. */
  messages: LogMoment[];
  /** The applied file edits that the log proves were written under its owner. */
  edits: LogEdit[];
  /** The local days of every entry of the log that has a time, sorted: copied or not, whatever the file's creation time. */
  days: string[];
  notCounted: NotCounted;
}

export type LogResult = { status: "read"; reading: SessionReading } | { status: "unrecognised" } | { status: "unreadable" };

/** When a log file was created, in epoch milliseconds; see `isKnown` for what the file system may give instead. */
export type CreationTime = (file: string) => Promise<number>;
export interface ReadOptions {
  createdAt: CreationTime;
  /** A longer line is passed over unread. */
  maxLineChars: number;
}
const fileCreationTime: CreationTime = async (file) => (await stat(file)).birthtimeMs;

/**
 * Whether the file system said when the file was created. Where it keeps no creation time, Node gives 0 or, by its
 * documentation, the time of the file's last change. With 0 (or anything that is not a moment after 1970) nothing
 * from the file is counted. The time of the last change cannot be told from a creation time, and need not be: it is
 * never before the creation, and a later time in its place only makes more entries "older than the file", so it
 * loses counts and never adds one.
 */
const isKnown = (created: number): boolean => Number.isFinite(created) && created > 0;

/**
 * How much older than its file a log's first message may be. Claude Code creates the file just after the time it
 * gives the first message: in the real logs seen, under 5 s after it, and no copied entry was that close to its file.
 */
export const FIRST_MESSAGE_GRACE_MS = 5_000;

/**
 * A line is parsed only when it holds one of these, so the long lines of a log (the model's answers, tool output)
 * are passed over unparsed. Each kind of entry the reader uses has one: the two entry types by their name, an applied
 * edit by its patch or, in a notebook, its kind of change, a person's message by its origin.
 */
const MARKERS = ["session-owner", "continued-in", "structuredPatch", '"edit_mode"', '"human"'];
const mayMatter = (line: string): boolean => MARKERS.some((marker) => line.includes(marker));

const localDay = (time: number): string => localIsoDate(new Date(time));

class UnknownShape extends Error {}

/**
 * One log as it is read. What it proves about an entry: a continuation copies its source's entries into the new log
 * under the new log's id and owner, and nothing in a copy says so; but a copy is older than the file it was copied
 * into, and an entry written when it happened is not. So an entry counts only when it is not older than the file, and
 * (in a session's log) comes after the log's first owner entry: what a log held before it named its owner may have
 * been written under another login. Only the log's first message of a person may be older than the file, by the
 * grace: an entry wrongly let in by it can add a session to a day, never an edit or a line. Without the file's
 * creation time nothing is proven and nothing counts.
 *
 * The days are another matter: they say when the log has entries, not whose the entries are, and no rule of the above
 * applies to them.
 */
class LogReading {
  private readonly reading: SessionReading;
  private readonly days = new Set<string>();
  private noMessageYet = true;

  constructor(
    private readonly created: number,
    private readonly namesOwner: boolean,
  ) {
    const notCounted = { noCreationTime: !isKnown(created), beforeOwner: [], olderThanFile: [], linesTooLong: 0 };
    this.reading = { owners: [], continuedIn: [], messages: [], edits: [], days: [], notCounted };
  }

  /** The list an entry the log does not prove is its owner's is kept in, by the reason; undefined when it is proven. */
  private unproven(time: number, graceMs: number): string[] | undefined {
    const { owners, notCounted } = this.reading;
    if (this.namesOwner && owners.length === 0) return notCounted.beforeOwner;
    return time < this.created - graceMs ? notCounted.olderThanFile : undefined;
  }

  /** Whether the log proves the entry is its owner's; one that it does not is kept under the reason. */
  private proves({ uuid, time }: { uuid: string; time: number }, graceMs = 0): boolean {
    if (this.reading.notCounted.noCreationTime) return false;
    const reason = this.unproven(time, graceMs);
    reason?.push(uuid);
    return reason === undefined;
  }

  /** The time of a line of the log: its day is one the log has entries on. */
  seen(time: number): void {
    if (!Number.isNaN(time)) this.days.add(localDay(time));
  }

  lineTooLong(): void {
    this.reading.notCounted.linesTooLong++;
  }

  add(entry: LogEntry): void {
    const { reading } = this;
    switch (entry.kind) {
      case "owner":
        if (!reading.owners.includes(entry.organisationId)) reading.owners.push(entry.organisationId);
        return;
      case "continued":
        reading.continuedIn.push(entry.sessionId);
        return;
      case "message": {
        const graceMs = this.noMessageYet ? FIRST_MESSAGE_GRACE_MS : 0;
        this.noMessageYet = false;
        if (this.proves(entry, graceMs)) reading.messages.push({ uuid: entry.uuid, day: localDay(entry.time) });
        return;
      }
      case "edit": {
        const { kind: _kind, time, ...edit } = entry;
        if (this.proves(entry)) reading.edits.push({ ...edit, day: localDay(time) });
        return;
      }
      case "unknown-shape":
        throw new UnknownShape();
      case "other":
    }
  }

  finished(): SessionReading {
    return { ...this.reading, days: [...this.days].sort() };
  }
}

async function readLog(file: string, sessionId: string, namesOwner: boolean, options: Partial<ReadOptions>): Promise<LogResult> {
  let input: ReadStream | undefined;
  try {
    const log = new LogReading(await (options.createdAt ?? fileCreationTime)(file), namesOwner);
    input = createReadStream(file, { encoding: "utf8" });
    let first = true;
    for await (const line of splitLines(input, options.maxLineChars ?? MAX_LINE_CHARS, () => log.lineTooLong())) {
      if (line.trim() === "") continue;
      if (namesOwner) log.seen(timeOfLine(line));
      if (!first && !mayMatter(line)) continue;
      first = false;
      const parsed = parseLine(line);
      if (parsed !== undefined) log.add(classifyEntry(parsed, sessionId));
    }
    return { status: "read", reading: log.finished() };
  } catch (e) {
    return { status: e instanceof UnknownShape ? "unrecognised" : "unreadable" };
  } finally {
    input?.destroy();
  }
}

/**
 * Reads the log `file` of the session `sessionId`, line by line. A broken line and a line too long to hold are passed
 * over. A log whose shape is not the known one (a line that is not an entry, an entry the reader uses with other
 * fields) is "unrecognised" and gives nothing; so does a file that cannot be read, as "unreadable". Never throws.
 */
export function readSessionLog(file: string, sessionId: string, options: Partial<ReadOptions> = {}): Promise<LogResult> {
  return readLog(file, sessionId, true, options);
}

/**
 * Reads the log of a sub-agent of the session `sessionId` in the same way. A sub-agent's log names no owner: its
 * edits are its session's, and its days are not kept.
 */
export function readSubagentLog(file: string, sessionId: string, options: Partial<ReadOptions> = {}): Promise<LogResult> {
  return readLog(file, sessionId, false, options);
}
