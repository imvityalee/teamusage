// Test helper only (not part of the CLI bundle): session logs written by hand, with the field names Claude Code
// uses and invented values. Nothing here is copied from a real log.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AccountLabel } from "@teamusage/shared";
import type { CreationTime } from "./session-reader.js";

/** Every value that says what a person worked on or who they are; none may appear in what the reader returns. */
export const SECRETS = {
  prompt: "please rename the turbo-encabulator in billing",
  folder: "/Users/ann/work/project-nightjar",
  project: "-Users-ann-work-project-nightjar",
  file: "src/payments/zebra-ledger.ts",
  branch: "feature/quokka-refunds",
  command: 'git commit -m "ship the walrus migration"',
  code: "const wombatRate = 0.42;",
  email: "ann@acme-example.com",
  account: "acc0aaaa-1111-4222-8333-444455556666",
  acme: "0rg0acme-aaaa-4bbb-8ccc-ddddeeeeffff",
  globex: "0rg0glbx-1212-4343-8565-787890900101",
  home: "0rg0home-9999-4888-8777-666655554444",
  stranger: "0rg0unkn-5151-4262-8373-848495950606",
};

export const ACME: AccountLabel = { kind: "team", org: "Acme", plan: "team_premium" };
export const GLOBEX: AccountLabel = { kind: "enterprise", org: "Globex", plan: "enterprise" };
/** The logins this machine has seen: two companies and a personal one. `SECRETS.stranger` is not among them. */
export const LOGINS = new Map<string, AccountLabel>([
  [SECRETS.acme, ACME],
  [SECRETS.globex, GLOBEX],
  [SECRETS.home, { kind: "personal", plan: "max_5x" }],
]);

const pad = (n: number) => String(n).padStart(2, "0");
/** A November 2026 day as the records name it. */
export const day = (d: number) => `2026-11-${pad(d)}`;
/** A moment of that day on this machine's clock, as a log writes it (UTC). */
export const at = (d: number, hour: number, minute = 0) => new Date(2026, 10, d, hour, minute).toISOString();
/** The clock the reader is given: after every fixture day. */
export const NOW = new Date(2026, 10, 25, 12);

type Entry = Record<string, unknown>;
/** As Claude Code writes them: the entry's time comes right after its id. */
const common = (sessionId: string, uuid: string, timestamp: string): Entry => ({
  sessionId,
  isSidechain: false,
  userType: "external",
  cwd: SECRETS.folder,
  gitBranch: SECRETS.branch,
  uuid,
  timestamp,
});

/** An owner entry; without an organisation it is a login that has none. */
export const owner = (sessionId: string, organizationUuid?: string): Entry => ({
  type: "session-owner",
  sessionId,
  accountUuid: SECRETS.account,
  organizationUuid,
});

/** A message the person typed. */
export const said = (sessionId: string, uuid: string, timestamp: string, over: Entry = {}): Entry => ({
  type: "user",
  ...common(sessionId, uuid, timestamp),
  origin: { kind: "human" },
  turnOrigin: "human",
  promptSource: "typed",
  permissionMode: "default",
  message: { role: "user", content: SECRETS.prompt },
  ...over,
});

const toolResult = (sessionId: string, uuid: string, timestamp: string, toolUseResult: unknown, isError = false): Entry => ({
  type: "user",
  ...common(sessionId, uuid, timestamp),
  message: { role: "user", content: [{ type: "tool_result", tool_use_id: `toolu_${uuid}`, content: SECRETS.file, is_error: isError }] },
  toolUseResult,
});

/** An applied Edit: one hunk whose lines begin with "+", "-" or a space. */
export const edited = (sessionId: string, uuid: string, timestamp: string, lines: string[], over: Entry = {}): Entry =>
  toolResult(sessionId, uuid, timestamp, {
    filePath: SECRETS.file,
    oldString: SECRETS.code,
    newString: SECRETS.code,
    originalFile: SECRETS.code,
    structuredPatch: [{ oldStart: 1, oldLines: 3, newStart: 1, newLines: 4, lines }],
    userModified: false,
    replaceAll: false,
    ...over,
  });

/** An applied Write of a new file: the patch is empty and the lines are the content's. */
export const created = (sessionId: string, uuid: string, timestamp: string, content: string): Entry =>
  toolResult(sessionId, uuid, timestamp, { type: "create", filePath: SECRETS.file, content, structuredPatch: [], originalFile: null, userModified: false });

