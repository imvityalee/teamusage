import { SCORE_VERSION, type CompanyAttention, type CompanySeats, type CompanyTiles, type GroupCounts, type GroupRow, type MemberEvidence, type PersonRow, type StageCounts, type TrendColumn } from "@teamusage/shared";
import { workDayRows, type WorkDayRow } from "./activity-rows.js";
import { attentionOf, lastActiveDays } from "./company-attention.js";
import { completenessOf } from "./company-completeness.js";
import { evidenceOf } from "./company-evidence.js";
import { coverageOf, groupCounts, groupMembers, groupRow, mergeSmallGroups } from "./company-groups.js";
import { earliestLocalDayOf, indexByMemberAndDate, monthRange, sum, windowDates, windowRange } from "./company-math.js";
import { companyMembers, type CompanyMember } from "./company-members.js";
import { memberDayRows, type MemberDayRow } from "./company-rows.js";
import { countStages, memberScores, type MemberScore } from "./company-scores.js";
import { memberPlans, seatMonth, seatsOf } from "./company-seats.js";
import { tilesOf, tilesWithoutNames, type TeamTiles } from "./company-tiles.js";
import { trendColumns, trendRange, wasThere } from "./company-trend.js";
import { memberPlanRows, type SeatPlanRow, type WindowPlanRow } from "./company-plan-rows.js";
import { modelTokenRows, type ModelTokensRow } from "./company-window.js";
import { engagedShare, memberWork, peopleAtWork, workTotals, type MemberWork } from "./company-work.js";
import type { Db } from "./db.js";
import { listGroups, type Group } from "./groups.js";
import type { ScoreAccounts } from "./hosted-teams.js";
import { seatPrices, type SeatPrice } from "./seat-prices.js";
import { COMPANY_BOUNDS, type CompanyBounds } from "./stats-bounds.js";

export type CompanySettings = { scoreAccounts: ScoreAccounts };

/**
 * The whole company view of one team for one date, unfiltered: every part is here, and the route leaves out the parts
 * its asker may not see (each part's type says who receives it). Two parts come in a second form for a view without
 * names: `groupsMerged` for `groups` (small groups added together, no work counts on any row) and `tilesWithoutNames`
 * for `tiles` (no work totals while fewer than three people have work counts in the window). The route sends an asker
 * who is not a name viewer still less of them (`company-view.ts`). `evidenceFor` gives one member's evidence, null for
 * anyone the view does not hold.
 */
export type CompanyModel = {
  scoreVersion: number;
  to: string;
  scoreAccounts: ScoreAccounts;
  tiles: TeamTiles;
  tilesWithoutNames: CompanyTiles;
  stages: StageCounts;
  trend: TrendColumn[];
  groups: GroupRow[];
  groupsMerged: GroupCounts[];
  people: PersonRow[];
  attention: CompanyAttention;
  seats: CompanySeats;
  evidenceFor(memberId: number): MemberEvidence | null;
};

/** Everything the view is built from, each read once. */
type CompanyRows = {
  members: CompanyMember[];
  groups: Group[];
  prices: SeatPrice[];
  /** Six months of member days, for the trend, the scores and the last active days. */
  memberDays: MemberDayRow[];
  workDays: WorkDayRow[];
  modelTokens: ModelTokensRow[];
  windowPlans: WindowPlanRow[];
  seatPlans: SeatPlanRow[];
};

function readCompany(db: Db, teamId: number, to: string, settings: CompanySettings, bounds: CompanyBounds): CompanyRows {
  const window = windowRange(to);
  const sixMonths = trendRange(to);
  const plans = memberPlanRows(db, teamId, { window, month: monthRange(seatMonth(to)) }, bounds);
  return {
    members: companyMembers(db, teamId, sixMonths),
    groups: listGroups(db, teamId),
    prices: seatPrices(db, teamId),
    memberDays: memberDayRows(db, teamId, sixMonths, settings.scoreAccounts, bounds),
    workDays: workDayRows(db, teamId, window, bounds),
    modelTokens: modelTokenRows(db, teamId, window, bounds),
    windowPlans: plans.window,
    seatPlans: plans.month,
  };
}

