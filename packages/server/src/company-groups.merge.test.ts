import { expect, test } from "vitest";
import { groupCounts, groupMembers, mergeSmallGroups, MIN_PEOPLE_DESCRIBED, type GroupMember } from "./company-groups.js";
import type { Group } from "./groups.js";

const group = (id: number, headcount: number | null = null): Group => ({ id, name: `Group ${id}`, headcount, headcountAt: headcount === null ? null : `2026-11-0${id}T10:00:00.000Z` });
type Member = GroupMember & { groupId: number | null };
const people = (groupId: number | null, ...scores: number[]): Member[] => scores.map((score) => ({ groupId, score, stage: score >= 60 ? "daily" : "not_started", work: null }));
/** Each row after the merge as `[group id, merged, connected, median score]`. */
const merged = (groups: Group[], members: Member[], min?: number) =>
  mergeSmallGroups(groupMembers(groups, members), min).map(groupCounts).map((row) => [row.groupId, row.merged, row.connected, row.medianScore]);

test("the fewest people a number may describe for a person without names is three", () => expect(MIN_PEOPLE_DESCRIBED).toBe(3));

test("groups of fewer than three are added together into one row, counted again from their members", () => {
  const rows = merged([group(5), group(6), group(7)], [...people(5, 10, 20, 30), ...people(6, 0, 100), ...people(7, 90), ...people(null, 1, 2, 3)]);
  // The medians of the two small groups are 50 and 90; the median of their three members is 90.
  expect(rows).toEqual([[5, false, 3, 20], [null, false, 3, 2], [null, true, 3, 90]]);
});

test("the merged row has no name and the stages of its members; no row of the merge carries work counts", () => {
  const work = { engagedDays: 2, workedDays: 2, fileEdits: 10, linesAdded: 1, linesAddedExisting: 1, linesRemoved: 1, sessions: 4 };
  const members = [...people(5, 10, 20, 30), ...people(6, 0, 100), ...people(7, 90)].map((m) => ({ ...m, work }));
  const rows = mergeSmallGroups(groupMembers([group(5), group(6), group(7)], members)).map(groupCounts);
  expect(rows[1]).toMatchObject({ groupId: null, name: null, merged: true, connected: 3, stages: { daily: 2, regular: 0, occasional: 0, not_started: 1 } });
  for (const row of rows) expect(row).not.toHaveProperty("work");
});

test("a group of exactly three is not small; the number can be chosen", () => {
  const members = [...people(5, 10, 20, 30), ...people(6, 40, 50, 60), ...people(7, 1, 2, 3, 4), ...people(8, 5, 6, 7, 8)];
  expect(merged([group(5), group(6), group(7), group(8)], members).map(([id, isMerged]) => [id, isMerged])).toEqual([[5, false], [6, false], [7, false], [8, false]]);
  expect(merged([group(5), group(6), group(7), group(8)], members, 4)).toEqual([[7, false, 4, 2.5], [8, false, 4, 6.5], [null, true, 6, 35]]);
});

test("one small group alone is merged with the members without a group, so that it cannot be told apart", () => {
  const rows = merged([group(5), group(6)], [...people(5, 10, 20, 30), ...people(6, 100), ...people(null, 1, 2, 3)]);
  expect(rows).toEqual([[5, false, 3, 20], [null, true, 4, 2.5]]);
});

test("a small row of members without a group joins the small groups", () => {
  const rows = merged([group(5), group(6), group(7)], [...people(5, 10, 20, 30), ...people(6, 100), ...people(7, 90), ...people(null, 80)]);
  expect(rows).toEqual([[5, false, 3, 20], [null, true, 3, 90]]);
});

test("a merged row that is still under three takes the smallest other group in", () => {
  const groups = [group(5), group(6), group(7), group(8)];
  const twoOnes = merged(groups, [...people(5, 10, 20, 30, 40), ...people(6, 50, 60, 70), ...people(7, 100), ...people(8, 90)]);
  expect(twoOnes).toEqual([[5, false, 4, 25], [null, true, 5, 70]]);
  const oneAlone = merged(groups.slice(0, 3), [...people(5, 10, 20, 30, 40), ...people(6, 50, 60, 70), ...people(7, 100)]);
  expect(oneAlone).toEqual([[5, false, 4, 25], [null, true, 4, 65]]);
  const noGroupAlone = merged(groups.slice(0, 2), [...people(5, 10, 20, 30, 40), ...people(6, 50, 60, 70), ...people(null, 100, 0)]);
  expect(noGroupAlone).toEqual([[5, false, 4, 25], [null, true, 5, 60]]);
});

test("a team smaller than three keeps its rows: there is nothing to merge them with", () => {
  expect(merged([group(5)], people(5, 10, 20))).toEqual([[5, false, 2, 15]]);
  expect(merged([], people(null, 10))).toEqual([[null, false, 1, 10]]);
  expect(merged([group(5), group(6)], [...people(5, 10), ...people(6, 30)])).toEqual([[null, true, 2, 20]]);
  expect(merged([], [])).toEqual([]);
});

test("a group nobody joined describes no one and stays as it is", () => {
  const rows = mergeSmallGroups(groupMembers([group(5, 9), group(6), group(7)], [...people(6, 1), ...people(7, 2, 3)])).map(groupCounts);
  expect(rows.map((row) => [row.groupId, row.merged, row.connected, row.notConnected])).toEqual([[5, false, 0, 9], [null, true, 3, null]]);
});

test("the merged row's headcount is its groups' headcounts added, with the latest of their times, and unknown when one is", () => {
  const members = [...people(5, 1, 2), ...people(6, 3), ...people(7, 4, 5, 6)];
  const known = mergeSmallGroups(groupMembers([group(5, 4), group(6, 3), group(7, 3)], members)).map(groupCounts)[1]!;
  expect(known).toMatchObject({ merged: true, connected: 3, headcount: 7, headcountAt: "2026-11-06T10:00:00.000Z", notConnected: 4 });
  const unknown = mergeSmallGroups(groupMembers([group(5, 4), group(6), group(7, 3)], members)).map(groupCounts)[1]!;
  expect(unknown).toMatchObject({ merged: true, headcount: null, headcountAt: null, notConnected: null });
  const withNoGroup = mergeSmallGroups(groupMembers([group(5, 4), group(7, 3)], [...members.filter((m) => m.groupId !== 6), ...people(null, 9, 9, 9)])).map(groupCounts)[1]!;
  expect(withNoGroup).toMatchObject({ merged: true, connected: 5, headcount: null });
});

test("with no small row the groups come back as they are", () => {
  const groups = groupMembers([group(5), group(6)], [...people(5, 1, 2, 3), ...people(6, 4, 5, 6), ...people(null, 7, 8, 9)]);
  expect(mergeSmallGroups(groups)).toEqual(groups);
});
