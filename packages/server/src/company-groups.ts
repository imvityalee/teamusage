import type { GroupCounts, GroupRow, MemberStage } from "@teamusage/shared";
import { median, sum } from "./company-math.js";
import { countStages } from "./company-scores.js";
import { groupWork, type MemberWork } from "./company-work.js";
import type { Group } from "./groups.js";

/**
 * The fewest people a number may describe for an asker who may not see names: the members of a group's row, and the
 * people who sent the work counts in the team's totals.
 */
export const MIN_PEOPLE_DESCRIBED = 3;

/** What a group's row needs of one of its members. */
export type GroupMember = { score: number; stage: MemberStage; work: MemberWork | null };

/**
 * A group with its members: one of the team's groups, the members without a group (a null id, not `merged`), or
 * several small groups added together (a null id, `merged`).
 */
export type MemberGroup = {
  groupId: number | null;
  name: string | null;
  merged: boolean;
  headcount: number | null;
  headcountAt: string | null;
  members: GroupMember[];
};

const size = (groups: readonly MemberGroup[]): number => sum(groups.map((group) => group.members.length));

/**
 * The team's groups in their order, each with its members, a group nobody joined too; the members without a group
 * (or with one the team does not hold) come last, as a group with a null id that is there only when it has members.
 */
export function groupMembers(groups: readonly Group[], members: readonly (GroupMember & { groupId: number | null })[]): MemberGroup[] {
  const named = new Map<number, MemberGroup>(groups.map((group) => [group.id, { groupId: group.id, name: group.name, merged: false, headcount: group.headcount, headcountAt: group.headcountAt, members: [] }]));
  const noGroup: MemberGroup = { groupId: null, name: null, merged: false, headcount: null, headcountAt: null, members: [] };
  for (const { groupId, ...member } of members) {
    const group = groupId === null ? noGroup : (named.get(groupId) ?? noGroup);
    group.members.push(member);
  }
  return noGroup.members.length > 0 ? [...named.values(), noGroup] : [...named.values()];
}

/**
 * A group's row without work counts, computed from its members: what an asker who may not see names gets. The work
 * counts of a row are those of its senders, who can be one person in a row of many, so such a row carries none.
 */
export function groupCounts(group: MemberGroup): GroupCounts {
  const { members, ...row } = group;
  const connected = members.length;
  return {
    ...row,
    connected,
    notConnected: row.headcount === null ? null : Math.max(0, row.headcount - connected),
    stages: countStages(members.map((member) => member.stage)),
    medianScore: median(members.map((member) => member.score)),
  };
}

/** A group's row for a name viewer: its counts and the work counts of its members, without lines. */
export function groupRow(group: MemberGroup): GroupRow {
  return { ...groupCounts(group), work: groupWork(group.members.map((member) => member.work)) };
}

/**
 * The team's connected people over the sum of its groups' headcounts, for the groups as `groupMembers` gives them.
 * Null when a row with members has no headcount: that is a group whose headcount nobody typed, or the members without
 * a group, who have none. Null too when no headcount is known at all.
 */
export function coverageOf(groups: readonly MemberGroup[]): number | null {
  const withMembers = groups.filter((group) => group.members.length > 0);
  if (withMembers.some((group) => group.headcount === null)) return null;
  const headcount = sum(groups.map((group) => group.headcount ?? 0));
  return headcount === 0 ? null : size(withMembers) / headcount;
}

/** Several groups as one row without a name. Its headcount is known only when each part's is; its time is the latest of theirs. */
function mergedOf(parts: readonly MemberGroup[]): MemberGroup {
  const known = parts.every((part) => part.headcount !== null);
  const times = parts.flatMap((part) => part.headcountAt ?? []).sort();
  return {
    groupId: null,
    name: null,
    merged: true,
    headcount: known ? sum(parts.map((part) => part.headcount ?? 0)) : null,
    headcountAt: known ? (times.at(-1) ?? null) : null,
    members: parts.flatMap((part) => part.members),
  };
}

/**
 * The groups for an asker who may not see names: no row describes fewer than `minMembers` people, unless the whole
 * team is that small. The rows with fewer members (the members without a group too) are added together into one
 * merged row, which comes last; `groupCounts` then counts it again from its members.
 *
 * - One small group alone is merged with the members without a group, however many they are: the merged row then
 *   cannot be told from that one group.
 * - While the merged row is still under `minMembers`, the smallest other row with members is taken in: the row would
 *   otherwise describe one or two people, and the smallest row loses the least detail. When no other row is left the
 *   whole team is that small, and a single small row stays as it is.
 * - A group nobody joined describes no one and is left alone.
 */
export function mergeSmallGroups(groups: readonly MemberGroup[], minMembers: number = MIN_PEOPLE_DESCRIBED): MemberGroup[] {
  const isSmall = (group: MemberGroup) => group.members.length > 0 && group.members.length < minMembers;
  const pool = groups.filter(isSmall);
  if (pool.length === 0) return [...groups];
  const rest = groups.filter((group) => !isSmall(group));
  const take = (group: MemberGroup) => pool.push(...rest.splice(rest.indexOf(group), 1));

  const noGroup = rest.find((group) => group.groupId === null);
  if (pool.filter((group) => group.groupId !== null).length === 1 && noGroup !== undefined) take(noGroup);
  while (size(pool) < minMembers) {
    const smallest = smallestWithMembers(rest);
    if (smallest === undefined) break;
    take(smallest);
  }
  return pool.length === 1 ? [...groups] : [...rest, mergedOf(pool)];
}

/** The group with the fewest members among those that have any; the first of several. */
function smallestWithMembers(groups: readonly MemberGroup[]): MemberGroup | undefined {
  let smallest: MemberGroup | undefined;
  for (const group of groups) {
    if (group.members.length > 0 && (smallest === undefined || group.members.length < smallest.members.length)) smallest = group;
  }
  return smallest;
}
