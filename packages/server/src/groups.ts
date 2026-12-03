import { isDisplayName } from "@teamusage/shared";
import { countOf, now, writing, type Db } from "./db.js";

export type Group = { id: number; name: string; headcount: number | null };
export type GroupFields = { name: string; headcount: number | null };

/** Most groups one team may hold. */
export const MAX_GROUPS_PER_TEAM = 50;
export const MAX_HEADCOUNT = 100_000;

export type GroupRefusal = "name" | "headcount" | "limit" | "duplicate" | "no-group";

/** A group write was refused; `reason` says which rule. */
export class GroupError extends Error {
  constructor(readonly reason: GroupRefusal) {
    super(`group refused: ${reason}`);
    this.name = "GroupError";
  }
}

const COLUMNS = "id, name, headcount";

/** The team's groups, by name. */
export function listGroups(db: Db, teamId: number): Group[] {
  return db.prepare(`select ${COLUMNS} from groups where team_id = ? order by name, id`).all(teamId) as Group[];
}

/** The fields as they are stored: the name trimmed; a refusal when a rule on one of them is broken. */
function checked(fields: GroupFields): GroupFields {
  if (!isDisplayName(fields.name)) throw new GroupError("name");
  const { headcount } = fields;
  if (headcount !== null && !(Number.isInteger(headcount) && headcount >= 1 && headcount <= MAX_HEADCOUNT)) throw new GroupError("headcount");
  return { name: fields.name.trim(), headcount };
}

function assertNameFree(db: Db, teamId: number, name: string, exceptId: number): void {
  if (countOf(db, "select count(*) as n from groups where team_id = ? and name = ? and id <> ?", teamId, name, exceptId) > 0) {
    throw new GroupError("duplicate");
  }
}

/** Adds a group; refused when the team holds the most allowed, or already has a group of that name. */
export function addGroup(db: Db, teamId: number, fields: GroupFields): Group {
  const { name, headcount } = checked(fields);
  return writing(db, () => {
    if (countOf(db, "select count(*) as n from groups where team_id = ?", teamId) >= MAX_GROUPS_PER_TEAM) throw new GroupError("limit");
    assertNameFree(db, teamId, name, 0);
    const { lastInsertRowid } = db.prepare("insert into groups (team_id, name, headcount, created_at) values (?, ?, ?, ?)").run(teamId, name, headcount, now());
    return { id: Number(lastInsertRowid), name, headcount };
  });
}

/** Changes a group's name and headcount; null when the team has no such group. */
export function changeGroup(db: Db, teamId: number, groupId: number, fields: GroupFields): Group | null {
  const { name, headcount } = checked(fields);
  return writing(db, () => {
    assertNameFree(db, teamId, name, groupId);
    const changed = db.prepare("update groups set name = ?, headcount = ? where team_id = ? and id = ?").run(name, headcount, teamId, groupId).changes;
    return changed > 0 ? { id: groupId, name, headcount } : null;
  });
}

/** Deletes a group; its members are left without one. False when the team has no such group. */
export function deleteGroup(db: Db, teamId: number, groupId: number): boolean {
  return writing(db, () => db.prepare("delete from groups where team_id = ? and id = ?").run(teamId, groupId).changes > 0);
}

/**
 * Puts the team's member into one of the team's groups, or into none with null. False when the team has no such member;
 * a group of another team is refused.
 */
export function setMemberGroup(db: Db, teamId: number, memberId: number, groupId: number | null): boolean {
  return writing(db, () => {
    if (groupId !== null && countOf(db, "select count(*) as n from groups where team_id = ? and id = ?", teamId, groupId) === 0) {
      throw new GroupError("no-group");
    }
    return db.prepare("update members set group_id = ? where team_id = ? and id = ?").run(groupId, teamId, memberId).changes > 0;
  });
}
