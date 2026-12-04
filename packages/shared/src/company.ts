import type { ScoreParts, Stage } from "./score.js";

/**
 * The parts of the company view: one team's usage score and work counts for the 28 days ending on a date. Types only.
 * Each part says who receives it; the server leaves a part out of the answer for an asker who may not see it, and a
 * part that is absent is not hidden by the page. Commits and pull requests are not counted.
 */

/** A stage a member can be at: every stage but "not_connected". */
export type MemberStage = Exclude<Stage, "not_connected">;
/** People per stage, among members. */
export type MemberStageCounts = Record<MemberStage, number>;
/** People per stage, with the people a headcount implies who are not members. */
export type StageCounts = Record<Stage, number>;

/**
 * Work counts of a group's people over the window, added up, without lines of code. They are over the people who sent
 * work counts: `senders` says how many did, so that nobody having sent (0) is told from nothing having been done.
 * `engagedPeople` had at least one day with a file edit; `medianEngagedDays` is null when nobody sent. Part of a group
 * row for name viewers.
 */
export interface GroupWork {
  fileEdits: number;
  sessions: number;
  engagedPeople: number;
  medianEngagedDays: number | null;
  senders: number;
}

/** The team's work counts over the window: a group's counts and the lines of code. Part of `tiles`. */
export interface WorkTotals extends GroupWork {
  linesAdded: number;
  /** The part of `linesAdded` that went into files that were there already. */
  linesAddedExisting: number;
  linesRemoved: number;
}

/** One agent's model in the window, with its share of the window's tokens (0 to 1). */
export interface ModelShare {
  agent: string;
  model: string;
  tokens: number;
  share: number;
}

/**
 * The team's totals. Sent to role holders, and to members when the dashboard is open to members; to a member who is
 * not a name viewer only while at least 3 people are connected.
 */
export interface CompanyTiles {
  /** Members of the team. */
  connected: number;
  /**
   * Connected people ÷ the groups' headcounts; null when a headcount is missing or a member has no group. Above 1 when
   * more people are connected than the headcounts say.
   */
  coverage: number | null;
  /** Members with at least one active day in the window. */
  activePeople: number;
  /** Null in a team without members. */
  medianScore: number | null;
  /** The window's tokens of every type, cache reads included. */
  tokens: number;
  tokensByAgent: Array<{ agent: string; tokens: number }>;
  /** Most tokens first; the shares add up to 1. Empty when the window holds no tokens. */
  modelMix: ModelShare[];
  /**
   * Over the people who sent work counts: their days with a file edit ÷ their days with a session or a file edit, in
   * the window. Null when they had no such day, for an asker who is not a name viewer, and in a name viewer's view
   * without names while fewer than 3 people have work counts in the window.
   */
  engagedShare: number | null;
  /**
   * Null for an asker who is not a name viewer (the totals of two dates would subtract to one day's), and in a name
   * viewer's view without names while fewer than 3 people have work counts in the window: they would be their own.
   */
  work: WorkTotals | null;
}

/** One calendar month of the trend: the stages for the 28 days ending on `to`. Same receivers as `tiles`. */
export interface TrendColumn {
  /** `YYYY-MM`. */
  month: string;
  /** The month's last day; in the current month, the view's date. */
  to: string;
  stages: MemberStageCounts;
}

/**
 * One row per group, without work counts: what an asker who may not see names gets, with the small groups added
 * together (`merged`). A null `groupId` without `merged` is the members without a group.
 */
export interface GroupCounts {
  groupId: number | null;
  name: string | null;
  /** True for the row that stands for several small groups. */
  merged: boolean;
  connected: number;
  headcount: number | null;
  /** When the headcount was last set or changed, an ISO time. */
  headcountAt: string | null;
  /** Headcount minus connected, never below 0; null without a headcount. */
  notConnected: number | null;
  stages: MemberStageCounts;
  /** Null without members. */
  medianScore: number | null;
}

/** One row per group with its work counts. Sent to name viewers only: a row's senders can be one person. */
export interface GroupRow extends GroupCounts {
  work: GroupWork;
}

/** How much of a person's usage the view holds. Part of a person's row. */
export interface Completeness {
  /** The latest sync of any of the person's machines, an ISO time. */
  lastSyncAt: string | null;
  /** False while the person's client has sent no work counts in the six months read: their work counts are unknown, not zero. */
  sentWorkCounts: boolean;
  /** The share of the window's tokens (without cache reads, every account) that carries no account; null without tokens. */
  unlabelledShare: number | null;
}

