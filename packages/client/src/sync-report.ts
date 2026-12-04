import type { UsageRecord } from "@teamusage/shared";
import { describeLogin, type Logins } from "./account.js";
import type { LeftOut } from "./activity/collect-activity.js";
import type { RegisterBody } from "./api.js";
import { uploadBodies, uploadBody } from "./upload-body.js";
import type { UploadPlan } from "./upload-plan.js";
import { CHUNK } from "./upload.js";
import { leftOutMessage } from "./usage-window.js";
import { userAgent } from "./version.js";

// What a sync that is not quiet prints about what it sends.

type Log = (line: string) => void;

/** The line about records left out by date, when there are any. */
export function logLeftOut(log: Log, outOfWindow: number): void {
  if (outOfWindow > 0) log(leftOutMessage(outOfWindow));
}

/** Says which history the plan's history pass labels, and as what: one line an agent, or one for the sync's own pass. */
export function logHistoryLabels(log: Log, plan: UploadPlan, logins: Logins): void {
  if (!plan.history) return;
  if (plan.history.automatic) {
    if (logins.claude === null) return;
    const left = plan.history.unlabelledDays;
    log(`Labels the Claude history as ${describeLogin("claude", logins.claude)}; days left unlabelled because the session logs show another login: ${left}.`);
    return;
  }
  for (const [agent, title] of [["claude", "Claude"], ["codex", "Codex"]] as const) {
    if (!plan.summary.agents.includes(agent)) continue;
    const login = logins[agent];
    log(login === null ? `${title} history: no login found, left as it is.` : `Labels all ${title} history as ${describeLogin(agent, login)}.`);
  }
}

const anythingLeftOut = (leftOut: LeftOut): boolean => Object.values(leftOut).some((count) => count > 0);

/** What a dry run shows: the body as it would be sent, the reader's tally beside the work counts, and what registering sends. */
export function printDryRun(log: Log, plan: UploadPlan, identity: Omit<RegisterBody, "inviteCode">): void {
  const records: UsageRecord[] = plan.passes[0] ?? [];
  const requests = uploadBodies([records], plan.activity, CHUNK).length;
  log(
    `Dry run: nothing was sent. The upload body would be the following` +
      (requests > 1 ? `, split into ${requests} requests of at most ${CHUNK} records:` : ":"),
  );
  log(JSON.stringify(uploadBody(records, plan.activity), null, 2));
  if (plan.leftOut && (plan.activity.length > 0 || anythingLeftOut(plan.leftOut))) {
    log(`Left out of the work counts, by reason: ${JSON.stringify(plan.leftOut)}`);
  }
  const agent = userAgent();
  if (agent !== undefined) log(`Each request names this client and its version: ${agent}.`);
  log("When this machine registers, it sends these fields plus the invite code (not shown):");
  log(JSON.stringify(identity, null, 2));
}
