import { addDays, SCORE_VERSION, type UsageRecord } from "@teamusage/shared";
import { expect, test } from "vitest";
import { ACTIVE, TO } from "./company-builders.fixture.js";
import { datesOf } from "./company-math.js";
import { buildCompany } from "./company-model.js";
import { trendRange } from "./company-trend.js";
import { addMachine, addWork, statementsOn, twoTeams, usage, WORK, type Person } from "./company.fixture.js";
import { openDb, type Db } from "./db.js";
import { addGroup, setMemberGroup } from "./groups.js";
import { replaceSeatPrices } from "./seat-prices.js";
import { StatsTooLargeError } from "./stats-bounds.js";
import { forTeam } from "./team-data.js";
import { createTeam } from "./teams.js";

const NONE = { daily: 0, regular: 0, occasional: 0, not_started: 0 };
const SYNCED = "2026-12-03T18:00:00.000Z";
const CACHE_READ = 7;
/** A day of the six months read that the window does not hold. */
const BEFORE_WINDOW = "2026-10-10";
const ACME = { kind: "team", org: "Acme", plan: "team_premium" } as const;
/** `count` active days in a row ending on `to`, each with a few cache reads the score does not count. */
const activeUsage = (count: number, to: string, over: Parameters<typeof usage>[1] = {}): UsageRecord[] =>
  Array.from({ length: count }, (_, i) => usage(addDays(to, -i), { counts: { input: ACTIVE, output: 0, cacheCreate: 0, cacheRead: CACHE_READ }, ...over }));
const store = (db: Db, team: number, who: Person, records: UsageRecord[]) => forTeam(db, team, { clock: () => SYNCED }).upsertUsage(who, records);

/**
 * Team B, the one built: Bea (daily now, eight active days at the end of October, in the group Design of five, a
 * company seat, work counts on the last day and on one day before the window) and Bob (two active days without an
 * account, a personal plan used once in November before the window, no work counts). Team A holds larger numbers on
 * the same days, a group, work counts and a price, all to be left out.
 */
function world() {
  const teams = twoTeams();
  const { db, A, B, ann, abe, bea, bob } = teams;
  store(db, B, bea, [...activeUsage(22, TO, { account: ACME }), ...activeUsage(8, "2026-10-31", { account: ACME })]);
  store(db, B, bob, [...activeUsage(2, TO), ...activeUsage(1, "2026-11-02", { model: "sonnet", account: { kind: "personal", plan: "max_5x" } })]);
  addWork(db, B, bea, TO);
  addWork(db, B, bea, BEFORE_WINDOW, { edits: 5555 });
  const design = addGroup(db, B, { name: "Design", headcount: 5 }).id;
  setMemberGroup(db, B, bea.memberId, design);
  replaceSeatPrices(db, B, [{ planKey: "claude:team_premium", usdMonth: 125 }]);

  store(db, A, ann, activeUsage(28, TO, { account: ACME, counts: { input: 9 * ACTIVE, output: 0, cacheCreate: 0, cacheRead: 0 } }));
  store(db, A, abe, activeUsage(40, TO, { model: "haiku" }));
  addWork(db, A, ann, TO, { edits: 7777 });
  setMemberGroup(db, A, ann.memberId, addGroup(db, A, { name: "Theirs", headcount: 99 }).id);
  replaceSeatPrices(db, A, [{ planKey: "claude:team_premium", usdMonth: 999 }, { planKey: "claude:max_5x", usdMonth: 888 }]);
  return { ...teams, design };
}
const build = (db: Db, team: number, to = TO) => buildCompany(db, team, to, { scoreAccounts: "all" });

