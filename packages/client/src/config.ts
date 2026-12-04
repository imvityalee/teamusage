import { randomBytes } from "node:crypto";
import { chmodSync, closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_NAME, ENV_PREFIX, HOSTED_SERVER_URL, isIsoDate } from "@teamusage/shared";
import { SyncError, UserError } from "./errors.js";

export interface Config {
  serverUrl: string;
  name: string;
  email: string;
  token?: string;
  inviteCode?: string;
  /** The normalised server URL and lower-cased email the token was issued for. */
  tokenServerUrl?: string;
  tokenEmail?: string;
  lastSuccessfulSync?: string; // YYYY-MM-DD
  lastSyncAgents?: string[]; // sorted agent ids seen by the last successful sync
  fallbackMachineId?: string;
  allowInsecureHttp?: boolean;
  /** Set once --label-history has labelled every Claude and Codex day; the only labelling Codex history gets. */
  historyLabelled?: boolean;
  /** Set once the MCP server has asked, through its instructions, whether to label the Codex history. */
  historyAsked?: boolean;
  /** Set once a sync has labelled the Claude history by itself. */
  claudeHistoryLabelled?: boolean;
  /** Set once a sync has sent the work counts of every day the session logs hold. */
  workCountsBackfilled?: boolean;
  /** When a successful sync last read the session logs (an ISO time): a sync reads them again only if one changed since. */
  logsReadAt?: string;
  /**
   * Where `loadConfig` found the server URL and invite code: the config file or the environment (including the
   * plugin's settings); the server URL is the hosted service's when neither gave one. Set by `loadConfig` only and
   * never written to the file.
   */
  sources?: { serverUrl: ConfigSource | "default"; inviteCode?: ConfigSource };
}

export type ConfigSource = "file" | "env";

/** Fields this tool writes back after a sync; everything else in the file is left as it is. */
export type ConfigUpdate = Pick<
  Config,
  | "token"
  | "tokenServerUrl"
  | "tokenEmail"
  | "lastSuccessfulSync"
  | "lastSyncAgents"
  | "fallbackMachineId"
  | "historyLabelled"
  | "historyAsked"
  | "claudeHistoryLabelled"
  | "workCountsBackfilled"
  | "logsReadAt"
>;

export class ConfigError extends UserError {}

const STRING_KEYS = [
  "serverUrl",
  "name",
  "email",
  "token",
  "inviteCode",
  "tokenServerUrl",
  "tokenEmail",
  "lastSuccessfulSync",
  "fallbackMachineId",
  "logsReadAt",
] as const;
const BOOLEAN_KEYS = ["allowInsecureHttp", "historyLabelled", "historyAsked", "claudeHistoryLabelled", "workCountsBackfilled"] as const;
const KEYS = [...STRING_KEYS, "lastSyncAgents", ...BOOLEAN_KEYS] as const;
const ENV_KEYS = { serverUrl: "SERVER_URL", inviteCode: "INVITE_CODE", name: "NAME", email: "EMAIL" } as const;
const PLUGIN_PREFIX = "CLAUDE_PLUGIN_OPTION_";

/**
 * `$XDG_CONFIG_HOME/teamusage` when that variable is an absolute path, else `~/.config/teamusage`. The Codex plugin's
 * Stop hook applies the same rule in sh to find the notice file (see scripts/check-plugin.mjs).
 */
export function configDir(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string {
  const xdg = env.XDG_CONFIG_HOME;
  const base = xdg && path.isAbsolute(xdg) ? xdg : path.join(home, ".config");
  return path.join(base, APP_NAME);
}

/** A file in the config directory. */
export function configFile(name: string): string {
  return path.join(configDir(), name);
}

export function configPath(): string {
  return configFile("config.json");
}

const isLoopback = (hostname: string) =>
  hostname === "localhost" || hostname === "[::1]" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname);

/** True for a valid plain-http URL whose host is not loopback, i.e. one that needs the explicit opt-in. */
export function isInsecureRemoteHttp(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" && !isLoopback(u.hostname);
  } catch {
    return false;
  }
}

