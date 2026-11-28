import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { ApiError, register, type RegisterBody } from "./api.js";
import { configFile, writePrivateFile } from "./config.js";
import { SyncError } from "./errors.js";

export const INVITE_PAUSE_MS = 3_600_000;
const PAUSE_FILE = "invite-refused.json";

/** What is saved about a refusal: when it was, and a SHA-256 of the server and the code it was about. */
interface Refusal {
  at: string;
  key: string;
}

const keyOf = (serverUrl: string, inviteCode: string): string =>
  createHash("sha256").update(`${serverUrl}\n${inviteCode}`).digest("hex");

/** Remembers that `serverUrl` refused `inviteCode` at `now`. Holds the time and a SHA-256 of the two, never the code. Never throws. */
export function noteInviteRefused(serverUrl: string, inviteCode: string, now: Date): void {
  const refusal: Refusal = { at: now.toISOString(), key: keyOf(serverUrl, inviteCode) };
  try {
    writePrivateFile(PAUSE_FILE, JSON.stringify(refusal));
  } catch {
    // a pause that cannot be saved only means the server is asked again
  }
}

function readRefusal(): Refusal | undefined {
  try {
    const saved: unknown = JSON.parse(readFileSync(configFile(PAUSE_FILE), "utf8"));
    if (typeof saved !== "object" || saved === null) return undefined;
    const { at, key } = saved as Partial<Record<keyof Refusal, unknown>>;
    return typeof at === "string" && typeof key === "string" ? { at, key } : undefined;
  } catch {
    return undefined;
  }
}

/** True while `serverUrl` refused this same code less than an hour before `now`. False for another code or server, no file, a damaged file, or a time after `now`. */
export function inviteRefusedLately(serverUrl: string, inviteCode: string, now: Date): boolean {
  const refusal = readRefusal();
  if (refusal === undefined || refusal.key !== keyOf(serverUrl, inviteCode)) return false;
  const age = now.getTime() - Date.parse(refusal.at);
  return age >= 0 && age < INVITE_PAUSE_MS;
}

/** Forgets the refusal. Never throws. */
export function clearInvitePause(): void {
  try {
    rmSync(configFile(PAUSE_FILE), { force: true });
  } catch {
    // nothing to forget
  }
}

/**
 * Registers a machine with the invite code a sync holds. A code the server refused less than an hour ago is not sent
 * again (`invitePaused`); a refusal (403) starts the hour and ends the sync with `inviteRefused`. Any other answer starts nothing.
 */
export async function registerWithSavedInvite(serverUrl: string, body: RegisterBody, now: Date): Promise<{ token: string }> {
  if (inviteRefusedLately(serverUrl, body.inviteCode, now)) throw new SyncError("invitePaused");
  try {
    return await register(serverUrl, body);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 403) throw e;
    noteInviteRefused(serverUrl, body.inviteCode, now);
    throw new SyncError("inviteRefused");
  }
}
