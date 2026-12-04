import { scoreOf, type CompanyView, type EvidenceDay, type MachineClient, type MemberEvidence, type PersonRow } from "@teamusage/shared";
import { fullView } from "./company.fixture.js";

/** People, evidence and the answers that hold them, as an owner receives them (tests only). */

const person = (over: Partial<PersonRow>): PersonRow => ({
  memberId: 1, name: "Aibek Sadykov", groupId: 1, stage: "daily", score: 83, isNew: false, activeDays: 20, engagedDays: 15, fileEdits: 300, sessions: 40,
  lastActiveDay: "2026-12-03", plans: ["claude:team_premium"], completeness: { lastSyncAt: "2026-12-03T10:00:00.000Z", sentWorkCounts: true, unlabelledShare: 0 }, ...over,
});

export const AIBEK = person({});
export const ZHANNA = person({ memberId: 2, name: "Zhanna Omar", groupId: 2, stage: "regular", score: 61, activeDays: 9, engagedDays: 5, fileEdits: 80, sessions: 12, lastActiveDay: "2026-12-01", plans: ["claude:max_5x"] });
export const ALI = person({
  memberId: 3, name: "Ali", groupId: null, stage: "not_started", score: 5, isNew: true, activeDays: 1, engagedDays: null, fileEdits: null, sessions: null, lastActiveDay: null, plans: [],
  completeness: { lastSyncAt: null, sentWorkCounts: false, unlabelledShare: null },
});
export const PEOPLE: PersonRow[] = [ZHANNA, ALI, AIBEK];
export const CLIENTS: MachineClient[] = [
  { memberId: 1, version: "0.5.0", lastSyncAt: "2026-12-03T10:00:00.000Z" },
  { memberId: 2, version: null, lastSyncAt: "2026-12-02T10:00:00.000Z" },
];

/** The window of the fixture's page: 2026-11-07 to 2026-12-04. */
const dayOf = (i: number): string => new Date(Date.UTC(2026, 10, 7 + i)).toISOString().slice(0, 10);

/** 28 days: the even ones active with 200,000 tokens and the work counts of `work`, the odd ones idle. */
export function days28(work: Partial<EvidenceDay> = {}): EvidenceDay[] {
  return Array.from({ length: 28 }, (_, i) => ({
    date: dayOf(i), scoreTokens: i % 2 === 0 ? 200_000 : 50_000, active: i % 2 === 0, sessions: 2, fileEdits: 3, linesAdded: 10, linesAddedExisting: 4, linesRemoved: 1, ...work,
  }));
}

/** The score of the days by the formula (`scoreOf`; a window that is not 28 days long, as a test may pass, takes the score of `days28`): for `days28`, 43.75 + 20 + 3.01 = 66.76, so 67 and Regular. */
export function evidenceOf(over: Partial<MemberEvidence> = {}): MemberEvidence {
  const days = over.days ?? days28();
  const { version, score, stage, parts } = scoreOf((days.length === 28 ? days : days28()).map((d) => d.scoreTokens));
  return { memberId: 1, version, score, stage, parts, days, ...over };
}

/** What an owner receives when names are shown: the people, the two lists of attention and the clients. */
export const ownerView = (): CompanyView => ({
  ...fullView(), people: PEOPLE, clients: CLIENTS,
  attention: { notSeen7: [{ memberId: 2, lastActiveDay: "2026-12-01", lastSyncAt: "2026-12-02T10:00:00.000Z" }], notSeen30: [{ memberId: 3, lastActiveDay: null, lastSyncAt: null }] },
});

/** The same owner's answer for `names=off`: no people, no clients, the two counts of attention. */
export const ownerNoNames = (): CompanyView => {
  const { people: _p, clients: _c, attention: _a, ...rest } = ownerView();
  return { ...rest, attentionCounts: { notSeen7: 1, notSeen30: 1 } };
};
