import { readFileSync } from "node:fs";
import { configFile, writePrivateFile } from "./config.js";

const LOG_LINES = 200;
const SYNC_LOG_FILE = "sync.log";

/** Adds a line with the time to the log a quiet sync keeps of its failures, of which the last LOG_LINES stay; best effort. */
export function appendSyncLog(message: string): void {
  try {
    let lines: string[] = [];
    try {
      lines = readFileSync(configFile(SYNC_LOG_FILE), "utf8").split("\n").filter((l) => l !== "");
    } catch {
      // no log yet
    }
    lines.push(`${new Date().toISOString()} ${message}`);
    writePrivateFile(SYNC_LOG_FILE, `${lines.slice(-LOG_LINES).join("\n")}\n`);
  } catch {
    // logging must never make a quiet sync fail
  }
}
