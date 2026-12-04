import { parseArgs } from "node:util";
import { APP_NAME } from "@teamusage/shared";
import { out } from "./output.js";
import { scheduleStatus, type ScheduleDeps } from "./schedule.js";
import { getStatus, type Status } from "./status.js";
import type { Deps } from "./sync.js";

// `teamusage status`: what this machine is set up with, without any secret.

type StatusDeps = Partial<Pick<Deps, "env">> & { schedule?: Partial<ScheduleDeps>; platform?: NodeJS.Platform };

const SCHEDULE_TEXT = {
  installed: "installed (every 4 hours)",
  broken: `installed but broken \u2014 run \`${APP_NAME} schedule install\` again`,
  "not installed": "not installed",
  unknown: "unknown (could not be read)",
  unsupported: "not supported on this system",
} as const;

/** What `status` says in brackets after the server's address. */
const serverState = (s: Status): string => `${s.serverIsDefault ? "default, " : ""}${s.serverReachable ? "reachable" : "not reachable"}`;

export async function runStatus(args: string[], deps: StatusDeps): Promise<number> {
  parseArgs({ args, options: {}, strict: true, allowPositionals: false });
  const s = await getStatus(deps.env);
  const invite = { saved: "saved in the config", environment: "from the environment", none: "none" }[s.inviteCode];
  const agents = s.lastSyncAgents === undefined ? "none yet" : s.lastSyncAgents.join(", ") || "none";
  const lines = [
    `Config file:          ${s.configPath}`,
    `Server:               ${s.serverUrl ? `${s.serverUrl} (${serverState(s)})` : "not set"}`,
    `Member:               ${s.name && s.email ? `${s.name} <${s.email}>` : "not set"}`,
    `Machine:              ${s.machineLabel}`,
    `Token:                ${s.hasToken ? "present" : "none"}`,
    `Invite code:          ${invite}`,
    `Last sync:            ${s.lastSuccessfulSync ?? "never"}`,
    `Agents (last sync):   ${agents}`,
    `Scheduled sync:       ${SCHEDULE_TEXT[await scheduleStatus(deps.platform, deps.schedule)]}`,
  ];
  out(`${lines.join("\n")}\n`);
  if (!s.configured) {
    out(`\n${APP_NAME} is not set up; run \`${APP_NAME} setup\`.\n`);
    return 1;
  }
  return 0;
}
