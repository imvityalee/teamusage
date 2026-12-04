import { request, type ApiResult } from "../site/http.js";
import { teamApi } from "./api.js";

/** The group requests of the team page: one function for each route of `src/routes-team-groups.ts`. `team` is a checked public id. */

/** A group of the team; `headcount` is how many people it has in all, or null when none was given. */
export type Group = { id: number; name: string; headcount: number | null; headcountAt: string | null };

/** The member `memberId` is in group `groupId`, or in none. */
export type MemberGroup = { memberId: number; groupId: number | null };

/** The most a headcount may be (`MAX_HEADCOUNT` in `src/groups.ts`, which a test compares). */
export const MAX_HEADCOUNT = 100_000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

export const isGroup = (v: unknown): v is Group =>
  isRecord(v) && isId(v.id) && typeof v.name === "string" && (v.headcount === null || Number.isSafeInteger(v.headcount)) && (v.headcountAt === null || typeof v.headcountAt === "string");

/** What a member's PATCH answers with: the member and the group they are in now. */
export type Placement = { id: number; groupId: number | null };

export const isPlacement = (v: unknown): v is Placement => isRecord(v) && isId(v.id) && (v.groupId === null || isId(v.groupId));

export const isMemberGroup = (v: unknown): v is MemberGroup => isRecord(v) && isId(v.memberId) && (v.groupId === null || isId(v.groupId));

/** The groups of the team and each member's group, for the owner and the admins. */
export const getGroups = (team: string): Promise<ApiResult<{ groups: Group[]; memberGroups: MemberGroup[] }>> => request("GET", teamApi(team, "/groups"));

export const addGroup = (team: string, fields: { name: string; headcount: number | null }): Promise<ApiResult<{ group: Group }>> => request("POST", teamApi(team, "/groups"), fields);

export const changeGroup = (team: string, id: number, changes: { name?: string; headcount?: number | null }): Promise<ApiResult<{ group: Group }>> =>
  request("PATCH", teamApi(team, `/groups/${groupId(id)}`), changes);

export const removeGroup = (team: string, id: number): Promise<ApiResult<undefined>> => request("DELETE", teamApi(team, `/groups/${groupId(id)}`));

/** Puts the member into the group, or, with `null`, into none. */
export const setMemberGroup = (team: string, memberId: number, group: number | null): Promise<ApiResult<{ member: Placement }>> =>
  request("PATCH", teamApi(team, `/members/${groupId(memberId)}`), { groupId: group });

/** An id that goes into an address is a positive whole number. */
function groupId(id: number): number {
  if (!isId(id)) throw new RangeError("a row id is a positive integer");
  return id;
}