/** The rows of each member. */
function byMember<Row extends { memberId: number }>(rows: readonly Row[]): Map<number, Row[]> {
  const found = new Map<number, Row[]>();
  for (const row of rows) {
    const ofMember = found.get(row.memberId);
    if (ofMember === undefined) found.set(row.memberId, [row]);
    else ofMember.push(row);
  }
  return found;
}

/** One person's row. It holds no lines of code: those are in the totals and in the person's own evidence only. */
function personRow(member: CompanyMember, found: MemberScore, work: MemberWork | null, rest: Pick<PersonRow, "lastActiveDay" | "plans" | "completeness">): PersonRow {
  const { score } = found;
  return {
    memberId: member.id,
    name: member.name,
    groupId: member.groupId,
    stage: score.stage,
    score: score.score,
    isNew: found.isNew,
    activeDays: score.activeDays,
    engagedDays: work?.engagedDays ?? null,
    fileEdits: work?.fileEdits ?? null,
    sessions: work?.sessions ?? null,
    ...rest,
  };
}

/**
 * Reads team `teamId` and builds its company view for the 28 days ending on `to`, a valid date. Nothing is written
 * and no budget is charged: the route does that. Throws `StatsTooLargeError` when a read returns more than `bounds`
 * allow.
 *
 * A page for a past date holds the people who were there: a member who joined after `to` and has no tokens in its
 * window is in no part of it. The join is a UTC time and `to` a local day, so only a join that was after `to` in
 * every time zone leaves a member out.
 */
export function buildCompany(db: Db, teamId: number, to: string, settings: CompanySettings, bounds: CompanyBounds = COMPANY_BOUNDS): CompanyModel {
  const rows = readCompany(db, teamId, to, settings, bounds);
  const dates = windowDates(to);
  const days = indexByMemberAndDate(rows.memberDays);
  const members = rows.members.filter((member) => wasThere(earliestLocalDayOf(member.joinedAt), days.get(member.id), to, dates));
  const work = indexByMemberAndDate(rows.workDays);
  const scores = memberScores(members, days, dates);
  const scoreOfMember = (member: CompanyMember) => scores.get(member.id)!;
  const works = new Map(members.map((member) => [member.id, memberWork(member, work.get(member.id), dates)]));
  const stages = new Map(members.map((member) => [member.id, scoreOfMember(member).score.stage]));

  const memberGroups = groupMembers(
    rows.groups,
    members.map((member) => ({ groupId: member.groupId, score: scoreOfMember(member).score.score, stage: stages.get(member.id)!, work: works.get(member.id)! })),
  );
  const groups = memberGroups.map(groupRow);
  const lastActive = lastActiveDays(rows.memberDays);
  const plans = memberPlans(rows.windowPlans);
  const accounts = byMember(rows.windowPlans);

  const people = members.map((member) =>
    personRow(member, scoreOfMember(member), works.get(member.id)!, {
      lastActiveDay: lastActive.get(member.id) ?? null,
      plans: plans.get(member.id) ?? [],
      completeness: completenessOf(member, accounts.get(member.id) ?? []),
    }),
  );

  const byId = new Map(members.map((member) => [member.id, member]));
  const tiles = tilesOf({
    scores: [...scores.values()],
    coverage: coverageOf(memberGroups),
    modelTokens: rows.modelTokens,
    engagedShare: engagedShare([...works.values()]),
    work: workTotals([...works.values()]),
  });
  return {
    scoreVersion: SCORE_VERSION,
    to,
    scoreAccounts: settings.scoreAccounts,
    tiles,
    tilesWithoutNames: tilesWithoutNames(tiles, peopleAtWork([...works.values()])),
    stages: { ...countStages(stages.values()), not_connected: sum(groups.map((group) => group.notConnected ?? 0)) },
    trend: trendColumns(members, days, to),
    groups,
    groupsMerged: mergeSmallGroups(memberGroups).map(groupCounts),
    people,
    attention: attentionOf(members, lastActive, to),
    seats: seatsOf(seatMonth(to), rows.seatPlans, rows.prices, stages),
    evidenceFor(memberId) {
      const member = byId.get(memberId);
      return member === undefined ? null : evidenceOf(member, scoreOfMember(member), work.get(memberId), dates);
    },
  };
}
