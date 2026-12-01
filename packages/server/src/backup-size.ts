import type { BackupFile } from "./litestream-listing.js";

/**
 * The copy may hold this many bytes before `/api/status` names `backup-size`. Cloudflare R2 has no hard spending cap
 * and its free allowance is 10 GB; 8 GiB leaves room to act before the allowance is used.
 */
export const MAX_BACKUP_BYTES = 8 * 1024 ** 3;

const TOO_LARGE = "teamusage: the backup copy is larger than its ceiling";
const WITHIN_CEILING = "teamusage: the backup copy is within its ceiling again";

/** What the watch knows of the copy's size: the total of the last good listing, and one log line at each change across the ceiling. */
export interface BackupSize {
  /** Replaces the total with that of a good listing. */
  record(files: BackupFile[]): void;
  /** The total of the last good listing; undefined before the first. */
  bytes(): number | undefined;
}

/** Logs one line when the total passes the ceiling and one when it is back under it; never the figure. */
export function backupSize(log: (line: string) => void): BackupSize {
  let total: number | undefined;
  let over = false;
  return {
    record(files) {
      total = files.reduce((sum, file) => sum + file.size, 0);
      const nowOver = total > MAX_BACKUP_BYTES;
      if (nowOver !== over) log(nowOver ? TOO_LARGE : WITHIN_CEILING);
      over = nowOver;
    },
    bytes: () => total,
  };
}
