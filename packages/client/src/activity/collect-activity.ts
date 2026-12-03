import os from "node:os";
import path from "node:path";
import { isCompanyAccount, validateActivityRecord, type AccountLabel, type ActivityRecord } from "@teamusage/shared";
import { DayTotals } from "./day-totals.js";
import { rememberCurrentLogin } from "./known-logins.js";
import { claudeProjectsDir, findSessionLogs, type SessionLogs } from "./log-files.js";
import { readSessionLog, type LogMoment, type SessionReading } from "./session-reader.js";

/** How many log files were counted, passed over (not a known company's, or unreadable), or of an unknown shape. */
export interface FileCounts {
  read: number;
  skipped: number;
  unrecognised: number;
}
export interface ActivityResult {
  records: ActivityRecord[];
  files: FileCounts;
}
export interface ActivityDeps {
  projectsDir: string;
  /** Organisation id to label, for every login this machine has seen. */
  logins: ReadonlyMap<string, AccountLabel>;
  now: Date;
}

const AGENT = "claude";

interface Session {
  logs: SessionLogs;
  reading: SessionReading;
}

/** The logs that could be read, by path; the others are tallied with their sub-agents' logs. */
async function readSessions(projectsDir: string, files: FileCounts): Promise<Map<string, Session>> {
  const sessions = new Map<string, Session>();
  for (const logs of findSessionLogs(projectsDir)) {
    const result = await readSessionLog(logs.main, logs.sessionId);
    if (result.status === "read") {
      sessions.set(logs.main, { logs, reading: result.reading });
    } else {
      files[result.status === "unrecognised" ? "unrecognised" : "skipped"]++;
      files.skipped += logs.subagents.length;
    }
  }
  return sessions;
}

/** For each log another one was continued in (the log of that id beside it): the log it continues. */
function continuations(sessions: Map<string, Session>): Map<string, string> {
  const sourceOf = new Map<string, string>();
  for (const [source, { reading }] of sessions) {
    for (const id of reading.continuedIn) {
      const target = path.join(path.dirname(source), `${id}.jsonl`);
      if (target !== source && sessions.has(target) && !sourceOf.has(target)) sourceOf.set(target, source);
    }
  }
  return sourceOf;
}

/** The log and the logs it continues, back to the first; it stops where the links would come round. */
function lineage(log: string, sourceOf: Map<string, string>): string[] {
  const logs = [log];
  for (let source = sourceOf.get(log); source !== undefined && !logs.includes(source); source = sourceOf.get(source)) logs.push(source);
  return logs;
}

/** The entries not counted yet. A continuation copies its source's entries under the same `uuid`. */
function fresh<T extends LogMoment>(entries: T[], counted: Set<string>): T[] {
  const firstSeen = entries.filter((e) => !counted.has(e.uuid));
  for (const e of firstSeen) counted.add(e.uuid);
  return firstSeen;
}

async function collect({ projectsDir, logins, now }: ActivityDeps): Promise<ActivityResult> {
  const files: FileCounts = { read: 0, skipped: 0, unrecognised: 0 };
  const sessions = await readSessions(projectsDir, files);
  const sourceOf = continuations(sessions);
  const lineages = new Map([...sessions.keys()].map((log) => [log, lineage(log, sourceOf)] as const));
  // A source is read before its continuations, so an entry counts in the log it was first written in.
  const inOrder = [...sessions.keys()].sort((a, b) => lineages.get(a)!.length - lineages.get(b)!.length);
  const counted = new Set<string>();
  const totals = new DayTotals();

  for (const log of inOrder) {
    const { logs, reading } = sessions.get(log)!;
    const messages = fresh(reading.messages, counted);
    const edits = fresh(reading.edits, counted);
    const login = reading.organisationId === null ? undefined : logins.get(reading.organisationId);
    if (!login || !isCompanyAccount(login)) {
      files.skipped += 1 + logs.subagents.length;
      continue;
    }
    files.read++;
    const session = lineages.get(log)!.at(-1)!;
    for (const message of messages) totals.addSession(login, message.day, session);
    for (const edit of edits) totals.addEdit(login, edit.day, edit);
    // A sub-agent's log names no owner: its edits are its session's. It never adds a session.
    for (const subagent of logs.subagents) {
      const result = await readSessionLog(subagent, logs.sessionId);
      if (result.status !== "read") {
        files[result.status === "unrecognised" ? "unrecognised" : "skipped"]++;
        continue;
      }
      files.read++;
      for (const edit of fresh(result.reading.edits, counted)) totals.addEdit(login, edit.day, edit);
    }
  }
  const records = totals.records(AGENT).filter((record) => typeof validateActivityRecord(record, now) !== "string");
  return { records, files };
}

/**
 * The work counts in Claude Code's session logs: for each local day and each company account, the sessions the person
 * wrote in, the applied file edits and their lines. Only sessions whose owner is an organisation in `logins` with a
 * team or enterprise label count; without `logins`, they are the remembered ones with the current login added.
 * Never throws: whatever goes wrong, it returns what it has, or nothing.
 */
export async function collectActivity(deps: Partial<ActivityDeps> = {}): Promise<ActivityResult> {
  try {
    const projectsDir = deps.projectsDir ?? claudeProjectsDir(process.env, os.homedir());
    return await collect({ projectsDir, logins: deps.logins ?? rememberCurrentLogin(), now: deps.now ?? new Date() });
  } catch {
    return { records: [], files: { read: 0, skipped: 0, unrecognised: 0 } };
  }
}
