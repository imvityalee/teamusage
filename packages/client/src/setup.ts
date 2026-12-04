import { isDisplayName, isEmail, MAX_DISPLAY_NAME_CHARS, MAX_EMAIL_CHARS } from "@teamusage/shared";
import { register } from "./api.js";
import { normalEmail, readConfigFile, saveConfig, type Config } from "./config.js";
import { ConfigError } from "./errors.js";
import { insecureHttpAllowedByEnv, normalizeServerUrl } from "./server-url.js";
import { clearInvitePause } from "./invite-pause.js";
import { currentMachineId } from "./machine-seed.js";
import { machineLabel } from "./machine.js";
import { clearCodexNotice } from "./notice.js";

export interface SetupInput {
  serverUrl: string;
  inviteCode: string;
  name: string;
  email: string;
  saveInvite?: boolean;
  /** `--allow-insecure-http`: permits plain http to a non-loopback host and is saved in the config. */
  allowInsecureHttp?: boolean;
}

/**
 * Validates, registers this machine and writes a fresh config, binding the new token to this server and email.
 * The invite code is kept only with `saveInvite`. This is the only path that replaces a token bound elsewhere.
 */
export async function setup(
  input: SetupInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Pick<Config, "serverUrl" | "name" | "email">> {
  const optIn = input.allowInsecureHttp === true;
  const serverUrl = normalizeServerUrl(input.serverUrl, optIn || insecureHttpAllowedByEnv(env));
  const name = input.name.trim();
  if (!isDisplayName(name)) {
    throw new ConfigError(`name must be 1 to ${MAX_DISPLAY_NAME_CHARS} characters, without control characters`);
  }
  const email = input.email.trim();
  if (!isEmail(email)) throw new ConfigError(`email must contain @ and be at most ${MAX_EMAIL_CHARS} characters`);
  const inviteCode = input.inviteCode.trim();
  if (!inviteCode) throw new ConfigError("an invite code is required");

  const m = currentMachineId(email, readConfigFile()?.fallbackMachineId);
  const fallbackMachineId = m.fromOs ? undefined : m.seed;
  const { token } = await register(serverUrl, { inviteCode, name, email, machineId: m.id, machineLabel: machineLabel() });
  clearInvitePause();
  saveConfig({
    serverUrl,
    name,
    email,
    token,
    tokenServerUrl: serverUrl,
    tokenEmail: normalEmail(email),
    fallbackMachineId,
    ...(input.saveInvite ? { inviteCode } : {}),
    ...(optIn ? { allowInsecureHttp: true } : {}),
  });
  clearCodexNotice();
  return { serverUrl, name, email };
}
