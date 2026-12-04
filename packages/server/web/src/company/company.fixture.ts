import type { CompanyTiles, CompanyView, GroupCounts, GroupRow, MemberEvidence, MemberStageCounts, TrendColumn } from "@teamusage/shared";

/** Answers of `GET /api/company` as each kind of asker receives them (tests only). */

export const TO = "2026-12-04";

export const stagesOf = (daily = 0, regular = 0, occasional = 0, notStarted = 0): MemberStageCounts => ({ daily, regular, occasional, not_started: notStarted });

const evidence: MemberEvidence = {
  memberId: 4,
  version: 1,
  score: 83,
  stage: "daily",
  parts: { regularity: 50, consistency: 20, depth: 13 },
  days: [],
};

export const ME: NonNullable<CompanyView["me"]> = { score: 83, stage: "daily", isNew: false, evidence };

export const TILES: CompanyTiles = {
  connected: 18,
  coverage: 0.75,
  activePeople: 14,
  medianScore: 61,
  tokens: 4_031_300_000,
  tokensByAgent: [
    { agent: "claude", tokens: 3_500_000_000 },
    { agent: "codex", tokens: 531_300_000 },
  ],
  modelMix: [
    { agent: "claude", model: "opus", tokens: 2_000_000_000, share: 0.5 },
    { agent: "claude", model: "sonnet", tokens: 1_000_000_000, share: 0.25 },
    { agent: "codex", model: "gpt", tokens: 500_000_000, share: 0.125 },
    { agent: "codex", model: "mini", tokens: 531_300_000, share: 0.125 },
  ],
  engagedShare: 0.62,
  work: { fileEdits: 900, sessions: 400, engagedPeople: 9, medianEngagedDays: 12, senders: 12, linesAdded: 120_000, linesAddedExisting: 30_000, linesRemoved: 8_000 },
};

const column = (month: string, to: string, stages: MemberStageCounts): TrendColumn => ({ month, to, stages });
export const TREND: TrendColumn[] = [
  column("2026-07", "2026-07-31", stagesOf(1, 2, 3, 1)),
  column("2026-08", "2026-08-31", stagesOf(2, 2, 3, 1)),
  column("2026-09", "2026-09-30", stagesOf(3, 3, 2, 1)),
  column("2026-10", "2026-10-31", stagesOf(4, 4, 2, 1)),
  column("2026-11", "2026-11-30", stagesOf(6, 5, 3, 1)),
  column("2026-12", TO, stagesOf(9, 6, 3, 0)),
];

const counts = (over: Partial<GroupCounts>): GroupCounts => ({
  groupId: 1, name: "Mobile", merged: false, connected: 9, headcount: 12, headcountAt: "2026-11-20T09:00:00.000Z", notConnected: 3,
  stages: stagesOf(4, 3, 2, 0), medianScore: 70, ...over,
});
export const GROUP_COUNTS: GroupCounts[] = [counts({}), counts({ groupId: 2, name: "Backend", connected: 9, headcount: null, headcountAt: null, notConnected: null, medianScore: null })];
export const GROUP_ROWS: GroupRow[] = GROUP_COUNTS.map((g) => ({ ...g, work: { fileEdits: 1, sessions: 1, engagedPeople: 1, medianEngagedDays: 1, senders: 1 } }));

/** The five counts of the stage bar: the people a headcount implies who are not members are the last. */
export const STAGES = { daily: 9, regular: 6, occasional: 3, not_started: 0, not_connected: 6 };

const base: CompanyView = { scoreVersion: 1, to: TO, scoreAccounts: "company" };

/** What an owner, admin or viewer receives. */
export const fullView = (): CompanyView => ({
  ...base, tiles: TILES, stages: STAGES, trend: TREND, groups: GROUP_ROWS, people: [], attention: { notSeen7: [], notSeen30: [] }, clients: [],
  seats: {
    month: "2026-11",
    plans: [
      { planKey: "claude:team_premium", seats: 3, priceSet: true, usdMonth: 150, seatCost: 450, apiCost: 1200, stages: stagesOf(1, 1, 1, 0) },
      { planKey: "claude:max_5x", seats: 2, priceSet: false, usdMonth: null, seatCost: null, apiCost: 300, stages: stagesOf(1, 1, 0, 0) },
    ],
    unlabelled: { people: 1, apiCost: 100, stages: stagesOf(0, 1, 0, 0) },
  },
});

/** A member of a team that shows its numbers but not its names: no work counts of fewer than three people, merged groups, no seats. */
export const nameless = (): CompanyView => ({
  ...base, me: ME, tiles: { ...TILES, work: null, engagedShare: null }, stages: STAGES, trend: TREND, groups: GROUP_COUNTS.slice(0, 1).map((g) => ({ ...g, merged: true, groupId: null, name: null })),
});

/** A member of a team that limits its dashboard to admins. */
export const onlyMe = (): CompanyView => ({ ...base, me: ME });

/** A team with no member and no group. */
export const emptyView = (): CompanyView => ({
  ...base,
  tiles: { ...TILES, connected: 0, coverage: null, activePeople: 0, medianScore: null, tokens: 0, tokensByAgent: [], modelMix: [], engagedShare: null, work: null },
  stages: { daily: 0, regular: 0, occasional: 0, not_started: 0, not_connected: 0 },
  trend: TREND.map((c) => ({ ...c, stages: stagesOf() })),
  groups: [],
});
