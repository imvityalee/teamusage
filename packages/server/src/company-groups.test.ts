import { expect, test } from "vitest";
import { coverageOf, groupCounts, groupMembers, groupRow, type GroupMember } from "./company-groups.js";
import type { Group } from "./groups.js";

const NONE = { daily: 0, regular: 0, occasional: 0, not_started: 0 };
const group = (id: number, headcount: number | null = null): Group => ({ id, name: `Group ${id}`, headcount, headcountAt: headcount === null ? null : `2026-11-0${id}T10:00:00.000Z` });
const person = (groupId: number | null, score = 0, stage: GroupMember["stage"] = "not_started"): GroupMember & { groupId: number | null } => ({ groupId, score, stage, work: null });
const rows = (groups: Group[], members: ReturnType<typeof person>[]) => groupMembers(groups, members).map(groupRow);

test("a group's row: connected, headcount and its time, stage counts and the median score of its members", () => {
  const [row, other] = rows([group(5, 10), group(6, 4)], [person(5, 70, "daily"), person(5, 11, "occasional"), person(5, 62, "regular"), person(6, 35, "occasional"), person(5, 0)]);
  expect(row).toMatchObject({ groupId: 5, name: "Group 5", merged: false, connected: 4, headcount: 10, headcountAt: "2026-11-05T10:00:00.000Z", notConnected: 6, medianScore: 36.5 });
  expect(row!.stages).toEqual({ daily: 1, regular: 1, occasional: 1, not_started: 1 });
  expect(other).toMatchObject({ groupId: 6, connected: 1, headcount: 4, notConnected: 3, medianScore: 35 });
});

test("the people not connected are never fewer than none, and unknown without a headcount", () => {
  const [full, over, unknown] = rows([group(5, 2), group(6, 1), group(7)], [person(5), person(5), person(6), person(6), person(6), person(7)]);
  expect([full!.notConnected, over!.notConnected, unknown!.notConnected]).toEqual([0, 0, null]);
  expect(unknown).toMatchObject({ headcount: null, headcountAt: null, connected: 1 });
});

test("a group without members keeps its row: nobody connected, no median", () => {
  expect(rows([group(5, 8)], [])).toEqual([expect.objectContaining({ groupId: 5, connected: 0, notConnected: 8, medianScore: null, stages: NONE })]);
});

test("members without a group are the last row, with a null id; there is no such row when every member has a group", () => {
  const withNone = rows([group(5, 3)], [person(null, 62, "regular"), person(5, 70, "daily"), person(null, 8)]);
  expect(withNone.map((row) => [row.groupId, row.name, row.connected])).toEqual([[5, "Group 5", 1], [null, null, 2]]);
  expect(withNone[1]).toMatchObject({ merged: false, headcount: null, notConnected: null, medianScore: 35 });
  expect(rows([group(5, 3)], [person(5)]).map((row) => row.groupId)).toEqual([5]);
});

test("a member whose group the team does not hold is counted without a group", () => {
  expect(rows([group(5)], [person(99)]).map((row) => [row.groupId, row.connected])).toEqual([[5, 0], [null, 1]]);
});

test("a group's work counts are added up from its members who sent them, with how many did; lines are never part of them", () => {
  const sent = { engagedDays: 3, workedDays: 3, fileEdits: 40, linesAdded: 500, linesAddedExisting: 60, linesRemoved: 7, sessions: 8 };
  const [row] = rows([group(5)], [{ ...person(5), work: sent }, { ...person(5), work: { ...sent, engagedDays: 0, fileEdits: 0 } }, person(5)]);
  expect(row!.work).toEqual({ fileEdits: 40, sessions: 16, engagedPeople: 1, medianEngagedDays: 1.5, senders: 2 });
});

test("the row for an asker without names is the group's row without any work counts: the field is not there", () => {
  const sent = { engagedDays: 3, workedDays: 3, fileEdits: 40, linesAdded: 500, linesAddedExisting: 60, linesRemoved: 7, sessions: 8 };
  const [members] = groupMembers([group(5, 9)], [{ ...person(5, 70, "daily"), work: sent }, person(5)]);
  const { work, ...counts } = groupRow(members!);
  expect(work.senders).toBe(1);
  expect(groupCounts(members!)).toEqual(counts);
  expect(Object.keys(groupCounts(members!)).sort()).toEqual(["connected", "groupId", "headcount", "headcountAt", "medianScore", "merged", "name", "notConnected", "stages"]);
});

test("coverage is the connected people over the headcounts' sum; a group nobody joined yet counts with its headcount", () => {
  const groups = [group(5, 4), group(6, 6), group(7, 10)];
  expect(coverageOf(groupMembers(groups, [person(5), person(5), person(6)]))).toBe(3 / 20);
});

test("no coverage when a group with members has no headcount, or a member has no group, or no headcount is known", () => {
  const coverage = (groups: Group[], members: ReturnType<typeof person>[]) => coverageOf(groupMembers(groups, members));
  expect(coverage([group(5, 4), group(6)], [person(5), person(6)])).toBeNull();
  expect(coverage([group(5, 4)], [person(5), person(null)])).toBeNull();
  expect(coverage([group(5, 4), group(6)], [person(5)])).toBe(1 / 4);
  expect(coverage([group(5)], [])).toBeNull();
  expect(coverage([], [])).toBeNull();
});
