import { localIsoDate } from "@teamusage/shared";

/**
 * What one line of a Claude Code session log means to the reader. Only the fields named here are looked at: never a
 * prompt, a tool call, a shell command, a path or a branch. The shapes are in the task's log-shape notes.
 */
export type LogEntry =
  | { kind: "owner"; organisationId: string }
  | { kind: "continued"; sessionId: string }
  | { kind: "message"; uuid: string; day: string }
  | { kind: "edit"; uuid: string; day: string; linesAdded: number; linesRemoved: number }
  | { kind: "other" }
  | { kind: "unknown-shape" };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v !== "";

const OTHER: LogEntry = { kind: "other" };
const UNKNOWN_SHAPE: LogEntry = { kind: "unknown-shape" };

/** The entry's id and its local day; undefined when either is missing. */
function moment(entry: Obj): { uuid: string; day: string } | undefined {
  const time = typeof entry.timestamp === "string" ? Date.parse(entry.timestamp) : NaN;
  return isText(entry.uuid) && !Number.isNaN(time) ? { uuid: entry.uuid, day: localIsoDate(new Date(time)) } : undefined;
}

/** A message the person sent themselves: not injected, not a summary, not a sub-agent's, and of human origin. */
function isPersonsMessage(entry: Obj): boolean {
  if (entry.isSidechain === true || entry.isMeta === true || entry.isCompactSummary === true) return false;
  const origin = entry.origin === undefined ? entry.turnOrigin : isObj(entry.origin) ? entry.origin.kind : undefined;
  return origin === "human";
}

type Lines = { linesAdded: number; linesRemoved: number };

/** The lines of a patch's hunks by their first character; undefined when the patch is not hunks of lines. */
function patchLines(patch: unknown[]): Lines | undefined {
  const lines: Lines = { linesAdded: 0, linesRemoved: 0 };
  for (const hunk of patch) {
    if (!isObj(hunk) || !Array.isArray(hunk.lines)) return undefined;
    for (const line of hunk.lines) {
      if (typeof line !== "string") return undefined;
      if (line.startsWith("+")) lines.linesAdded++;
      else if (line.startsWith("-")) lines.linesRemoved++;
    }
  }
  return lines;
}

/**
 * The lines of an applied edit, "none" when nothing was applied. A new file has an empty patch and its lines are the
 * file's, counted as Claude Code counts them (the content split on line ends).
 */
function appliedLines(result: Obj): Lines | "none" | undefined {
  const patch = result.structuredPatch;
  if (!Array.isArray(patch)) return "none";
  if (result.type === "create") {
    return typeof result.content === "string" ? { linesAdded: result.content.split(/\r?\n/).length, linesRemoved: 0 } : undefined;
  }
  return patch.length === 0 ? "none" : patchLines(patch);
}

function userEntry(entry: Obj): LogEntry {
  const result = entry.toolUseResult;
  if (result === undefined) {
    if (!isPersonsMessage(entry)) return OTHER;
    const at = moment(entry);
    return at ? { kind: "message", ...at } : UNKNOWN_SHAPE;
  }
  // A refused or failed edit has an error text for a result and so no patch.
  const lines = isObj(result) ? appliedLines(result) : "none";
  if (lines === "none") return OTHER;
  const at = moment(entry);
  return lines && at ? { kind: "edit", ...at, ...lines } : UNKNOWN_SHAPE;
}

/**
 * Classifies one parsed line of the log of `sessionId`. An entry under another session's id is "other": it belongs to
 * another log. An entry of a kind the reader uses whose fields are not as expected is "unknown-shape".
 */
export function classifyEntry(line: unknown, sessionId: string): LogEntry {
  if (!isObj(line) || typeof line.type !== "string") return UNKNOWN_SHAPE;
  if (line.sessionId !== sessionId) return OTHER;
  switch (line.type) {
    case "session-owner":
      return isText(line.organizationUuid) ? { kind: "owner", organisationId: line.organizationUuid } : UNKNOWN_SHAPE;
    case "continued-in":
      return isText(line.continuedInSessionId) ? { kind: "continued", sessionId: line.continuedInSessionId } : UNKNOWN_SHAPE;
    case "user":
      return userEntry(line);
    default:
      return OTHER;
  }
}
