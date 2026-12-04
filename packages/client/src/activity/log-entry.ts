import { appliedEdit, type EditLines } from "./applied-edit.js";
import { instantOf } from "./entry-time.js";

/**
 * What one line of a Claude Code session log means to the reader. Only the fields named here and in the applied edit
 * are looked at: never a prompt, a tool call, a shell command, a path or a branch. The shapes are in the task's
 * log-shape notes. `time` is the entry's own, in epoch milliseconds.
 */
export type LogEntry =
  | { kind: "owner"; organisationId: string | null }
  | { kind: "continued"; sessionId: string }
  | { kind: "message"; uuid: string; time: number }
  | ({ kind: "edit"; uuid: string; time: number } & EditLines)
  | { kind: "other" }
  | { kind: "unknown-shape" };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v !== "";

const OTHER: LogEntry = { kind: "other" };
const UNKNOWN_SHAPE: LogEntry = { kind: "unknown-shape" };

/** The entry's id and its time; undefined when either is missing, or the time is of a shape that is not accepted. */
function moment(entry: Obj): { uuid: string; time: number } | undefined {
  const time = instantOf(entry.timestamp);
  return isText(entry.uuid) && !Number.isNaN(time) ? { uuid: entry.uuid, time } : undefined;
}

/** A message the person sent themselves: not injected, not a summary, not a sub-agent's, and of human origin. */
function isPersonsMessage(entry: Obj): boolean {
  if (entry.isSidechain === true || entry.isMeta === true || entry.isCompactSummary === true) return false;
  const origin = entry.origin === undefined ? entry.turnOrigin : isObj(entry.origin) ? entry.origin.kind : undefined;
  return origin === "human";
}

/** An owner entry names the login's organisation; a login that has none (not seen in real logs) is written without. */
function ownerEntry(entry: Obj): LogEntry {
  const organisation = entry.organizationUuid ?? null;
  return organisation === null || isText(organisation) ? { kind: "owner", organisationId: organisation } : UNKNOWN_SHAPE;
}

function userEntry(entry: Obj): LogEntry {
  if (entry.toolUseResult === undefined) {
    if (!isPersonsMessage(entry)) return OTHER;
    const at = moment(entry);
    return at ? { kind: "message", ...at } : UNKNOWN_SHAPE;
  }
  const lines = appliedEdit(entry.toolUseResult);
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
      return ownerEntry(line);
    case "continued-in":
      return isText(line.continuedInSessionId) ? { kind: "continued", sessionId: line.continuedInSessionId } : UNKNOWN_SHAPE;
    case "user":
      return userEntry(line);
    default:
      return OTHER;
  }
}
