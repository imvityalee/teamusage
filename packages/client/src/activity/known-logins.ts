import { readFileSync } from "node:fs";
import { isName, validateAccount, type AccountLabel } from "@teamusage/shared";
import { readClaudeLogin } from "../account.js";
import { configFile, writePrivateFile } from "../config.js";

/**
 * The Claude logins this machine has seen, by organisation id. A session log names its owner only by that id, so this
 * is how a session of an earlier login gets its label. The file stays on this machine, is readable by its user only,
 * and holds the label alone: no e-mail, no name, no account id.
 */
export type KnownLogins = Map<string, AccountLabel>;

const FILE = "known-logins.json";
const MAX_ID_CHARS = 64;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** What the file holds; empty when it is missing or damaged. An entry that is not a label is dropped. Never throws. */
export function readKnownLogins(): KnownLogins {
  const logins: KnownLogins = new Map();
  try {
    const file: unknown = JSON.parse(readFileSync(configFile(FILE), "utf8"));
    const organisations = isObject(file) && isObject(file.organisations) ? file.organisations : {};
    for (const [id, raw] of Object.entries(organisations)) {
      const label = validateAccount(raw, "claude");
      if (isName(id, MAX_ID_CHARS) && typeof label !== "string") logins.set(id, label);
    }
  } catch {
    // No file yet, or one that cannot be read: nothing is known.
  }
  return logins;
}

const sameLabel = (a: AccountLabel | undefined, b: AccountLabel): boolean =>
  a !== undefined && a.kind === b.kind && a.org === b.org && a.plan === b.plan;

/**
 * Adds the current Claude login to the remembered ones, with the label the token records carry, and returns them all.
 * The file is written only when something changed. Never throws: when the file cannot be written, the login is still
 * in what is returned.
 */
export function rememberCurrentLogin(deps: Parameters<typeof readClaudeLogin>[0] = {}): KnownLogins {
  const logins = readKnownLogins();
  try {
    const login = readClaudeLogin(deps);
    if (!login || !isName(login.organisationId, MAX_ID_CHARS) || sameLabel(logins.get(login.organisationId), login.label)) return logins;
    logins.set(login.organisationId, login.label);
    writePrivateFile(FILE, `${JSON.stringify({ organisations: Object.fromEntries(logins) }, null, 2)}\n`);
  } catch {
    // Remembering is best effort; the counts of this run do not depend on the file.
  }
  return logins;
}
