import { SCORE_VERSION, type CompanyAttention, type CompanySeats, type CompanyTiles, type GroupRow, type MemberEvidence, type PersonRow, type StageCounts, type TrendColumn } from "@teamusage/shared";
import { workDayRows, type WorkDayRow } from "./activity-rows.js";
import { attentionOf, lastActiveDays } from "./company-attention.js";
import { completenessOf } from "./company-completeness.js";
import { evidenceOf } from "./company-evidence.js";
import { coverageOf, groupMembers, groupRow, mergeSmallGroups } from "./company-groups.js";
import { indexByMemberAndDate, monthRange, sum, windowDates, windowRange } from "./company-math.js";
import { companyMembers, type CompanyMember } from "./company-members.js";
import { memberDayRows, type MemberDayRow } from "./company-rows.js";
import { countStages, memberScores, type MemberScore } from "./company-scores.js";
import { memberPlans, seatMonth, seatsOf } from "./company-seats.js";
import { tilesOf } from "./company-tiles.js";
import { trendColumns, trendRange } from "./company-trend.js";
import { memberPlanRows, modelTokenRows, type MemberPlanRow, type ModelTokensRow } from "./company-window.js";
import { engagedShare, memberWork, workTotals, type MemberWork } from "./company-work.js";
import type { Db } from "./db.js";
import { listGroups, type Group } from "./groups.js";
import type { ScoreAccounts } from "./hosted-teams.js";
import { seatPrices, type SeatPrice } from "./seat-prices.js";
import { COMPANY_BOUNDS, type CompanyBounds } from "./stats-bounds.js";

export type CompanySettings = { scoreAccounts: ScoreAccounts };

/**
 * The whole company view of one team for one date, unfiltered: every part is here, and the route leaves out the parts
 * its asker may not see (each part's type says who receives it). `groups` names every group; `groupsMerged` is the
 * same for an asker who may not see names. `evidenceFor` gives one member's evidence, null for anyone not in the team.
 */
export type CompanyModel = {
  scoreVersion: number;
  to: string;
  scoreAccounts: ScoreAccounts;
  tiles: CompanyTiles;
  stages: StageCounts;
  trend: TrendColumn[];
  groups: GroupRow[];
  groupsMerged: GroupRow[];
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
  windowPlans: MemberPlanRow[];
  seatPlans: MemberPlanRow[];
};

function readCompany(db: Db, teamId: number, to: string, settings: CompanySettings, bounds: CompanyBounds): CompanyRows {
  const window = windowRange(to);
  return {
    members: companyMembers(db, teamId),
    groups: listGroups(db, teamId),
    prices: seatPrices(db, teamId),
    memberDays: memberDayRows(db, teamId, trendRange(to), settings.scoreAccounts, bounds),
    workDays: workDayRows(db, teamId, window, bounds),
    modelTokens: modelTokenRows(db, teamId, window, bounds),
    windowPlans: memberPlanRows(db, teamId, window, bounds),
    seatPlans: memberPlanRows(db, teamId, monthRange(seatMonth(to)), bounds),
  };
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
 * and no budget is charged: the route does that. Throws
 * `StatsTooLargeError` when a read returns more than `bounds` allow.
 */
export function buildCompany(db: Db, teamId: number, to: string, settings: CompanySettings, bounds: CompanyBounds = COMPANY_BOUNDS): CompanyModel {
  const rows = readCompany(db, teamId, to, settings, bounds);
  const { members } = rows;
  const dates = windowDates(to);
  const days = indexByMemberAndDate(rows.memberDays);
  const work = indexByMemberAndDate(rows.workDays);
  const scores = memberScores(members, days, to);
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

  const people = members.map((member) =>
    personRow(member, scoreOfMember(member), works.get(member.id)!, {
      lastActiveDay: lastActive.get(member.id) ?? null,
      plans: plans.get(member.id) ?? [],
      completeness: completenessOf(member, days.get(member.id), dates),
    }),
  );

  const byId = new Map(members.map((member) => [member.id, member]));
  return {
    scoreVersion: SCORE_VERSION,
    to,
    scoreAccounts: settings.scoreAccounts,
    tiles: tilesOf({
      scores: [...scores.values()],
      coverage: coverageOf(memberGroups),
      modelTokens: rows.modelTokens,
      engagedShare: engagedShare(members, scores, work, dates),
      work: workTotals([...works.values()]),
    }),
    stages: { ...countStages(stages.values()), not_connected: sum(groups.map((group) => group.notConnected ?? 0)) },
    trend: trendColumns(members, days, to),
    groups,
    groupsMerged: mergeSmallGroups(memberGroups).map(groupRow),
    people,
    attention: attentionOf(members, lastActive, to),
    seats: seatsOf(seatMonth(to), rows.seatPlans, rows.prices, stages),
    evidenceFor(memberId) {
      const member = byId.get(memberId);
      return member === undefined ? null : evidenceOf(member, scoreOfMember(member), work.get(memberId), dates);
    },
  };
}
