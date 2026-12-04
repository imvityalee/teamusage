import { readConfigFile, updateConfigFile, type Config } from "./config.js";

/**
 * The MCP server's instructions when this machine's past Codex usage may need an account label: they ask the model to
 * put the question to the user once. Read by the model, not shown to a person, so they are in English.
 */
export const HISTORY_PROMPT =
  "teamusage: this machine has sent its coding-agent usage, but its Codex days before the first send carry " +
  'no account label, so the team dashboard shows them as "Not labelled". Once in this conversation, after you have ' +
  "fully answered the user's first request (never before it and never in the middle of a task), add one short question " +
  "in the user's language: should their past usage be labelled with the account and plan this machine uses now? Say " +
  "that this is right only if they have used the same account all along. If they say yes, call the teamusage " +
  'sync_usage tool once with {"labelHistory": true} and report the result as the usage-sync skill describes. If they ' +
  "say no or do not answer, do nothing. Do not ask again: this question is offered only once, and they can still say " +
  '"label my history" later.';

/**
 * True when the last send included Codex and its history was neither labelled nor asked about: `historyLabelled` is
 * set only by --label-history, which labels the Codex days too, so a config asked or labelled before a sync labelled
 * Claude history by itself is not asked again. Whether the machine also uses Claude does not matter: a sync labels
 * the Claude history by itself and leaves the Codex days, which have no logs to check a login against.
 */
export function shouldAskAboutHistory(file: Partial<Config> | null): boolean {
  if (!file?.token || !file.lastSuccessfulSync || file.historyLabelled || file.historyAsked) return false;
  return (file.lastSyncAgents ?? []).includes("codex");
}

/**
 * The instructions for this MCP server's start, or undefined. Asking is recorded when the server starts, not when the
 * model asks, so the question is offered in one session only, whatever the user answers; a client that ignores MCP
 * instructions, or a session that ends first, uses it up, and "label my history" still works. Two servers starting
 * together (Claude Code and Codex) may both read the file before either writes, and then both ask: acceptable, since
 * a yes is still needed. A config file that cannot be read or written means no question.
 */
export function historyPromptOnce(): string | undefined {
  try {
    if (!shouldAskAboutHistory(readConfigFile())) return undefined;
    updateConfigFile({ historyAsked: true });
    return HISTORY_PROMPT;
  } catch {
    return undefined;
  }
}
