import { ACTIVE_DAY_TOKENS, addDays } from "@teamusage/shared";
import type { WorkDayRow } from "./activity-rows.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";
import type { SeatPlanRow, WindowPlanRow } from "./company-plan-rows.js";
import { JOINED_AT, WINDOW } from "./company.fixture.js";

/** The date the hand-made rows are built for, and the smallest day the score calls active. */
export const TO = WINDOW.to;
export const ACTIVE = ACTIVE_DAY_TOKENS;

/** A member who joined long before the window, has synced and has sent work counts. */
export function member(id: number, over: Partial<CompanyMember> = {}): CompanyMember {
  return { id, name: `Person ${id}`, email: `p${id}@example.com`, groupId: null, joinedAt: JOINED_AT, lastSyncAt: `${TO}T09:00:00.000Z`, sentWorkCounts: true, ...over };
}

/** One member's day: `scoreTokens`, and no cache reads beside them. */
export function day(memberId: number, date: string, scoreTokens: number = ACTIVE, over: Partial<MemberDayRow> = {}): MemberDayRow {
  return { memberId, date, scoreTokens, allTokens: scoreTokens, ...over };
}

/**
 * `count` active days in a row, the last of them `to`. Ending on the window's last day they give: 22 days daily (score
 * 70), 15 regular (62), 8 occasional (35), 2 occasional (11), 1 not started (8).
 */
export function activeDays(memberId: number, count: number, to: string = TO, scoreTokens: number = ACTIVE): MemberDayRow[] {
  return Array.from({ length: count }, (_, i) => day(memberId, addDays(to, -i), scoreTokens));
}

/** One member's work on one day, each count with digits of its own. */
export function work(memberId: number, date: string, over: Partial<WorkDayRow> = {}): WorkDayRow {
  return { memberId, date, sessions: 2, edits: 30, linesAdded: 400, linesAddedExisting: 100, linesRemoved: 5000, ...over };
}

/** One account of a member on Claude's `team_premium` plan in the organisation Acme, as a row of the window and of the seats' month. */
export function plan(memberId: number, over: Partial<WindowPlanRow & SeatPlanRow> = {}): WindowPlanRow & SeatPlanRow {
  return { memberId, agent: "claude", kind: "team", org: "Acme", plan: "team_premium", tokens: 1000, scoreTokens: 900, cost: 1.5, ...over };
}
