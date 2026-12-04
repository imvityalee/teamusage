import { validateAccount, type AccountLabel } from "./account.js";
import { isIsoDate, isUsageDate } from "./dates.js";
import { isName, MAX_ACTIVITY_BATCH, MAX_AGENT_CHARS, MAX_DAY_ACCOUNTS, MAX_DAY_EDITS, MAX_DAY_LINES, MAX_DAY_SESSIONS } from "./limits.js";
import { DATE_OUT_OF_RANGE } from "./records.js";

/**
 * One day of work with a coding agent under one company account, as five counts. It holds nothing that says what the
 * work was: no text, file, folder, repository, branch or id.
 */
export interface ActivityRecord {
  date: string; // YYYY-MM-DD, the machine's local day
  agent: string; // "claude"
  account: AccountLabel; // a team or enterprise account
  sessions: number; // conversations the person wrote in that day
  edits: number; // applied file edits
  linesAdded: number; // by every applied edit, new files included, as Claude Code's own totals count them
  linesAddedExisting: number; // the part of linesAdded that went into files that were there already
  linesRemoved: number;
}

const FIELDS: readonly string[] = ["date", "agent", "account", "sessions", "edits", "linesAdded", "linesAddedExisting", "linesRemoved"];
const ACCOUNT_FIELDS: readonly string[] = ["kind", "org", "plan"];
/** The account kinds that are a company's: a team or an enterprise organisation. */
export const COMPANY_KINDS: readonly AccountLabel["kind"][] = ["team", "enterprise"];

/** True for the accounts work counts are kept for: a team or an enterprise organisation. */
export function isCompanyAccount(account: AccountLabel): boolean {
  return COMPANY_KINDS.includes(account.kind);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
const onlyHas = (o: Record<string, unknown>, fields: readonly string[]): boolean => Object.keys(o).every((k) => fields.includes(k));

/** Unlike a usage record's, an unknown field is an error: nothing but the label may travel with the counts. */
function validateCompanyAccount(raw: unknown, agent: string): AccountLabel | string {
  if (isObject(raw) && !onlyHas(raw, ACCOUNT_FIELDS)) return "unknown account field";
  const account = validateAccount(raw, agent);
  if (typeof account === "string") return account;
  return isCompanyAccount(account) ? account : "work counts are for team and enterprise accounts only";
}

/** The record with exactly its eight fields, or the reason it is refused. `now` decides which dates are accepted. */
export function validateActivityRecord(raw: unknown, now: Date): ActivityRecord | string {
  if (!isObject(raw)) return "not an object";
  if (!onlyHas(raw, FIELDS)) return "unknown field";
  const { date, agent, sessions, edits, linesAdded, linesAddedExisting, linesRemoved } = raw;
  if (!isIsoDate(date)) return "invalid date";
  if (!isUsageDate(date, now)) return DATE_OUT_OF_RANGE;
  if (!isName(agent, MAX_AGENT_CHARS)) return "invalid agent";
  const account = validateCompanyAccount(raw.account, agent);
  if (typeof account === "string") return account;
  if (
    !isCount(sessions, MAX_DAY_SESSIONS) ||
    !isCount(edits, MAX_DAY_EDITS) ||
    !isCount(linesAdded, MAX_DAY_LINES) ||
    !isCount(linesAddedExisting, MAX_DAY_LINES) ||
    !isCount(linesRemoved, MAX_DAY_LINES)
  ) {
    return "counts must be non-negative integers within the upload limits";
  }
  if (linesAddedExisting > linesAdded) return "linesAddedExisting cannot be above linesAdded";
  return { date, agent, account, sessions, edits, linesAdded, linesAddedExisting, linesRemoved };
}

type ActivityResult = { ok: true; records: ActivityRecord[] } | { ok: false; error: string };

/** How work counts hold a part the account label does not have. */
export const NO_ACCOUNT_PART = "";

/**
 * The label's kind, organisation and plan, a missing part as `NO_ACCOUNT_PART`: the one mapping by which work counts
 * tell accounts apart, in a list and where they are stored. An empty organisation name is the same account as none.
 */
export const accountParts = ({ kind, org, plan }: AccountLabel): [kind: string, org: string, plan: string] => [kind, org ?? NO_ACCOUNT_PART, plan ?? NO_ACCOUNT_PART];

/** What a list may hold up to MAX_DAY_ACCOUNTS records of: a day and an agent. */
const dayAndAgent = ({ date, agent }: ActivityRecord): string => JSON.stringify([date, agent]);
/** What a list may hold one record of: a day, an agent and an account. */
const dayAndAccount = (record: ActivityRecord): string => JSON.stringify([record.date, record.agent, ...accountParts(record.account)]);

/**
 * Never throws: any malformed input yields `{ ok: false }`. A list holds a day's account once: whoever stores it
 * replaces the day's records with the list's and does not add them up. It holds at most MAX_DAY_ACCOUNTS accounts for
 * a day and agent, so the rows a machine can store for a day are bounded.
 */
export function validateActivity(list: unknown, now: Date = new Date()): ActivityResult {
  try {
    if (!Array.isArray(list)) return { ok: false, error: "activity must be an array" };
    if (list.length > MAX_ACTIVITY_BATCH) return { ok: false, error: `at most ${MAX_ACTIVITY_BATCH} activity records` };
    const records: ActivityRecord[] = [];
    const seen = new Set<string>();
    const accountsOf = new Map<string, number>();
    for (let i = 0; i < list.length; i++) {
      const res = validateActivityRecord(list[i], now);
      if (typeof res === "string") return { ok: false, error: `activity[${i}]: ${res}` };
      if (seen.has(dayAndAccount(res))) return { ok: false, error: `activity[${i}]: the same day and account twice` };
      seen.add(dayAndAccount(res));
      const accounts = (accountsOf.get(dayAndAgent(res)) ?? 0) + 1;
      if (accounts > MAX_DAY_ACCOUNTS) return { ok: false, error: `activity[${i}]: more than ${MAX_DAY_ACCOUNTS} accounts for one day and agent` };
      accountsOf.set(dayAndAgent(res), accounts);
      records.push(res);
    }
    return { ok: true, records };
  } catch {
    return { ok: false, error: "malformed activity" };
  }
}
