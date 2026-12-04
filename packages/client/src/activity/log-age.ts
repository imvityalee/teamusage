import { stat } from "node:fs/promises";
import type { SessionLogs } from "./log-files.js";

/** Whether the file was last changed at `since` (epoch milliseconds) or after; a file that cannot be asked counts as changed. */
async function changedSince(file: string, since: number): Promise<boolean> {
  try {
    return (await stat(file)).mtimeMs >= since;
  } catch {
    return true;
  }
}

/**
 * Whether a session's log, or one of its sub-agents' logs, was changed at `since` or after. An entry is written to a
 * log on its own day, so a session with an entry on a day was changed on that day or later: the sessions this leaves
 * out hold nothing of the days from `since` on.
 */
export async function sessionChangedSince(logs: SessionLogs, since: number): Promise<boolean> {
  for (const file of [logs.main, ...logs.subagents]) if (await changedSince(file, since)) return true;
  return false;
}
