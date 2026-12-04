import { readdirSync, type Dirent } from "node:fs";
import path from "node:path";

/** One session's log and the logs of the sub-agents it started. */
export interface SessionLogs {
  sessionId: string;
  main: string;
  subagents: string[];
}

const LOG_EXT = ".jsonl";
const SUBAGENTS = "subagents";

/**
 * Where Claude Code keeps its session logs: `projects` under `CLAUDE_CONFIG_DIR` when that is an absolute path,
 * otherwise under `.claude` in the home directory.
 */
export function claudeProjectsDir(env: NodeJS.ProcessEnv, home: string): string {
  const dir = env.CLAUDE_CONFIG_DIR;
  return path.join(dir && path.isAbsolute(dir) ? dir : path.join(home, ".claude"), "projects");
}

/** The directory's entries by name; none when it is missing or cannot be listed. */
function list(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  } catch {
    return [];
  }
}

// A directory entry says what the name itself is, so a link is neither a file nor a folder here and is never followed:
// nothing outside the projects folder is read.
const isLog = (entry: Dirent): boolean => entry.isFile() && entry.name.endsWith(LOG_EXT);
const hasFolder = (entries: Dirent[], name: string): boolean => entries.some((e) => e.name === name && e.isDirectory());

/** The logs of a session's sub-agents, `<project>/<session id>/subagents/*.jsonl`; none when either folder is not one. */
function subagentLogs(project: string, entries: Dirent[], sessionId: string): string[] {
  const session = path.join(project, sessionId);
  if (!hasFolder(entries, sessionId) || !hasFolder(list(session), SUBAGENTS)) return [];
  const dir = path.join(session, SUBAGENTS);
  return list(dir).filter(isLog).map((e) => path.join(dir, e.name));
}

/**
 * Every session log, `<projects>/<project>/<session id>.jsonl`, with its sub-agents' logs,
 * `<projects>/<project>/<session id>/subagents/*.jsonl`. Sorted by path. A link is not followed. Never throws.
 */
export function findSessionLogs(projectsDir: string): SessionLogs[] {
  return list(projectsDir)
    .filter((project) => project.isDirectory())
    .flatMap((project) => {
      const dir = path.join(projectsDir, project.name);
      const entries = list(dir);
      return entries.filter(isLog).map((log) => {
        const sessionId = path.basename(log.name, LOG_EXT);
        return { sessionId, main: path.join(dir, log.name), subagents: subagentLogs(dir, entries, sessionId) };
      });
    });
}