test("the second team's view holds its own people only: tiles, stages and the trend", () => {
  const { db, B } = world();
  const company = build(db, B);
  expect(company).toMatchObject({ scoreVersion: SCORE_VERSION, to: TO, scoreAccounts: "all" });
  expect(company.stages).toEqual({ daily: 1, regular: 0, occasional: 1, not_started: 0, not_connected: 4 });
  expect(company.tiles).toEqual({
    connected: 2,
    coverage: null,
    activePeople: 2,
    medianScore: 40.5,
    tokens: 24 * (ACTIVE + CACHE_READ),
    tokensByAgent: [{ agent: "claude", tokens: 24 * (ACTIVE + CACHE_READ) }],
    modelMix: [{ agent: "claude", model: "opus", tokens: 24 * (ACTIVE + CACHE_READ), share: 1 }],
    engagedShare: 1,
    work: { fileEdits: WORK.edits, linesAdded: WORK.added, linesAddedExisting: WORK.existing, linesRemoved: WORK.removed, sessions: WORK.sessions, engagedPeople: 1, medianEngagedDays: 1, senders: 1 },
  });
  expect(company.trend.map((column) => column.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  expect(company.trend.slice(3).map((column) => column.stages)).toEqual([
    { ...NONE, occasional: 1, not_started: 1 },
    { ...NONE, regular: 1, not_started: 1 },
    { ...NONE, daily: 1, occasional: 1 },
  ]);
});

test("the second team's groups, with names and with the small ones added together", () => {
  const { db, B, design } = world();
  const company = build(db, B);
  expect(company.groups.map((row) => [row.groupId, row.name, row.merged, row.connected, row.headcount, row.notConnected, row.medianScore])).toEqual([
    [design, "Design", false, 1, 5, 4, 70],
    [null, null, false, 1, null, null, 11],
  ]);
  expect(company.groups.map((row) => row.work)).toEqual([
    { fileEdits: WORK.edits, sessions: WORK.sessions, engagedPeople: 1, medianEngagedDays: 1, senders: 1 },
    { fileEdits: 0, sessions: 0, engagedPeople: 0, medianEngagedDays: null, senders: 0 },
  ]);
  expect(company.groupsMerged.map((row) => [row.groupId, row.merged, row.connected, row.medianScore])).toEqual([[null, true, 2, 40.5]]);
  expect(company.groupsMerged[0]).not.toHaveProperty("work");
});

test("the second team's people, each with the plans of the window and what is known of their data", () => {
  const { db, B, bea, bob, design } = world();
  expect(build(db, B).people).toEqual([
    {
      memberId: bea.memberId,
      name: "Bea",
      groupId: design,
      stage: "daily",
      score: 70,
      isNew: false,
      activeDays: 22,
      engagedDays: 1,
      fileEdits: WORK.edits,
      sessions: WORK.sessions,
      lastActiveDay: TO,
      plans: ["claude:team_premium"],
      completeness: { lastSyncAt: SYNCED, sentWorkCounts: true, unlabelledShare: 0 },
    },
    {
      memberId: bob.memberId,
      name: "Bob",
      groupId: null,
      stage: "occasional",
      score: 11,
      isNew: false,
      activeDays: 2,
      engagedDays: null,
      fileEdits: null,
      sessions: null,
      lastActiveDay: TO,
      plans: [],
      completeness: { lastSyncAt: SYNCED, sentWorkCounts: false, unlabelledShare: 1 },
    },
  ]);
});

test("the second team's seats are November's, at its own prices; nobody needs attention", () => {
  const { db, B } = world();
  const company = build(db, B);
  expect(company.seats).toEqual({
    month: "2026-11",
    plans: [
      { planKey: "claude:max_5x", seats: 1, priceSet: false, usdMonth: null, seatCost: null, apiCost: 0.5, stages: { ...NONE, occasional: 1 } },
      { planKey: "claude:team_premium", seats: 1, priceSet: true, usdMonth: 125, seatCost: 125, apiCost: 19 * 0.5, stages: { ...NONE, daily: 1 } },
    ],
    unlabelled: null,
  });
  expect(company.attention).toEqual({ notSeen7: [], notSeen30: [] });
});

test("evidence is given for a member of the team built, and for nobody else", () => {
  const { db, B, ann, bea, bob } = world();
  const company = build(db, B);
  expect(company.evidenceFor(bea.memberId)).toMatchObject({ memberId: bea.memberId, score: 70, stage: "daily", version: SCORE_VERSION });
  expect(company.evidenceFor(bea.memberId)!.days[27]).toEqual({ date: TO, scoreTokens: ACTIVE, active: true, sessions: WORK.sessions, fileEdits: WORK.edits, linesAdded: WORK.added, linesAddedExisting: WORK.existing, linesRemoved: WORK.removed });
  expect(company.evidenceFor(bob.memberId)!.days[27]).toMatchObject({ scoreTokens: ACTIVE, active: true, sessions: null, linesAdded: null });
  expect(company.evidenceFor(ann.memberId)).toBeNull();
  expect(company.evidenceFor(999)).toBeNull();
});

test("a later date moves every part: the people who stopped need attention", () => {
  const { db, B, bea, bob } = world();
  const company = build(db, B, addDays(TO, 8));
  expect(company.attention.notSeen7.map((entry) => [entry.memberId, entry.lastActiveDay, entry.lastSyncAt])).toEqual([[bea.memberId, TO, SYNCED], [bob.memberId, TO, SYNCED]]);
  expect(company.people.map((person) => person.activeDays)).toEqual([20, 2]);
  expect(company.tiles.work.fileEdits).toBe(WORK.edits);
});

test("counting company accounts only, usage without an account counts for nothing, and the unlabelled share still shows it", () => {
  const { db, B, bea, bob, design } = world();
  store(db, B, bea, activeUsage(22, TO, { model: "sonnet" }));
  setMemberGroup(db, B, bob.memberId, design);
  const company = buildCompany(db, B, TO, { scoreAccounts: "company" });
  expect(company.scoreAccounts).toBe("company");
  expect(company.people.map((person) => [person.memberId, person.stage, person.score, person.completeness.unlabelledShare])).toEqual([
    [bea.memberId, "daily", 70, 1 / 2],
    [bob.memberId, "not_started", 0, 1],
  ]);
  expect(company.tiles).toMatchObject({ activePeople: 1, tokens: 46 * (ACTIVE + CACHE_READ), coverage: 2 / 5 });
  expect(company.stages).toEqual({ ...NONE, daily: 1, not_started: 1, not_connected: 3 });
  expect(company.evidenceFor(bob.memberId)!.days[27]).toMatchObject({ scoreTokens: 0, active: false });
  expect(build(db, B).people.map((person) => person.completeness.unlabelledShare)).toEqual([1 / 2, 1]);
});

test("a team of one member", () => {
  const db = openDb(":memory:");
  createTeam(db, "First");
  const team = createTeam(db, "Solo");
  const sol = addMachine(db, team, "Sol", 21);
  store(db, team, sol, activeUsage(15, TO));
  const company = build(db, team);
  expect(company.tiles).toMatchObject({ connected: 1, activePeople: 1, medianScore: 62, coverage: null, engagedShare: null });
  expect(company.stages).toEqual({ ...NONE, regular: 1, not_connected: 0 });
  expect(company.groups.map((row) => [row.groupId, row.merged, row.connected])).toEqual([[null, false, 1]]);
  expect(company.groupsMerged).toEqual(company.groups.map(({ work: _work, ...counts }) => counts));
  expect(company.people).toHaveLength(1);
});

test("an empty team", () => {
  const db = openDb(":memory:");
  createTeam(db, "First");
  const company = build(db, createTeam(db, "Empty"));
  expect(company.tiles).toMatchObject({ connected: 0, coverage: null, activePeople: 0, medianScore: null, tokens: 0, modelMix: [], engagedShare: null });
  expect(company.stages).toEqual({ ...NONE, not_connected: 0 });
  expect(company.trend.map((column) => column.stages)).toEqual(Array.from({ length: 6 }, () => NONE));
  expect([company.groups, company.groupsMerged, company.people]).toEqual([[], [], []]);
  expect(company.attention).toEqual({ notSeen7: [], notSeen30: [] });
  expect(company.seats).toEqual({ month: "2026-11", plans: [], unlabelled: null });
  expect(company.evidenceFor(1)).toBeNull();
});

test("a team one day old: its member is new, not started, in the current column only, and needs no attention", () => {
  const db = openDb(":memory:");
  createTeam(db, "First");
  const team = createTeam(db, "Young");
  const { memberId } = forTeam(db, team, { clock: () => `${addDays(TO, -1)}T10:00:00.000Z` }).registerMachine({ name: "Nia", email: "nia@example.com", machineId: "f".repeat(32), machineLabel: "laptop" });
  const company = build(db, team);
  expect(company.people).toEqual([expect.objectContaining({ memberId, isNew: true, stage: "not_started", score: 0, lastActiveDay: null, engagedDays: null })]);
  expect(company.people[0]!.completeness).toEqual({ lastSyncAt: null, sentWorkCounts: false, unlabelledShare: null });
  expect(company.trend.map((column) => column.stages.not_started)).toEqual([0, 0, 0, 0, 0, 1]);
  expect(company.attention).toEqual({ notSeen7: [], notSeen30: [] });
});

test("each read keeps to the bound given for it: one row more than a bound stops the build", () => {
  const { db, B } = world();
  // What the world holds: 33 member days in six months, one day of work in the window, 24 groups of the window's
  // tokens, and three accounts between the first of November and the window's last day.
  const enough = { memberDays: 33, workDays: 1, windowGroups: 24, memberPlans: 3 };
  expect(buildCompany(db, B, TO, { scoreAccounts: "all" }, enough).tiles.connected).toBe(2);
  for (const bound of ["memberDays", "workDays", "windowGroups", "memberPlans"] as const) {
    expect(() => buildCompany(db, B, TO, { scoreAccounts: "all" }, { ...enough, [bound]: enough[bound] - 1 }), bound).toThrow(StatsTooLargeError);
  }
});

test("each read runs once: the six months of member days a day at a time, the window's tokens, the plans of the window and the month together, the work counts", () => {
  const read = (db: Db, team: number) => void build(db, team);
  const usageReads = statementsOn("usage", read);
  const dayReads = usageReads.filter(({ sql }) => /u\.date = '/.test(sql));
  expect(dayReads.map(({ sql }) => /u\.date = '([\d-]+)'/.exec(sql)![1])).toEqual(datesOf(trendRange(TO)));
  expect(usageReads).toHaveLength(dayReads.length + 2);
  const activityReads = statementsOn("activity", read);
  expect(activityReads.filter(({ sql }) => !/from members\b/.test(sql))).toHaveLength(1);
  expect(activityReads.filter(({ sql }) => /from members\b/.test(sql))).toHaveLength(1);
  for (const { sql } of activityReads) expect(sql).toMatch(/a\.date between '[\d-]+' and '[\d-]+'/);
});

test("a page for a past date leaves out the people who joined after it and have no usage in its window", () => {
  const { db, B } = world();
  const PAST = "2026-11-10";
  const join = (name: string, n: number, at: string): Person => {
    const machineId = n.toString(16).padStart(32, "0");
    const { memberId } = forTeam(db, B, { clock: () => at }).registerMachine({ name, email: `${name.toLowerCase()}@example.com`, machineId, machineLabel: "laptop" });
    return { memberId, machineId };
  };
  // Kim's first sync brought usage from the window; Lee joined when it could still be the 10th where Lee is.
  const kim = join("Kim", 41, "2026-12-02T10:00:00.000Z");
  store(db, B, kim, [usage("2026-11-08")]);
  join("Lee", 42, "2026-11-11T05:00:00.000Z");
  const moe = join("Moe", 43, "2026-11-12T00:30:00.000Z");
  const nia = join("Nia", 44, "2026-12-02T10:00:00.000Z");
  // Nia's usage lies beside the page's window on both sides: after its date, and in the six months read before it.
  store(db, B, nia, [usage("2026-11-11"), usage("2026-09-01")]);

  const company = build(db, B, PAST);
  const counted = (stages: Record<string, number>) => Object.values(stages).reduce((a, b) => a + b);
  expect(company.people.map((person) => person.name)).toEqual(["Bea", "Bob", "Kim", "Lee"]);
  expect(company.tiles.connected).toBe(4);
  expect(counted(company.stages)).toBe(4 + 4);
  expect(counted(company.trend[5]!.stages)).toBe(4);
  expect(company.groups.map((row) => row.connected)).toEqual([1, 3]);
  expect(company.groupsMerged.map((row) => row.connected)).toEqual([4]);
  const listed = [...company.attention.notSeen7, ...company.attention.notSeen30].map((entry) => entry.memberId);
  for (const late of [moe, nia]) {
    expect(company.evidenceFor(late.memberId)).toBeNull();
    expect(listed).not.toContain(late.memberId);
  }
  expect(company.evidenceFor(kim.memberId)).not.toBeNull();
  expect(build(db, B).people.map((person) => person.name)).toEqual(["Bea", "Bob", "Kim", "Lee", "Moe", "Nia"]);
});
