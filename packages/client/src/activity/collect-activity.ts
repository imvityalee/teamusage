import os from "node:os";
import { isCompanyAccount, validateActivityRecord, type AccountLabel, type ActivityRecord } from "@teamusage/shared";
import { sessionOfEachLog } from "./continuations.js";
import { DayTotals } from "./day-totals.js";
import { countFailed, noFiles, type FileCounts } from "./file-counts.js";
import { rememberCurrentLogin } from "./known-logins.js";
import { LeftOutTally, nothingLeftOut, type LeftOut } from "./left-out.js";
import { claudeProjectsDir } from "./log-files.js";
import { oldestOwnedDay, otherLoginDays } from "./other-login-days.js";
import { readSessions, type PassOptions, type Session } from "./read-sessions.js";
import { readSubagentLog, type LogMoment, type ReadOptions, type SessionReading } from "./session-reader.js";

export type { FileCounts, LeftOut };
/** The records, and beside them how many files gave them and how much was left out: the records are a lower bound. */
export interface ActivityResult {
  records: ActivityRecord[];
  files: FileCounts;
  leftOut: LeftOut;
  /** With `daysNotOf`: the local days on which a log was written under another login (see `otherLoginDays`), sorted. */
  otherLoginDays?: string[];
  /** With `daysNotOf`: the first day of the logs that name an owner (see `oldestOwnedDay`); absent when none does. */
  oldestLogDay?: string;
}
/**
 * Where the logs are, whose they may be and what day it is; which of them are read, and how the read is stopped; how
 * a log is read can be set too (for tests).
 */
export interface ActivityDeps extends Partial<ReadOptions>, PassOptions {
  projectsDir: string;
  /** Organisation id to label, for every login this machine has seen. */
  logins: ReadonlyMap<string, AccountLabel>;
  now: Date;
  /** An organisation id: the days of the logs of every other login, and the logs' oldest day, are returned too. It stays on this machine. */
  daysNotOf?: string;
}
type Logins = ActivityDeps["logins"];

const AGENT = "claude";

/**
 * The company the log is of: its one owner, when that is an organisation known here as a team or an enterprise. A log
 * whose owner entries name two logins does not say whose each entry is, so it is of none.
 */
function companyOf(reading: SessionReading, logins: Logins): AccountLabel | undefined {
  const [organisation] = reading.owners;
  const login = reading.owners.length === 1 && typeof organisation === "string" ? logins.get(organisation) : undefined;
  return login && isCompanyAccount(login) ? login : undefined;
}

/** The entries not counted before, which are marked as counted now: an entry counts once, whichever logs hold it. */
function takeUncounted<T extends LogMoment>(entries: T[], counted: Set<string>): T[] {
  return entries.filter((entry) => {
    if (counted.has(entry.uuid)) return false;
    counted.add(entry.uuid);
    return true;
  });
}

async function collect({ projectsDir, logins, now, daysNotOf, ...options }: ActivityDeps): Promise<ActivityResult> {
  const files = noFiles();
  const sessions = await readSessions(projectsDir, files, options);
  const sessionOf = sessionOfEachLog(sessions);
  const counted = new Set<string>();
  const totals = new DayTotals();
  const leftOut = new LeftOutTally();

  /** A sub-agent's log names no owner: its edits are its session's. It never adds a session. */
  async function addSubagents({ logs }: Session, login: AccountLabel): Promise<void> {
    for (const subagent of logs.subagents) {
      const result = await readSubagentLog(subagent, logs.sessionId, options);
      if (result.status !== "read") {
        countFailed(files, result.status);
        continue;
      }
      files.read++;
      leftOut.add(result.reading.notCounted);
      for (const edit of takeUncounted(result.reading.edits, counted)) totals.addEdit(login, edit.day, edit);
    }
  }

  for (const [log, session] of sessions) {
    const { logs, reading } = session;
    const login = companyOf(reading, logins);
    if (!login) {
      if (reading.owners.length === 0) leftOut.fileWithoutOwner();
      files[reading.owners.length > 1 ? "unrecognised" : "skipped"]++;
      files.skipped += logs.subagents.length;
      continue;
    }
    files.read++;
    leftOut.add(reading.notCounted);
    for (const message of takeUncounted(reading.messages, counted)) totals.addSession(login, message.day, sessionOf.get(log)!);
    for (const edit of takeUncounted(reading.edits, counted)) totals.addEdit(login, edit.day, edit);
    await addSubagents(session, login);
  }
  const records = totals.records(AGENT).filter((record) => typeof validateActivityRecord(record, now) !== "string");
  const result: ActivityResult = { records, files, leftOut: leftOut.result(counted) };
  if (daysNotOf === undefined) return result;
  const readings = [...sessions.values()].map((session) => session.reading);
  const oldestLogDay = oldestOwnedDay(readings);
  return { ...result, otherLoginDays: [...otherLoginDays(readings, daysNotOf)].sort(), ...(oldestLogDay === undefined ? {} : { oldestLogDay }) };
}

/**
 * The work counts in Claude Code's session logs: for each local day and each company account, the sessions the person
 * wrote in, the applied file edits and their lines. Only sessions whose owner is an organisation in `logins` with a
 * team or enterprise label count, and of them only the entries their own log proves were written under that owner;
 * without `logins`, they are the remembered ones with the current login added. What that leaves out is counted in
 * `leftOut`; a caller that wants the records alone takes `records`.
 * With `modifiedSince` only the sessions changed since are read: the records of the days from then on are whole, and
 * those of earlier days are not. (One difference to a full read: two logs continued from a session that was not
 * changed since count as two sessions on a day both were written in, not as one.)
 * Never throws: whatever goes wrong, a stopped read too, it returns what it has, or nothing.
 */
export async function collectActivity(deps: Partial<ActivityDeps> = {}): Promise<ActivityResult> {
  try {
    const { projectsDir = claudeProjectsDir(process.env, os.homedir()), logins = rememberCurrentLogin(), now = new Date(), ...options } = deps;
    return await collect({ projectsDir, logins, now, ...options });
  } catch {
    return { records: [], files: noFiles(), leftOut: nothingLeftOut() };
  }
}
