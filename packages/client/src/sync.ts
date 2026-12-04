import { localIsoDate } from "@teamusage/shared";
import { readClaudeLogin, readLogins, type Logins } from "./account.js";
import { collectActivity } from "./activity/collect-activity.js";
import { logsChangedSince } from "./activity/logs-changed.js";
import { ApiError, type RegisterBody } from "./api.js";
import { collect } from "./collect.js";
import { assertTokenBound, inviteCodeMatchesServer, loadConfig, normalEmail, updateConfigFile, type Config } from "./config.js";
import { errorMessage, SyncError } from "./errors.js";
import { registerWithSavedInvite } from "./invite-pause.js";
import { clearCodexNotice, isSetupProblem, writeCodexNotice } from "./notice.js";
import { logHistoryLabels, logLeftOut, printDryRun } from "./sync-report.js";
import { planUpload, stateAfter, type UploadPlan } from "./upload-plan.js";
import { uploadPasses, type Counts, type Pacing } from "./upload.js";
import type { CollectActivity } from "./work-counts.js";
import { acquireLock, sleepHoldingLock } from "./sync-lock.js";
import { appendSyncLog } from "./sync-log.js";
import { syncSince } from "./sync-since.js";
import { writeLastAttempt } from "./sync-throttle.js";
import { readSyncWork } from "./sync-work.js";
import { currentMachineId } from "./machine-seed.js";
import { machineLabel } from "./machine.js";

export interface Deps {
  collect: typeof collect;
  env: NodeJS.ProcessEnv;
  today: () => string; // local YYYY-MM-DD
  /** The app's clock: the server accepts usage dates up to tomorrow in UTC of this moment. */
  now: () => Date;
  /** The current Claude and Codex logins, read once per sync; never throws (see readLogins). */
  accounts: () => Logins;
  /** The current Claude login's organisation id, when it has one. It is given to the reader of the session logs only. */
  claudeOrganisationId: () => string | undefined;
  /** Reads the work counts, and the days of another login, from Claude Code's session logs. */
  collectActivity: CollectActivity;
  /** Whether a session log changed at the moment (epoch milliseconds) or after; it opens no file. */
  logsChangedSince: (since: number) => Promise<boolean>;
  log: (line: string) => void;
  /** Waits out the server's Retry-After. */
  sleep: (ms: number) => Promise<void>;
}

export interface SyncResult {
  days: number;
  agents: string[];
  records: number;
  stored: number;
  kept: number;
  /** Records left out because their date is outside what the server accepts; 0 in a normal sync. */
  outOfWindow: number;
  /** True when another sync held the lock, so nothing was collected or sent. */
  skipped?: boolean;
}

