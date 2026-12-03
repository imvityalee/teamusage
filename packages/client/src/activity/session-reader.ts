import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { classifyEntry } from "./log-entry.js";

export interface LogMoment {
  uuid: string;
  day: string; // YYYY-MM-DD, the machine's local day
}
export interface LogEdit extends LogMoment {
  linesAdded: number;
  linesRemoved: number;
}

/** What one log holds for the work counts. The ids stay on this machine. */
export interface SessionReading {
  /** The organisation its owner entries name; null without an owner entry. */
  organisationId: string | null;
  /** The sessions this one was continued in. */
  continuedIn: string[];
  /** The person's own messages. */
  messages: LogMoment[];
  /** The applied file edits. */
  edits: LogEdit[];
}

export type LogResult = { status: "read"; reading: SessionReading } | { status: "unrecognised" } | { status: "unreadable" };

/**
 * A line is parsed only when it holds one of these, so the long lines of a log (the model's answers, tool output)
 * are passed over unparsed. Each kind of entry the reader uses has one: the two entry types by their name, an applied
 * edit by its patch, a person's message by its origin.
 */
const MARKERS = ["session-owner", "continued-in", "structuredPatch", '"human"'];
const mayMatter = (line: string): boolean => MARKERS.some((marker) => line.includes(marker));

/** The line as JSON; undefined for a broken line (a half-written last line, for one). */
function parse(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

class UnknownShape extends Error {}

function add(reading: SessionReading, line: unknown, sessionId: string): void {
  const entry = classifyEntry(line, sessionId);
  switch (entry.kind) {
    case "owner":
      if (reading.organisationId !== null && reading.organisationId !== entry.organisationId) throw new UnknownShape();
      reading.organisationId = entry.organisationId;
      return;
    case "continued":
      reading.continuedIn.push(entry.sessionId);
      return;
    case "message":
      reading.messages.push({ uuid: entry.uuid, day: entry.day });
      return;
    case "edit":
      reading.edits.push({ uuid: entry.uuid, day: entry.day, linesAdded: entry.linesAdded, linesRemoved: entry.linesRemoved });
      return;
    case "unknown-shape":
      throw new UnknownShape();
    case "other":
  }
}

/**
 * Reads the log `file` of the session `sessionId`, line by line. A broken line is skipped. A log whose shape is not
 * the known one (a line that is not an entry, an entry the reader uses with other fields, two owners) is
 * "unrecognised" and gives nothing; so does a file that cannot be read, as "unreadable". Never throws.
 */
export async function readSessionLog(file: string, sessionId: string): Promise<LogResult> {
  const reading: SessionReading = { organisationId: null, continuedIn: [], messages: [], edits: [] };
  const input = createReadStream(file, { encoding: "utf8" });
  try {
    let first = true;
    for await (const line of createInterface({ input, crlfDelay: Infinity })) {
      if (line.trim() === "") continue;
      if (!first && !mayMatter(line)) continue;
      first = false;
      const parsed = parse(line);
      if (parsed !== undefined) add(reading, parsed, sessionId);
    }
    return { status: "read", reading };
  } catch (e) {
    return { status: e instanceof UnknownShape ? "unrecognised" : "unreadable" };
  } finally {
    input.destroy();
  }
}
