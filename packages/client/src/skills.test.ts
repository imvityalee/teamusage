import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { BROWSER_NOT_OPENED } from "./browser.js";
import { DASHBOARD_ADMINS_ONLY, NO_DASHBOARD_LINKS } from "./dashboard.js";
import { SYNC_ERRORS, type SyncErrorReason } from "./errors.js";
import { TEAM_NUMBERS_LIMITED } from "./report.js";

/**
 * The plugins' skills tell the user what each sync error means and how to fix it, quoting the message. A message the
 * skills do not know falls through to a generic answer, so every one the skill's tool can return must be listed.
 */
const SKILLS: Record<string, readonly SyncErrorReason[]> = {
  "usage-sync": Object.keys(SYNC_ERRORS) as SyncErrorReason[],
  // get_my_usage and get_team_usage check the config and the token binding, and never register or take the lock.
  "usage-stats": ["notSetUp", "tokenUnbound", "identityChanged"],
  // open_dashboard checks the config and the token binding, and a 401 from the server is a rejected token.
  "usage-dashboard": ["notSetUp", "tokenUnbound", "identityChanged", "tokenRejected"],
};

/** The other fixed messages a skill's tool can return, each quoted by its first clause (up to the `;`). */
const OTHER_MESSAGES: Record<string, readonly string[]> = {
  "usage-stats": [TEAM_NUMBERS_LIMITED],
  "usage-dashboard": [DASHBOARD_ADMINS_ONLY, NO_DASHBOARD_LINKS, BROWSER_NOT_OPENED],
};

/** The message as the skills quote it: its first clause, without "so nothing was sent" or the setup hint. */
const quoted = (reason: SyncErrorReason) => SYNC_ERRORS[reason].split(/[;,]/)[0] as string;

const skillText = (plugin: string, skill: string) =>
  readFileSync(new URL(`../../../${plugin}/skills/${skill}/SKILL.md`, import.meta.url), "utf8");

describe.each(["plugin", "codex-plugin"])("%s skills", (plugin) => {
  test.each(Object.entries(SKILLS))("%s explains every sync error its tool can return", (skill, reasons) => {
    const text = skillText(plugin, skill);
    for (const reason of reasons) expect(text, reason).toContain(quoted(reason));
  });

  test.each(Object.entries(OTHER_MESSAGES))("%s explains every other fixed message its tool can return", (skill, messages) => {
    const text = skillText(plugin, skill);
    for (const message of messages) expect(text).toContain(message.split(";")[0] as string);
  });
});
