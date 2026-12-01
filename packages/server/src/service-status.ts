import { MAX_BACKUP_BYTES } from "./backup-size.js";
import type { BackupWatch } from "./backup-watch.js";
import type { Db } from "./db.js";
import { reusableBytes } from "./db-space.js";
import { diskSpace, type DiskSpace } from "./storage-guard.js";

/** At this share of the data volume used, counting the database's free pages as free, storage is reported failing. */
export const STORAGE_ALERT_FRACTION = 0.7;

/** What GET /api/status names when it fails. */
export type Failing = "storage" | "backup" | "backup-size";

/** Whether the volume holding `dataDir` is used up to the alert, or cannot be measured. */
function storageFailing(dataDir: string, db: Db, measure: (dir: string) => DiskSpace): boolean {
  let space: DiskSpace;
  try {
    space = measure(dataDir);
  } catch {
    return true;
  }
  if (space.total <= 0) return true;
  return 1 - (space.free + reusableBytes(db)) / space.total >= STORAGE_ALERT_FRACTION;
}

/**
 * What is failing, asked at each call: `storage` as `storageFailing` says, `backup` when `backup` is given and the copy
 * is not fresh, `backup-size` when the copy holds more than MAX_BACKUP_BYTES. `measure` replaces the real measurement of the volume.
 */
export function serviceStatus(o: { dataDir: string; db: Db; measure?: (dir: string) => DiskSpace; backup?: BackupWatch }): () => Failing[] {
  const measure = o.measure ?? diskSpace;
  return () => {
    const failing: Failing[] = [];
    if (storageFailing(o.dataDir, o.db, measure)) failing.push("storage");
    if (o.backup && !o.backup.fresh()) failing.push("backup");
    const copyBytes = o.backup?.bytes(); // undefined without a watch, and before its first good listing: nothing to fail yet
    if (copyBytes !== undefined && copyBytes > MAX_BACKUP_BYTES) failing.push("backup-size");
    return failing;
  };
}
