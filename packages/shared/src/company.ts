import type { Stage } from "./score.js";

/** Counts of people per stage. */
export type StageCounts = Record<Stage, number>;

/** Work counts, summed over some people and the window. Lines added and removed are never part of the answer. */
export interface WorkCounts {
  fileEdits: number;
  commits: number;
  sessions: number;
}

/**
 * The answer of `GET /api/company`. The server leaves out every block the asker may not see; a block that is
 * absent is not hidden by the page. Pull requests are not part of it yet (open question).
 */
export interface CompanyView {
  scoreVersion: number;
  /** The last day of the window, `YYYY-MM-DD`. */
  to: string;
  /** Whether the score counts every account or only company accounts. */
  scoreAccounts: "all" | "company";

  /** A member's own score. Sent to a member; a role holder who is not a member has none. */
  me?: {
    score: number;
    stage: Stage;
    /** The "new" mark: the person has just started. */
    isNew: boolean;
  };

  /** Team totals. Sent to owner, admin and viewer, and to members when the dashboard is open to members. */
  summary?: {
    connected: number;
    /** Share of the team that is connected, when the headcount is known. */
    coverage?: number;
    stages: StageCounts;
    medianScore: number;
    work: WorkCounts;
  };

  /** Six monthly columns of stage counts, oldest first. Same receivers as `summary`. */
  trend?: Array<{ month: string; stages: StageCounts }>;

  /** One row per group. Same receivers as `summary`. */
  groups?: Array<{
    group: string;
    connected: number;
    headcount: number;
    stages: StageCounts;
    medianScore: number;
  }>;

  /** One row per person, with names. Sent to owner, admin and viewer always; to members only when the team's names setting is on. */
  people?: Array<{
    name: string;
    group: string;
    stage: Stage;
    score: number;
    activeDays: number;
    engagedDays: number;
    fileEdits: number;
    commits: number;
    sessions: number;
    lastActiveDay: string | null;
    /** How much of the window the person's data covers. */
    completeness: number;
  }>;

  /** People not seen for 7 or for 30 days, with their last sync. Same receivers as `people`. */
  attention?: Array<{
    name: string;
    notSeenDays: 7 | 30;
    lastSync: string | null;
  }>;

  /** The last full calendar month, per plan. Sent to owner, admin and viewer only. */
  seats?: Array<{
    plan: string;
    seats: number;
    /** The seat cost for the month, or null when the price is not set. */
    seatCost: number | null;
    /** Usage at API prices. */
    apiCost: number;
  }>;
}
