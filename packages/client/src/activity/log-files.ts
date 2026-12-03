import { readdirSync, type Dirent } from "node:fs";
import path from "node:path";

/** One session's log and the logs of the sub-agents it started. */
export interface SessionLogs {
  sessionId: string;
  main: string;
  subagents: string[];
}

const LOG_EXT = ".jsonl";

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

const logFiles = (dir: string): string[] =>
  list(dir)
    .filter((e) => e.isFile() && e.name.endsWith(LOG_EXT))
    .map((e) => path.join(dir, e.name));

/**
 * Every session log, `<projects>/<project>/<session id>.jsonl`, with its sub-agents' logs,
 * `<projects>/<project>/<session id>/subagents/*.jsonl`. Sorted by path. Never throws.
 */
export function findSessionLogs(projectsDir: string): SessionLogs[] {
  return list(projectsDir)
    .filter((project) => project.isDirectory())
    .flatMap((project) => {
      const dir = path.join(projectsDir, project.name);
      return logFiles(dir).map((main) => {
        const sessionId = path.basename(main, LOG_EXT);
        return { sessionId, main, subagents: logFiles(path.join(dir, sessionId, "subagents")) };
      });
    });
}
