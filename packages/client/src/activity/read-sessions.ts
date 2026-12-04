import { countFailed, type FileCounts } from "./file-counts.js";
import { sessionChangedSince } from "./log-age.js";
import { findSessionLogs, type SessionLogs } from "./log-files.js";
import { readSessionLog, type ReadOptions, type SessionReading } from "./session-reader.js";

/** A session's log as it was read, with where its sub-agents' logs are. */
export interface Session {
  logs: SessionLogs;
  reading: SessionReading;
}

/** Which sessions a pass reads, and how it is stopped. */
export interface PassOptions {
  /** Epoch milliseconds: only the sessions with a log changed at that moment or after are read. */
  modifiedSince?: number;
  /** Aborted: the pass stops at the next session, by throwing the signal's reason. */
  signal?: AbortSignal;
}

/**
 * The one pass over the session logs under `projectsDir`: each log that could be read, by its path. A log that could
 * not is tallied in `files`, and its sub-agents' logs with it as skipped. A session left out by `modifiedSince` is
 * not tallied.
 */
export async function readSessions(projectsDir: string, files: FileCounts, options: Partial<ReadOptions> & PassOptions): Promise<Map<string, Session>> {
  const sessions = new Map<string, Session>();
  for (const logs of findSessionLogs(projectsDir)) {
    options.signal?.throwIfAborted();
    if (options.modifiedSince !== undefined && !(await sessionChangedSince(logs, options.modifiedSince))) continue;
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