/** TEAMUSAGE_ALLOW_INSECURE_HTTP or CLAUDE_PLUGIN_OPTION_ALLOW_INSECURE_HTTP set to "1" or "true". */
export function insecureHttpAllowedByEnv(env: NodeJS.ProcessEnv): boolean {
  return [env[`${ENV_PREFIX}ALLOW_INSECURE_HTTP`], env[`${PLUGIN_PREFIX}ALLOW_INSECURE_HTTP`]].some((v) =>
    ["1", "true"].includes((v ?? "").trim().toLowerCase()),
  );
}

/**
 * https always; plain http only for loopback hosts unless `allowInsecureHttp`.
 * No credentials, query or fragment; trailing slashes removed.
 */
export function normalizeServerUrl(raw: string, allowInsecureHttp = false): string {
  const bad = new ConfigError("server URL must look like https://host[:port][/path]");
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw bad;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw bad;
  if (u.username || u.password || u.search || u.hash || !u.hostname) throw bad;
  if (u.protocol === "http:" && !isLoopback(u.hostname) && !allowInsecureHttp) {
    throw new ConfigError(
      "plain http is allowed only for localhost; use https, or opt in with `teamusage setup --allow-insecure-http` " +
        "(or TEAMUSAGE_ALLOW_INSECURE_HTTP=1)",
    );
  }
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

/** Only what is in the file (fields may be missing); null when there is no file. */
export function readConfigFile(): Partial<Config> | null {
  let raw: string;
  try {
    raw = readFileSync(configPath(), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new ConfigError("could not read the config file");
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ConfigError("the config file is not valid JSON");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new ConfigError("the config file is malformed");
  }
  const obj = data as Record<string, unknown>;
  const out: Partial<Config> = {};
  for (const k of STRING_KEYS) {
    const v = obj[k];
    if (v === undefined) continue;
    if (typeof v !== "string") throw new ConfigError(`the config file is malformed (${k})`);
    out[k] = v;
  }
  for (const k of BOOLEAN_KEYS) {
    const v = obj[k];
    if (v === undefined) continue;
    if (typeof v !== "boolean") throw new ConfigError(`the config file is malformed (${k})`);
    out[k] = v;
  }
  if (obj.lastSyncAgents !== undefined) {
    const a = obj.lastSyncAgents;
    if (!Array.isArray(a) || !a.every((x) => typeof x === "string" && x.length > 0)) {
      throw new ConfigError("the config file is malformed (lastSyncAgents)");
    }
    out.lastSyncAgents = a as string[];
  }
  if (out.lastSuccessfulSync !== undefined && !isIsoDate(out.lastSuccessfulSync)) {
    throw new ConfigError("the config file is malformed (lastSuccessfulSync)");
  }
  if (out.fallbackMachineId !== undefined && !/^[a-f0-9]{32}$/.test(out.fallbackMachineId)) {
    throw new ConfigError("the config file is malformed (fallbackMachineId)");
  }
  return out;
}

function fromEnv(env: NodeJS.ProcessEnv): Partial<Config> {
  const out: Partial<Config> = {};
  for (const [key, suffix] of Object.entries(ENV_KEYS) as [keyof typeof ENV_KEYS, string][]) {
    const v = env[`${ENV_PREFIX}${suffix}`]?.trim() || env[`${PLUGIN_PREFIX}${suffix}`]?.trim();
    if (v) out[key] = v;
  }
  return out;
}

/** The file's values, with the environment filling those the file leaves out or empty. */
function withEnv(file: Partial<Config>, env: NodeJS.ProcessEnv): Partial<Config> {
  const merged: Partial<Config> = { ...file };
  const envValues = fromEnv(env);
  for (const k of Object.keys(envValues) as (keyof typeof ENV_KEYS)[]) {
    if (merged[k] === undefined || merged[k] === "") merged[k] = envValues[k];
  }
  return merged;
}

const insecureHttpAllowed = (file: Partial<Config>, env: NodeJS.ProcessEnv): boolean =>
  file.allowInsecureHttp === true || insecureHttpAllowedByEnv(env);

/**
 * The file merged with env (env fills gaps only); null unless name and email are known. When neither gives a server
 * URL, it is the hosted service's.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config | null {
  const file = readConfigFile() ?? {};
  const merged = withEnv(file, env);
  if (!merged.name || !merged.email) return null;
  const source = (k: "serverUrl" | "inviteCode"): ConfigSource => (file[k] ? "file" : "env");
  const cfg: Config = {
    ...merged,
    serverUrl: normalizeServerUrl(merged.serverUrl || HOSTED_SERVER_URL, insecureHttpAllowed(file, env)),
    name: merged.name,
    email: merged.email,
  };
  for (const k of KEYS) if (cfg[k] === undefined) delete cfg[k];
  cfg.sources = {
    serverUrl: merged.serverUrl ? source("serverUrl") : "default",
    ...(cfg.inviteCode ? { inviteCode: source("inviteCode") } : {}),
  };
  return cfg;
}

/**
 * True when there is an invite code and it came from the same place as the server URL: both from the config file, or
 * both from the environment. The default address counts as the environment's: like it, no config file named it.
 */
export function inviteCodeMatchesServer(cfg: Config): boolean {
  const server = cfg.sources?.serverUrl === "default" ? "env" : cfg.sources?.serverUrl;
  return cfg.inviteCode !== undefined && cfg.sources?.inviteCode !== undefined && cfg.sources.inviteCode === server;
}

/** Emails are compared trimmed and lower-cased, as the server stores them. */
export const normalEmail = (email: string): string => email.trim().toLowerCase();

/** What the commands that only read with the token need: where it goes, as whom, and what it is bound to. */
export type TokenConfig = Pick<Config, "serverUrl" | "email" | "token" | "tokenServerUrl" | "tokenEmail">;

/**
 * For the commands that only read with the token (`dashboard`, `stats`): the full configuration when a name and email
 * are known, else the file's token with the server and email it was issued for, unless the file or the environment
 * gives others, which `assertTokenBound` then refuses. Null without a token.
 */
export function loadTokenConfig(env: NodeJS.ProcessEnv = process.env): TokenConfig | null {
  const cfg = loadConfig(env);
  if (cfg) return cfg;
  const file = readConfigFile() ?? {};
  const { token, tokenServerUrl, tokenEmail } = file;
  if (!token) return null;
  if (tokenServerUrl === undefined || tokenEmail === undefined) throw new SyncError("tokenUnbound");
  const given = withEnv(file, env);
  const serverUrl = given.serverUrl ? normalizeServerUrl(given.serverUrl, insecureHttpAllowed(file, env)) : tokenServerUrl;
  return { serverUrl, email: given.email || tokenEmail, token, tokenServerUrl, tokenEmail };
}

/**
 * A stored token may only go to the server and email it was issued for. Every token this tool writes is saved
 * with both; a token missing either was damaged or edited by hand, so it is refused rather than sent anywhere.
 */
export function assertTokenBound(cfg: TokenConfig): void {
  if (!cfg.token) return;
  if (cfg.tokenServerUrl === undefined || cfg.tokenEmail === undefined) throw new SyncError("tokenUnbound");
  if (cfg.tokenServerUrl !== cfg.serverUrl || cfg.tokenEmail !== normalEmail(cfg.email)) throw new SyncError("identityChanged");
}

/** Creates the config directory with mode 0700 (and tightens it if it already existed); returns its path. */
export function ensureConfigDir(): string {
  const dir = configDir();
  mkdirSync(path.dirname(dir), { recursive: true });
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  return dir;
}

/**
 * Writes `text` to the file `name` in the config directory, readable only by this user (0600). It goes through a temp
 * file in the same directory that is renamed over the target, so a reader never sees half a file.
 */
export function writePrivateFile(name: string, text: string): void {
  const dir = ensureConfigDir();
  const tmp = path.join(dir, `.${name}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  let fd: number | undefined;
  try {
    fd = openSync(tmp, "wx", 0o600);
    writeSync(fd, text);
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(tmp, path.join(dir, name));
  } catch (e) {
    try {
      if (fd !== undefined) closeSync(fd);
    } finally {
      rmSync(tmp, { force: true });
    }
    throw e;
  }
}

function writeFile(data: Partial<Config>): void {
  const clean: Record<string, unknown> = {};
  for (const k of KEYS) if (data[k] !== undefined) clean[k] = data[k];
  try {
    writePrivateFile("config.json", `${JSON.stringify(clean, null, 2)}\n`);
  } catch {
    throw new ConfigError("could not write the config file");
  }
}

export function saveConfig(c: Config): void {
  writeFile(c);
}

/** Merges `patch` into what is in the file only, so values that came from env are not persisted. */
export function updateConfigFile(patch: ConfigUpdate): void {
  writeFile({ ...(readConfigFile() ?? {}), ...patch });
}
