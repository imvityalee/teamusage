import { setSetting, writing, type Db } from "./db.js";
import { backupSize } from "./backup-size.js";
import { litestreamListing, type BackupListing, type RunFile } from "./litestream-listing.js";
import { codeOf } from "./open-failure.js";

/** How often the time is written into the database, so that the copy always has something new to hold. */
export const HEARTBEAT_MS = 10 * 60_000;
/** The copy is stale when the newest file it holds is older than this. */
export const MAX_BACKUP_AGE_MS = 30 * 60_000;
/** After a start, how long the check waits for a file it knows before it fails. */
const FIRST_LISTING_GRACE_MS = 15 * 60_000;
/** The watch's step: the listing follows each heartbeat by one step, after Litestream has had time to copy it. */
const STEP_MS = 60_000;
const STEPS_PER_HEARTBEAT = HEARTBEAT_MS / STEP_MS;
const HEARTBEAT_KEY = "backup_heartbeat";

/** Calls `tick` every `ms` until the returned function is called. */
export type Every = (ms: number, tick: () => void) => () => void;

export interface BackupWatch {
  /**
   * False when the newest file known is older than MAX_BACKUP_AGE_MS (a failed listing keeps what the last good one
   * found), or when no file is known once the first 15 minutes after the start are over.
   */
  fresh(): boolean;
  /** The total size of the files in the last good listing; undefined before the first. */
  bytes(): number | undefined;
  stop(): void;
}

/** The real timer: `setInterval`, which does not keep the process alive by itself. */
export const intervalTimer: Every = (ms, tick) => {
  const timer = setInterval(tick, ms);
  timer.unref();
  return () => clearInterval(timer);
};

/** Logs one line when a failure starts and one when it ends; only the error's code is shown, never its message or output. */
function failureLog(log: (line: string) => void, failed: string, recovered: string) {
  let failing = false;
  return {
    failed(err: unknown) {
      if (!failing) log(`${failed}${codeOf(err)}`);
      failing = true;
    },
    succeeded() {
      if (failing) log(recovered);
      failing = false;
    },
  };
}

/**
 * Writes the heartbeat at the start and every HEARTBEAT_MS, and lists the copy one step after each heartbeat,
 * remembering the newest file's time and the total size. A listing still running when the next is due is not started again.
 */
export function watchBackup(o: { db: Db; list: BackupListing; now: () => number; every: Every; log: (line: string) => void }): BackupWatch {
  const startedAt = o.now();
  let newest: number | undefined;
  let listing = false;
  let step = 0;
  const heartbeatLog = failureLog(o.log, "teamusage: the backup heartbeat could not be written", "teamusage: the backup heartbeat is written again");
  const size = backupSize(o.log);
  const listingLog = failureLog(o.log, "teamusage: the backup copy could not be listed", "teamusage: the backup copy is listed again");

  const heartbeat = () => {
    try {
      writing(o.db, () => setSetting(o.db, HEARTBEAT_KEY, new Date(o.now()).toISOString()));
      heartbeatLog.succeeded();
    } catch (err) {
      heartbeatLog.failed(err);
    }
  };
  const list = () => {
    if (listing) return;
    listing = true;
    Promise.resolve()
      .then(o.list)
      .then(
        (files) => {
          // The latest listing replaces what was known: a copy emptied since then is stale.
          newest = files.length > 0 ? files.reduce((latest, file) => Math.max(latest, file.time), -Infinity) : undefined;
          size.record(files);
          listingLog.succeeded();
        },
        (err: unknown) => listingLog.failed(err),
      )
      .finally(() => {
        listing = false;
      });
  };
  const tick = () => {
    const phase = step % STEPS_PER_HEARTBEAT;
    step++;
    if (phase === 0) heartbeat();
    else if (phase === 1) list();
  };

  tick();
  const cancel = o.every(STEP_MS, tick);
  return {
    fresh: () => {
      const now = o.now();
      if (newest === undefined) return now - startedAt < FIRST_LISTING_GRACE_MS;
      return now - newest <= MAX_BACKUP_AGE_MS;
    },
    bytes: size.bytes,
    stop: cancel,
  };
}

/** What a hosted server is given to replace the real Litestream and timer in a test. */
export type BackupSeams = { run?: RunFile; every?: Every };

/**
 * The backup check of a hosted server: a watch of the copy of `dbFile` that Litestream makes with the configuration at
 * `litestreamConfig`; undefined, and no timer started, when that setting is not set.
 */
export function startBackupWatch(o: { litestreamConfig: string | undefined; dbFile: string; db: Db; now: () => number; seams?: BackupSeams }): BackupWatch | undefined {
  if (o.litestreamConfig === undefined) return undefined;
  return watchBackup({
    db: o.db,
    list: litestreamListing(o.litestreamConfig, o.dbFile, o.seams?.run),
    now: o.now,
    every: o.seams?.every ?? intervalTimer,
    log: (line) => console.error(line),
  });
}

/** The start line that says whether the backup check is on. */
export const backupLine = (litestreamConfig: string | undefined): string =>
  litestreamConfig === undefined
    ? "backup check: off (TEAMUSAGE_LITESTREAM_CONFIG is not set)"
    : `backup check: on (the copy is listed every ${HEARTBEAT_MS / 60_000} minutes)`;
