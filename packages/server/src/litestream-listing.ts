import { execFile } from "node:child_process";

/** How long a listing of the copy may take before Litestream is stopped and the listing rejects. */
export const LISTING_TIMEOUT_MS = 30_000;
/** The most output a listing may print; a longer one rejects. */
const LISTING_MAX_BYTES = 16 * 1024 * 1024;

/** Runs `file` with `args` as separate arguments, through no shell, and resolves with what it printed; rejects when it exits non-zero or outlasts `timeoutMs`. */
export type RunFile = (file: string, args: string[], timeoutMs: number) => Promise<string>;

/** One file of the copy: the time it was written (ms) and its size in bytes. */
export interface BackupFile {
  time: number;
  size: number;
}

/** The files the copy of `dbFile` holds, read from the bucket by `litestream ltx -level all -json`. Rejects when the command fails or takes longer than 30 s. */
export type BackupListing = () => Promise<BackupFile[]>;

/** The real runner: `execFile`, which starts the command itself and passes each argument as it is. */
export const runFile: RunFile = (file, args, timeoutMs) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: LISTING_MAX_BYTES, encoding: "utf8" }, (err, stdout) =>
      err ? reject(err) : resolve(stdout),
    );
  });

/** The time and size of each entry of Litestream's JSON listing; only `timestamp` and `size` are read. Throws on anything else. */
function filesOf(output: string): BackupFile[] {
  const entries: unknown = JSON.parse(output);
  if (!Array.isArray(entries)) throw new Error("the listing is not a list");
  return entries.map((entry) => {
    const time = typeof entry?.timestamp === "string" ? Date.parse(entry.timestamp) : NaN;
    if (!Number.isFinite(time)) throw new Error("an entry of the listing has no time");
    const size = entry.size;
    if (typeof size !== "number" || !Number.isFinite(size) || size < 0) throw new Error("an entry of the listing has no size");
    return { time, size };
  });
}

export function litestreamListing(configPath: string, dbFile: string, run: RunFile = runFile): BackupListing {
  const args = ["ltx", "-config", configPath, "-level", "all", "-json", dbFile];
  return async () => filesOf(await run("litestream", args, LISTING_TIMEOUT_MS));
}
