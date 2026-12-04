import type { UsageRecord } from "@teamusage/shared";
import { describeLogin, type Logins } from "./account.js";
import type { LeftOut } from "./activity/collect-activity.js";
import type { RegisterBody } from "./api.js";
import { uploadBodies, uploadBody } from "./upload-body.js";
import type { AutomaticLabels } from "./history-pass.js";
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

/** "1 day <one>" or "<n> days <many>". */
const days = (count: number, one: string, many: string): string => (count === 1 ? `1 day ${one}` : `${count} days ${many}`);

/** What the pass a sync runs by itself does with the Claude days: the label, then each count that is not 0, a line each. */
function automaticLines(login: string, { coveredDays, olderDays, unlabelledDays }: AutomaticLabels): string[] {
  return [
    `Labels Claude history as ${login}.`,
    ...(coveredDays > 0
      ? [`${days(coveredDays, "is covered by the session logs, which show no other login on it", "are covered by the session logs, which show no other login on them")}.`]
      : []),
    ...(olderDays > 0
      ? [`${days(olderDays, "is older than the session logs, so its label could not be checked", "are older than the session logs, so their label could not be checked")}.`]
      : []),
    ...(unlabelledDays > 0
      ? [`${days(unlabelledDays, "stays unlabelled: the session logs show another login on it", "stay unlabelled: the session logs show another login on them")}.`]
      : []),
  ];
}

/** Says which history the plan's history pass labels, and as what: one line an agent, or the lines of the sync's own pass. */
export function logHistoryLabels(log: Log, plan: UploadPlan, logins: Logins): void {
  if (!plan.history) return;
  if (plan.history.automatic) {
    if (logins.claude !== null) automaticLines(describeLogin("claude", logins.claude), plan.history).forEach(log);
    return;
  }
  for (const [agent, title] of [["claude", "Claude"], ["codex", "Codex"]] as const) {
    if (!plan.summary.agents.includes(agent)) continue;
    const login = logins[agent];
    log(login === null ? `${title} history: no login found, left as it is.` : `Labels all ${title} history as ${describeLogin(agent, login)}.`);
  }
}

/** The reader's reasons for leaving something out of the work counts, as a person reads them, in the order they are told. */
const LEFT_OUT_REASONS: [keyof LeftOut, string][] = [
  ["filesWithoutOwner", "files without an owner entry"],
  ["filesWithoutCreationTime", "files without a creation time"],
  ["entriesOlderThanFile", "entries older than their file"],
  ["entriesBeforeOwner", "entries before the owner entry"],
  ["linesTooLong", "lines too long"],
];

/** The reader's tally in words, or undefined when it left nothing out. */
export function leftOutOfWorkCounts(leftOut: LeftOut): string | undefined {
  if (LEFT_OUT_REASONS.every(([reason]) => leftOut[reason] === 0)) return undefined;
  return `Not counted, by reason: ${LEFT_OUT_REASONS.map(([reason, words]) => `${words} ${leftOut[reason]}`).join(", ")}.`;
}

/** What a dry run shows: the body as it would be sent, the reader's tally beside the work counts, and what registering sends. */
export function printDryRun(log: Log, plan: UploadPlan, identity: Omit<RegisterBody, "inviteCode">): void {
  const records: UsageRecord[] = plan.passes[0] ?? [];
  const requests = uploadBodies([records], plan.activity, CHUNK).length;
  log(
    `Dry run: nothing was sent. The upload body would be the following` +
      (requests > 1 ? `, split into ${requests} requests of at most ${CHUNK} records:` : ":"),
  );
  log(JSON.stringify(uploadBody(records, plan.activity), null, 2));
  const tally = plan.leftOut && leftOutOfWorkCounts(plan.leftOut);
  if (tally !== undefined) log(tally);
  const agent = userAgent();
  if (agent !== undefined) log(`Each request names this client and its version (${agent}).`);
  log("When this machine registers, it sends these fields plus the invite code (not shown):");
  log(JSON.stringify(identity, null, 2));
}
