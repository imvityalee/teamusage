import { ENV_PREFIX } from "@teamusage/shared";
import { ConfigError } from "./errors.js";

/** The prefix of the settings the Claude Code plugin hands to this tool through its environment. */
export const PLUGIN_PREFIX = "CLAUDE_PLUGIN_OPTION_";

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
