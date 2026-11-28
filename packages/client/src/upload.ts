import type { UsageRecord } from "@teamusage/shared";
import { ApiError, upload } from "./api.js";

export const CHUNK = 500;
/** The longest wait a sync accepts from the server, in seconds: a server's minute and a margin. */
export const MAX_WAIT_SECONDS = 90;
/** The most waits in one sync: with MAX_WAIT_SECONDS, six minutes, inside the ten after which another sync takes the lock. */
export const MAX_WAITS = 4;

/** What the server did with what was sent: rows stored, and rows kept because the server already had higher totals. */
export type Counts = { stored: number; kept: number };

export interface Pacing {
  /** False: a 429 ends the sync at once, as in 0.3.1. */
  patient: boolean;
  sleep: (ms: number) => Promise<void>;
  /** Told before each wait, with the seconds. */
  onWait: (seconds: number) => void;
  /** The waits this sync has made: one object for the whole sync, shared by every call of uploadPasses in it. */
  waits: { made: number };
}

/** The seconds the server asked to wait when waiting them out is allowed; undefined when the refusal is final. */
function secondsToWait(refusal: unknown, pacing: Pacing): number | undefined {
  if (!pacing.patient || pacing.waits.made >= MAX_WAITS) return undefined;
  if (!(refusal instanceof ApiError) || refusal.status !== 429) return undefined;
  const seconds = refusal.retryAfterSeconds;
  return seconds !== undefined && seconds <= MAX_WAIT_SECONDS ? seconds : undefined;
}

/**
 * Sends every pass in order, in chunks of CHUNK records, and adds up the server's counts. When the server answers 429
 * with a Retry-After of at most MAX_WAIT_SECONDS and `pacing.patient`, waits that long and one second more and sends
 * the same chunk again, at most MAX_WAITS times in the whole sync (`pacing.waits` counts them over every call); any
 * other refusal, and the one after the last wait, is thrown.
 */
export async function uploadPasses(serverUrl: string, token: string, passes: UsageRecord[][], pacing: Pacing): Promise<Counts> {
  const send = async (chunk: UsageRecord[]): Promise<Counts> => {
    for (;;) {
      try {
        return await upload(serverUrl, token, chunk);
      } catch (e) {
        const seconds = secondsToWait(e, pacing);
        if (seconds === undefined) throw e;
        pacing.waits.made++;
        pacing.onWait(seconds);
        await pacing.sleep((seconds + 1) * 1000);
      }
    }
  };
  const counts = { stored: 0, kept: 0 };
  for (const pass of passes) {
    for (let i = 0; i < pass.length; i += CHUNK) {
      const res = await send(pass.slice(i, i + CHUNK));
      counts.stored += res.stored;
      counts.kept += res.kept;
    }
  }
  return counts;
}