export const syncDefaults = (): Deps => ({
  collect,
  env: process.env,
  today: () => localIsoDate(),
  now: () => new Date(),
  accounts: () => readLogins(),
  claudeOrganisationId: () => readClaudeLogin()?.organisationId,
  collectActivity,
  logsChangedSince: (since) => logsChangedSince(since),
  log: (line) => process.stdout.write(`${line}\n`),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

const empty = (): SyncResult => ({ days: 0, agents: [], records: 0, stored: 0, kept: 0, outOfWindow: 0 });

export async function sync(
  opts: { dryRun?: boolean; quiet?: boolean; labelHistory?: boolean; patient?: boolean; deps?: Partial<Deps> } = {},
): Promise<SyncResult> {
  const deps: Deps = { ...syncDefaults(), ...opts.deps };
  const quiet = opts.quiet === true;
  try {
    return await run(deps, { dryRun: opts.dryRun === true, quiet, history: opts.labelHistory === true, patient: opts.patient !== false });
  } catch (e) {
    if (deps.env.TEAMUSAGE_HOOK === "codex" && isSetupProblem(e)) writeCodexNotice(errorMessage(e));
    if (!quiet) throw e;
    appendSyncLog(`sync failed: ${errorMessage(e)}`);
    return empty();
  }
}

/** `history`: --label-history; `patient`: waits out a short Retry-After (see uploadPasses). */
type SyncOptions = { dryRun: boolean; quiet: boolean; history: boolean; patient: boolean };

async function run(deps: Deps, opts: SyncOptions): Promise<SyncResult> {
  const cfg = loadConfig(deps.env);
  if (!cfg) throw new SyncError("notSetUp");
  if (opts.dryRun) return collectAndUpload(deps, cfg, opts);
  assertTokenBound(cfg);
  const release = acquireLock();
  if (release === null) {
    if (!opts.quiet) deps.log("Another sync is already running; skipped.");
    return { ...empty(), skipped: true };
  }
  try {
    writeLastAttempt();
    return await collectAndUpload(deps, cfg, opts);
  } finally {
    release();
  }
}

/** How this sync waits on the server: told unless quiet, holding the lock, with one wait budget for the whole sync. */
const pacing = (deps: Deps, opts: SyncOptions): Pacing => ({
  patient: opts.patient,
  sleep: (ms) => sleepHoldingLock(deps.sleep, ms),
  waits: { made: 0 },
  onWait: (seconds) => {
    if (!opts.quiet) deps.log(`The server asked to wait ${seconds} s before more is sent; waiting.`);
  },
});

type Identity = Omit<RegisterBody, "inviteCode">;

/**
 * This machine's registration fields, worked out on first use only: a newly generated machine-id seed is saved then,
 * and a second call must not generate another.
 */
function lazyIdentity(cfg: Config): () => Identity {
  let identity: Identity | undefined;
  return () => {
    if (identity === undefined) {
      const m = currentMachineId(cfg.email, cfg.fallbackMachineId);
      if (m.generated) updateConfigFile({ fallbackMachineId: m.seed });
      identity = { name: cfg.name, email: cfg.email, machineId: m.id, machineLabel: machineLabel() };
    }
    return identity;
  };
}

/** What a config forgets when the server may have lost this machine's history: the next sync labels and counts it again. */
const FORGOTTEN_HISTORY = {
  lastSuccessfulSync: undefined,
  lastSyncAgents: undefined,
  claudeHistoryLabelled: undefined,
  workCountsBackfilled: undefined,
  logsReadAt: undefined,
};

/**
 * Registers and saves the new token, bound to this server and email. `forgetHistory` also clears the saved sync state
 * and the flags of the one-time passes: after a 401 the server may have lost this machine's history, so the next sync
 * sends it all, labels it and sends its work counts again.
 */
async function registerAndSave(cfg: Config, inviteCode: string, identity: Identity, forgetHistory: boolean, now: Date): Promise<string> {
  const { token } = await registerWithSavedInvite(cfg.serverUrl, { inviteCode, ...identity }, now);
  updateConfigFile({
    token,
    tokenServerUrl: cfg.serverUrl,
    tokenEmail: normalEmail(cfg.email),
    ...(forgetHistory ? FORGOTTEN_HISTORY : {}),
  });
  return token;
}

const isUnauthorized = (e: unknown): boolean => e instanceof ApiError && e.status === 401;

/**
 * After the server rejected the token (401): registers again with the invite code, then sends the plan from
 * `fullPlan` (all history when the last sync was partial: the server may have lost this machine's history, for example
 * when an operator removed it). A second 401 is final.
 */
async function reregisterAndResend(
  cfg: Config,
  inviteCode: string,
  identity: Identity,
  fullPlan: () => Promise<UploadPlan>,
  paced: Pacing,
  now: Date,
): Promise<{ plan: UploadPlan; counts: Counts }> {
  const token = await registerAndSave(cfg, inviteCode, identity, true, now);
  // The saved state of the work-count reads is not written after this sync: the next one reads and sends them again.
  const plan: UploadPlan = { ...(await fullPlan()), logsState: {} };
  try {
    return { plan, counts: await uploadPasses(cfg.serverUrl, token, plan.passes, paced, plan.activity) };
  } catch (e) {
    throw isUnauthorized(e) ? new SyncError("tokenRejected") : e;
  }
}

async function collectAndUpload(deps: Deps, cfg: Config, opts: SyncOptions): Promise<SyncResult> {
  const today = deps.today();
  const since = syncSince(cfg.lastSuccessfulSync);
  const labels = { logins: deps.accounts(), today };
  const work = await readSyncWork(deps, cfg, labels, opts);
  const plan = await planUpload(deps, labels, since, work, opts);
  if (!opts.quiet) logHistoryLabels(deps.log, plan, labels.logins);
  const identity = lazyIdentity(cfg);
  if (opts.dryRun) {
    if (!opts.quiet) {
      logLeftOut(deps.log, plan.summary.outOfWindow);
      printDryRun(deps.log, plan, identity());
    }
    return { ...plan.summary, stored: 0, kept: 0 };
  }

  // Registering without `setup` sends the invite code, so only to a server configured in the same place as it:
  // an invite code from the plugin's settings never goes to a server from the config file, or the reverse.
  const inviteCode = inviteCodeMatchesServer(cfg) ? cfg.inviteCode : undefined;
  let token = cfg.token;
  if (!token) {
    if (!inviteCode) throw new SyncError("noToken");
    token = await registerAndSave(cfg, inviteCode, identity(), false, deps.now());
  }

  const paced = pacing(deps, opts);
  let sent: { plan: UploadPlan; counts: Counts };
  try {
    sent = { plan, counts: await uploadPasses(cfg.serverUrl, token, plan.passes, paced, plan.activity) };
  } catch (e) {
    if (!isUnauthorized(e)) throw e;
    if (!inviteCode) throw new SyncError("tokenRejected");
    // The work counts stay those of the first plan: the logs are not read twice, nor older days sent from them.
    const fullPlan = since === undefined ? async () => plan : () => planUpload(deps, labels, undefined, work, opts);
    sent = await reregisterAndResend(cfg, inviteCode, identity(), fullPlan, paced, deps.now());
  }
  const result: SyncResult = { ...sent.plan.summary, ...sent.counts };

  updateConfigFile({
    lastSuccessfulSync: today,
    lastSyncAgents: result.agents,
    tokenServerUrl: cfg.serverUrl,
    tokenEmail: normalEmail(cfg.email),
    ...stateAfter(sent.plan),
  });
  clearCodexNotice();
  if (!opts.quiet) {
    logLeftOut(deps.log, result.outOfWindow);
    const agents = result.agents.length ? result.agents.join(", ") : "none";
    deps.log(
      `Sent ${result.records} records over ${result.days} days (agents: ${agents}): ` +
        `${result.stored} stored, ${result.kept} kept because the server already had higher totals.`,
    );
  }
  return result;
}
