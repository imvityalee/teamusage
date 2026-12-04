import os from "node:os";
import { sessionChangedSince } from "./log-age.js";
import { claudeProjectsDir, findSessionLogs } from "./log-files.js";

/**
 * Whether any session log, or a sub-agent's, was changed at `since` (epoch milliseconds) or after: a sync whose last
 * read was at `since` has nothing new to read when none was. Only the folders are listed and the files' times asked;
 * no file is opened.
 */
export async function logsChangedSince(since: number, projectsDir: string = claudeProjectsDir(process.env, os.homedir())): Promise<boolean> {
  for (const logs of findSessionLogs(projectsDir)) if (await sessionChangedSince(logs, since)) return true;
  return false;
}
