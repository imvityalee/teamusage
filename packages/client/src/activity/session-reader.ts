import { createReadStream, type ReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { localIsoDate } from "@teamusage/shared";
import type { EditLines } from "./applied-edit.js";
import { classifyEntry, type LogEntry } from "./log-entry.js";
import { MAX_LINE_CHARS, splitLines } from "./log-lines.js";

export interface LogMoment {
  uuid: string;
  day: string; // YYYY-MM-DD, the machine's local day
}
export interface LogEdit extends LogMoment, EditLines {}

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
  /** The local days the log was written on, sorted: of every entry with a time that is not older than the file. */
  days: string[];
}

export type LogResult = { status: "read"; reading: SessionReading } | { status: "unrecognised" } | { status: "unreadable" };

/** When a log file was created, in epoch milliseconds; not above 0 where the file system does not say. */
export type CreationTime = (file: string) => Promise<number>;
export interface ReadOptions {
  createdAt: CreationTime;
  /** A longer line is passed over unread. */
  maxLineChars: number;
}
const fileCreationTime: CreationTime = async (file) => (await stat(file)).birthtimeMs;

/**
 * A line is parsed only when it holds one of these, so the long lines of a log (the model's answers, tool output)
 * are passed over unparsed. Each kind of entry the reader uses has one: the two entry types by their name, an applied
 * edit by its patch or, in a notebook, its kind of change, a person's message by its origin.
 */
const MARKERS = ["session-owner", "continued-in", "structuredPatch", '"edit_mode"', '"human"'];
const mayMatter = (line: string): boolean => MARKERS.some((marker) => line.includes(marker));

/** An entry's time as Claude Code writes it, right after the entry's id; read without parsing the line. */
const STAMP = /"uuid":"[^"]{1,64}","timestamp":"([^"]{1,40})"/;
function timeOf(line: string): number {
  const stamp = STAMP.exec(line);
  return stamp ? Date.parse(stamp[1]!) : NaN;
}
const localDay = (time: number): string => localIsoDate(new Date(time));

/** The line as JSON; undefined for a broken line (a half-written last line, for one). */
function parse(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

class UnknownShape extends Error {}

/**
 * One log as it is read. What it proves about an entry: a continuation copies its source's entries into the new log
 * under the new log's id and owner, and nothing in a copy says so; but a copy is older than the file it was copied
 * into, and an entry written when it happened is not. So an entry counts only when it is not older than the file, and
 * (in a session's log) comes after the log's first owner entry: what a log held before it named its owner may have
 * been written under another login. Without the file's creation time nothing is proven and nothing counts.
 */
class LogReading {
  readonly reading: SessionReading = { owners: [], continuedIn: [], messages: [], edits: [], days: [] };
  private readonly days = new Set<string>();

  constructor(
    private readonly created: number,
    private readonly namesOwner: boolean,
  ) {}

  private get createdKnown(): boolean {
    return this.created > 0;
  }
  private isCopy(time: number): boolean {
    return this.createdKnown && time < this.created;
  }
  private isProven(time: number): boolean {
    return this.createdKnown && !this.isCopy(time) && (!this.namesOwner || this.reading.owners.length > 0);
  }

  /** A day the log was written on. Where the creation time is not known, a copy's day cannot be told and is kept. */
  seen(time: number): void {
    if (!Number.isNaN(time) && !this.isCopy(time)) this.days.add(localDay(time));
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
      case "message":
        if (this.isProven(entry.time)) reading.messages.push({ uuid: entry.uuid, day: localDay(entry.time) });
        return;
      case "edit": {
        const { kind: _kind, time, ...edit } = entry;
        if (this.isProven(time)) reading.edits.push({ ...edit, day: localDay(time) });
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
    for await (const line of splitLines(input, options.maxLineChars ?? MAX_LINE_CHARS)) {
      if (line.trim() === "") continue;
      if (namesOwner) log.seen(timeOf(line));
      if (!first && !mayMatter(line)) continue;
      first = false;
      const parsed = parse(line);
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
