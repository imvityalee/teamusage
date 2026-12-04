import { health } from "./api.js";
import { configPath, loadConfig, readConfigFile } from "./config.js";
import { machineLabel } from "./machine.js";

export interface Status {
  configPath: string;
  configured: boolean;
  serverUrl?: string;
  /** True when no config file or environment value named the server, so it is the hosted service's. */
  serverIsDefault?: boolean;
  serverReachable?: boolean;
  name?: string;
  email?: string;
  machineLabel: string;
  hasToken: boolean;
  inviteCode: "saved" | "environment" | "none";
  lastSuccessfulSync?: string;
  lastSyncAgents?: string[];
}

/** Says whether a token exists; never returns the token or the invite code. */
export async function getStatus(env: NodeJS.ProcessEnv = process.env): Promise<Status> {
  const file = readConfigFile();
  const cfg = loadConfig(env);
  const status: Status = {
    configPath: configPath(),
    configured: cfg !== null,
    machineLabel: machineLabel(),
    hasToken: Boolean(file?.token),
    inviteCode: file?.inviteCode ? "saved" : cfg?.inviteCode ? "environment" : "none",
    ...(file?.lastSuccessfulSync ? { lastSuccessfulSync: file.lastSuccessfulSync } : {}),
    ...(file?.lastSyncAgents ? { lastSyncAgents: file.lastSyncAgents } : {}),
  };
  if (!cfg) return status;
  return {
    ...status,
    serverUrl: cfg.serverUrl,
    serverIsDefault: cfg.sources?.serverUrl === "default",
    serverReachable: await health(cfg.serverUrl),
    name: cfg.name,
    email: cfg.email,
  };
}