/** One row per person, with names. Sent to name viewers only. Lines of code are never part of it. */
export interface PersonRow {
  memberId: number;
  name: string;
  groupId: number | null;
  stage: MemberStage;
  score: number;
  /** The person joined inside the window. */
  isNew: boolean;
  activeDays: number;
  /** Days with a file edit; null while the person has sent no work counts, as `fileEdits` and `sessions` are. */
  engagedDays: number | null;
  fileEdits: number | null;
  sessions: number | null;
  /**
   * The last day with any tokens, `YYYY-MM-DD`. Null means none in the six months read, not never: usage older than
   * that is not looked at.
   */
  lastActiveDay: string | null;
  /** The plans seen in the window, as plan keys, most tokens first. */
  plans: string[];
  completeness: Completeness;
}

/** A person who has not been seen for a while. `lastSyncAt` tells "does not use" from "does not send". */
export interface AttentionEntry {
  memberId: number;
  /** Null means none in the six months read, not never. */
  lastActiveDay: string | null;
  lastSyncAt: string | null;
}

/** People not seen for more than 7 days and for more than 30; nobody is in both. Sent to name viewers only. */
export interface CompanyAttention {
  notSeen7: AttentionEntry[];
  notSeen30: AttentionEntry[];
}

/** One plan in the seats' month. A person on two plans is counted in the stages of both. */
export interface SeatPlan {
  /** A plan key (`planKey`). */
  planKey: string;
  /** One for each member, account and plan with usage in the month. */
  seats: number;
  /** Whether the team typed a price for the plan; without one `usdMonth` and `seatCost` are null. */
  priceSet: boolean;
  usdMonth: number | null;
  seatCost: number | null;
  /** The month's usage at API prices. */
  apiCost: number;
  stages: MemberStageCounts;
}

/** How many people are in each list of `CompanyAttention`: what a name viewer gets of it in a view without names. */
export interface AttentionCounts {
  notSeen7: number;
  notSeen30: number;
}

/** The client of one machine that has synced: whose it is, the version its last sync named (null when it named none), and when that was. */
export interface MachineClient {
  memberId: number;
  version: string | null;
  lastSyncAt: string;
}

/** The last full calendar month, per plan. Sent to owner, admin and viewer only. */
export interface CompanySeats {
  /** `YYYY-MM`. */
  month: string;
  /** Most seats first. */
  plans: SeatPlan[];
  /** The usage that names no plan: it has no seat and no seat cost. Null when the month holds none. */
  unlabelled: { people: number; apiCost: number; stages: MemberStageCounts } | null;
}

/** One day of a person's evidence. The work counts are null while the person has sent none. */
export interface EvidenceDay {
  date: string;
  /** The day's tokens as the score counts them. */
  scoreTokens: number;
  active: boolean;
  sessions: number | null;
  fileEdits: number | null;
  linesAdded: number | null;
  linesAddedExisting: number | null;
  linesRemoved: number | null;
}

/** What a person's score was added up from. Sent to that member (and, by name, to name viewers). */
export interface MemberEvidence {
  memberId: number;
  /** The formula's version. */
  version: number;
  score: number;
  stage: MemberStage;
  /** Unrounded: added up and rounded once, they give the score. */
  parts: ScoreParts;
  /** The window's 28 days, oldest first. */
  days: EvidenceDay[];
}

/** The answer of `GET /api/company`: the parts the asker may see. */
export interface CompanyView {
  scoreVersion: number;
  /** The last day of the window, `YYYY-MM-DD`. */
  to: string;
  /** Whether the score counts every account or only company accounts. */
  scoreAccounts: "all" | "company";
  /** A member's own score and evidence. Sent to that member; a role holder who is not a member has none. */
  me?: { score: number; stage: MemberStage; isNew: boolean; evidence: MemberEvidence };
  tiles?: CompanyTiles;
  /** The five counts; "not_connected" is the groups' people who are not members. Same receivers as `tiles`. */
  stages?: StageCounts;
  /** Six monthly columns, oldest first; for an asker who is not a name viewer only those that count at least 3 people. */
  trend?: TrendColumn[];
  /** With work counts for a name viewer; without them, and with the small groups merged, for anyone else. */
  groups?: GroupRow[] | GroupCounts[];
  people?: PersonRow[];
  attention?: CompanyAttention;
  /** In place of `attention` for a name viewer who asked for a view without names. */
  attentionCounts?: AttentionCounts;
  /** The clients of the people in `people`, by member and latest sync first. Sent with `people`. */
  clients?: MachineClient[];
  seats?: CompanySeats;
}