/** An applied notebook edit: the result names the cell and the kind of change, and has no patch. */
export const notebookEdited = (sessionId: string, uuid: string, timestamp: string, over: Entry = {}): Entry =>
  toolResult(sessionId, uuid, timestamp, {
    new_source: SECRETS.code,
    old_source: SECRETS.code,
    cell_id: "cell-7",
    cell_type: "code",
    old_cell_type: "code",
    language: "python",
    edit_mode: "replace",
    error: "",
    notebook_path: SECRETS.file,
    original_file: SECRETS.code,
    updated_file: SECRETS.code,
    ...over,
  });

/** A turn of the model: it is no message of the person and no edit, and it shows the log was written that day. */
export const answered = (sessionId: string, uuid: string, timestamp: string): Entry => ({
  type: "assistant",
  ...common(sessionId, uuid, timestamp),
  message: { role: "assistant", content: [{ type: "text", text: SECRETS.code }] },
});

/**
 * Words the reader looks for before it parses a line. The texts below quote them, as a real error or a real command's
 * output can, so that these lines are parsed and it is the entry's fields that decide.
 */
const QUOTED_MARKERS = '"structuredPatch" "human" "edit_mode" session-owner continued-in';

/** An edit the person refused or that failed: the result is an error text and has no patch. */
export const refused = (sessionId: string, uuid: string, timestamp: string): Entry =>
  toolResult(sessionId, uuid, timestamp, `Error: the edit of ${SECRETS.file} was rejected (${QUOTED_MARKERS})`, true);

/** The model running a shell command, and the command's result. */
export const ranShell = (sessionId: string, uuid: string, timestamp: string): Entry[] => [
  {
    type: "assistant",
    ...common(sessionId, `${uuid}-call`, timestamp),
    message: { role: "assistant", content: [{ type: "tool_use", id: `toolu_${uuid}`, name: "Bash", input: { command: SECRETS.command } }] },
  },
  toolResult(sessionId, uuid, timestamp, { stdout: `[${SECRETS.branch} 1a2b3c4] ship the walrus migration`, stderr: QUOTED_MARKERS, interrupted: false }),
];

/** The entries a compaction leaves in the same log: the boundary and the summary that replaces the history. */
export const compacted = (sessionId: string, uuid: string, timestamp: string): Entry[] => [
  { type: "system", subtype: "compact_boundary", ...common(sessionId, `${uuid}-boundary`, timestamp), compactMetadata: { trigger: "auto", preTokens: 150000 } },
  said(sessionId, uuid, timestamp, { origin: undefined, promptSource: undefined, isCompactSummary: true, isVisibleInTranscriptOnly: true }),
];

export const continuedIn = (sessionId: string, continuedInSessionId: string, timestamp: string): Entry => ({
  type: "continued-in",
  sessionId,
  continuedInSessionId,
  timestamp,
});

/** The same entries as a continuation copies them into its own log: under the new session's id. */
export const copiedInto = (sessionId: string, entries: Entry[]): Entry[] => entries.map((e) => ({ ...e, sessionId }));

/** An entry as a sub-agent's log holds it. */
export const bySubagent = (entry: Entry): Entry => ({ ...entry, isSidechain: true, agentId: "a1b2c3" });

export function makeProjectsDir(): string {
  return mkdtempSync(path.join(tmpdir(), "teamusage-activity-"));
}
export const removeProjectsDir = (dir: string): void => rmSync(dir, { recursive: true, force: true });

/** When each fixture log was created. A log not named here was created before every fixture entry was written. */
const creations = new Map<string, number>();
const BEFORE_EVERY_ENTRY = new Date(2026, 9, 1).getTime();
export const createdAt: CreationTime = async (file) => creations.get(file) ?? BEFORE_EVERY_ENTRY;
/** Says the log was created at that moment, as a continuation is: after the entries it copied. Returns the path. */
export function createdOn(file: string, timestamp: string): string {
  creations.set(file, Date.parse(timestamp));
  return file;
}

const toLines = (entries: (Entry | string)[]) => entries.map((e) => (typeof e === "string" ? e : JSON.stringify(e))).join("\n") + "\n";

/** Writes a session's log; a string entry is written as it is (a broken line). Returns the file's path. */
export function writeLog(projectsDir: string, sessionId: string, entries: (Entry | string)[], project = SECRETS.project): string {
  const file = path.join(projectsDir, project, `${sessionId}.jsonl`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, toLines(entries));
  return file;
}

/** Writes the log of one sub-agent of a session. Returns the file's path. */
export function writeSubagentLog(projectsDir: string, sessionId: string, agent: string, entries: (Entry | string)[], project = SECRETS.project): string {
  const file = path.join(projectsDir, project, sessionId, "subagents", `agent-${agent}.jsonl`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, toLines(entries));
  return file;
}
