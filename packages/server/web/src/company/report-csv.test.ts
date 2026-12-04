import type { CompanyView } from "@teamusage/shared";
import { describe, expect, test } from "vitest";
import { GROUP_COUNTS, GROUP_ROWS, stagesOf, TO } from "./company.fixture.js";
import { CLIENTS, PEOPLE, ZHANNA, AIBEK } from "./people.fixture.js";
import { reportCsv } from "./report-csv.js";

/** A small answer for a name viewer: two people, one named like a formula and one with a quote, a comma and Cyrillic. */
const view = (): CompanyView => ({
  scoreVersion: 1,
  to: TO,
  scoreAccounts: "company",
  tiles: {
    connected: 2, coverage: null, activePeople: 2, medianScore: 60, tokens: 1000, tokensByAgent: [], modelMix: [], engagedShare: null, work: null,
  },
  stages: { daily: 1, regular: 1, occasional: 0, not_started: 0, not_connected: 0 },
  groups: GROUP_ROWS.slice(0, 1),
  people: [{ ...AIBEK, name: "=cmd|' /C calc'!A0" }, { ...ZHANNA, name: 'Ann "Bo", Иванова', groupId: null, isNew: true, engagedDays: null, fileEdits: null, sessions: null, lastActiveDay: null, completeness: { lastSyncAt: null, sentWorkCounts: false, unlabelledShare: null } }],
  clients: CLIENTS,
});

const RULES = [
  '"An active day is a day with at least 100,000 tokens: input, output and cache writes. Cache reads are not counted."',
  '"Regularity: 50 × (active days ÷ 16), at most 50 points."',
  "Consistency: 5 points for each of the 4 blocks of 7 days that holds an active day.",
  '"Depth: 10 points for each tenfold that the median active day is above 100,000 tokens, at most 30 points."',
  "Not started: fewer than 2 active days.",
  '"Daily: at least 15 active days, with an active day in every block."',
  '"Regular: at least 8 active days, with an active day in at least 3 blocks."',
  "Occasional: everyone else.",
  "People who joined less than 28 days ago are marked “New”: their window holds days from before they joined.",
  "An engaged day is a day with at least one applied file edit.",
  "Lines in applied edits are the lines Claude Code wrote in edits that were applied; later deletions are not followed. The lines in existing files leave out new files.",
  '"A session is one conversation with Claude Code. Clearing the context starts a new one, so one person\'s long chat and another\'s eight short ones can be the same work. The number is here to compare with Claude\'s own dashboard; it is not part of the score and is never used to compare people."',
  '"Gaps make the figures too low, never too high."',
];

const HEAD = ["Company view report", "Team,Acme Engineering", "Last day of the window,2026-12-04", "Formula version,1", "Accounts counted,Counting company accounts only", "", "Rules"];
const SUMMARY = ["", "Summary", "Daily,1", "Regular,1", "Occasional,0", "Not started,0", "Not connected,0", "People connected,2", "People with an active day,2", "Median score,60", "Tokens in 28 days,1000"];
const GROUPS = ["", "Groups", "Group,People connected,Headcount,Daily,Regular,Occasional,Not started,Not connected,Median score", "Mobile,9,12,4,3,2,0,3,70"];
const PEOPLE_ROWS = [
  "",
  "People",
  "Name,Group,Plans,Stage,Score,New,Active days,Engaged days,File edits,Sessions,Last active,Last sync,Work counts sent,Plugin version,Tokens without an account (%)",
  "'=cmd|' /C calc'!A0,Mobile,Claude Team Premium,Daily,83,,20,15,300,40,2026-12-03,2026-12-03T10:00:00.000Z,Yes,0.5.0,0",
  '"Ann ""Bo"", Иванова",,Claude Max 5x,Regular,61,New,9,,,,,,No,,',
];
const file = (...lines: string[][]): string => "﻿" + lines.flat().join("\r\n") + "\r\n";

describe("the report of a name viewer, byte for byte", () => {
  test("the rules, the summary, the groups and the people rows, with a formula-like name made harmless and a quoted one escaped", () => {
    expect(reportCsv("en", "Acme Engineering", view())).toBe(file(HEAD, RULES, SUMMARY, GROUPS, PEOPLE_ROWS));
  });

  test("the same file in Russian: the labels and the rules in Russian, the names as they are", () => {
    const text = reportCsv("ru", "Acme Engineering", view());
    expect(text.split("\r\n").slice(0, 7)).toEqual(["﻿Отчёт по компании", "Команда,Acme Engineering", "Последний день окна,2026-12-04", "Версия формулы,1", "Какие аккаунты учитываются,Учитываются только корпоративные аккаунты", "", "Правила"]);
    expect(text).toContain("Сессия — один разговор с Claude Code.");
    expect(text).toContain("Ежедневно,1");
    expect(text).toContain('"Ann ""Bo"", Иванова"');
  });
});

describe("the report of someone who sees no names", () => {
  test("has no people rows and no name of a person, only the summary", () => {
    const { people: _p, clients: _c, ...rest } = view();
    const text = reportCsv("en", "Acme Engineering", rest);
    expect(text).toBe(file(HEAD, RULES, SUMMARY, GROUPS));
    expect(text).not.toMatch(/Ann|calc|People\r\n/);
  });

  test("a merged group has its own label and a group without a headcount leaves the cells empty", () => {
    const groups = [{ ...GROUP_COUNTS[1]!, groupId: null, name: null, merged: true }, { ...GROUP_COUNTS[1]!, groupId: null, name: null, stages: stagesOf(1, 0, 0, 0) }];
    const { people: _p, ...noPeople } = view();
    const lines = reportCsv("en", "T", { ...noPeople, groups }).split("\r\n");
    expect(lines).toContain("Small groups together,9,,4,3,2,0,,");
    expect(lines).toContain("No group,9,,1,0,0,0,,");
  });
});

test("the people the answer holds are the rows, in the answer's order, one each", () => {
  const lines = reportCsv("en", "T", { ...view(), people: PEOPLE }).split("\r\n");
  expect(lines.filter((line) => /^(Aibek|Ali|Zhanna)/.test(line)).map((line) => line.split(",")[0])).toEqual(["Zhanna Omar", "Ali", "Aibek Sadykov"]);
});

test("a tile the answer does not hold is not written, and the percentages are whole numbers", () => {
  const tiles = { ...view().tiles!, coverage: 0.746, engagedShare: 0.62, medianScore: null };
  const lines = reportCsv("en", "T", { ...view(), tiles }).split("\r\n");
  expect(lines).toContain("Coverage (%),75");
  expect(lines).toContain("Engaged-day share (%),62");
  expect(lines.some((line) => line.startsWith("Median score"))).toBe(false);
});

test("an answer with no tiles and no stages gives the rules without a summary", () => {
  const text = reportCsv("en", "T", { scoreVersion: 1, to: TO, scoreAccounts: "all" });
  expect(text).toContain("Counting every account");
  expect(text).not.toContain("Summary");
});
