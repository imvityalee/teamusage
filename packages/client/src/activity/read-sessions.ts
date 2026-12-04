import { countFailed, type FileCounts } from "./file-counts.js";
import { findSessionLogs, type SessionLogs } from "./log-files.js";
import { readSessionLog, type ReadOptions, type SessionReading } from "./session-reader.js";

/** A session's log as it was read, with where its sub-agents' logs are. */
export interface Session {
  logs: SessionLogs;
  reading: SessionReading;
}

/**
 * The one pass over the session logs under `projectsDir`: each log that could be read, by its path. A log that could
 * not is tallied in `files`, and its sub-agents' logs with it as skipped.
 */
export async function readSessions(projectsDir: string, files: FileCounts, options: Partial<ReadOptions>): Promise<Map<string, Session>> {
  const sessions = new Map<string, Session>();
  for (const logs of findSessionLogs(projectsDir)) {
    const result = await readSessionLog(logs.main, logs.sessionId, options);
    if (result.status === "read") {
      sessions.set(logs.main, { logs, reading: result.reading });
    } else {
      countFailed(files, result.status);
      files.skipped += logs.subagents.length;
    }
  }
  return sessions;
}
