import type { Context, Hono } from "hono";
import type { RouteContext } from "./app-context.js";
import { writing, type Db } from "./db.js";
import {
  addGroup,
  changeGroup,
  deleteGroup,
  GroupError,
  listGroups,
  MAX_GROUPS_PER_TEAM,
  memberGroups,
  setMemberGroup,
  type Group,
  type GroupFields,
  type GroupRefusal,
} from "./groups.js";
import { crossSite, fail, readObject } from "./http.js";
import { githubSession, MANAGERS, teamAccess } from "./team-access.js";

export const GROUP_NOT_FOUND = "group not found";
export const MEMBER_NOT_FOUND = "member not found";

const REFUSALS: Record<GroupRefusal, { status: 400 | 404 | 409; error: string }> = {
  name: { status: 400, error: "invalid name" },
  headcount: { status: 400, error: "invalid headcount" },
  limit: { status: 409, error: `this team has ${MAX_GROUPS_PER_TEAM} groups; delete one first` },
  duplicate: { status: 409, error: "this team already has a group of that name" },
  "no-group": { status: 404, error: GROUP_NOT_FOUND },
};

const ROW_ID = /^[1-9]\d{0,14}$/;

/** The row id a path segment names; null when it is not a positive whole number. */
const rowId = (segment: string): number | null => (ROW_ID.test(segment) ? Number(segment) : null);

const isRowId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

/**
 * The fields of a group the body names, by their types alone; the rules on their values are the store's. A string
 * result is the refusal.
 */
function parseFields(body: Record<string, unknown>): Partial<GroupFields> | GroupRefusal {
  const fields: Partial<GroupFields> = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string") return "name";
    fields.name = body.name;
  }
  if (body.headcount !== undefined) {
    if (body.headcount !== null && typeof body.headcount !== "number") return "headcount";
    fields.headcount = body.headcount;
  }
  return fields;
}

/** The fields of a new group: a name, and a headcount or none. */
function parseNewGroup(body: Record<string, unknown>): GroupFields | GroupRefusal {
  const fields = parseFields(body);
  if (typeof fields === "string") return fields;
  return fields.name === undefined ? "name" : { name: fields.name, headcount: fields.headcount ?? null };
}

/** Changes the fields `changes` names and keeps the group's others; null when the team has no such group. */
function changeFields(db: Db, teamId: number, groupId: number, changes: Partial<GroupFields>): Group | null {
  return writing(db, () => {
    const group = listGroups(db, teamId).find((g) => g.id === groupId);
    return group === undefined ? null : changeGroup(db, teamId, groupId, { name: group.name, headcount: group.headcount, ...changes });
  });
}

/** The answer of `write`; the answer of its refusal when the store refuses it. */
function answering(c: Context, write: () => Response): Response {
  try {
    return write();
  } catch (err) {
    if (!(err instanceof GroupError)) throw err;
    const { status, error } = REFUSALS[err.reason];
    return fail(c, status, error);
  }
}

/** Reading, adding, changing and deleting a team's groups, and putting a member into one. Mounted only on a hosted server. */
export function teamGroupsRoutes(app: Hono, ctx: RouteContext): void {
  const hosted = ctx.opts.hosted;
  if (hosted === undefined) return;
  const { db } = ctx;

  app.get("/api/teams/:team/groups", (c) => {
    c.header("Cache-Control", "no-store");
    const user = githubSession(ctx, c);
    if (user instanceof Response) return user;
    const access = teamAccess(ctx, c, user, MANAGERS);
    if (access instanceof Response) return access;
    return c.json({ groups: listGroups(db, access.team.id), memberGroups: memberGroups(db, access.team.id) });
  });

  app.post("/api/teams/:team/groups", async (c) => {
    c.header("Cache-Control", "no-store");
    const refused = crossSite(c, hosted.publicUrl);
    if (refused) return refused;
    const user = githubSession(ctx, c);
    if (user instanceof Response) return user;
    const body = await readObject(c);
    if (body instanceof Response) return body;
    const fields = parseNewGroup(body);
    if (typeof fields === "string") return fail(c, REFUSALS[fields].status, REFUSALS[fields].error);
    // The role is read after the body, which the role's removal may have outrun; nothing is awaited from here to the write.
    const access = teamAccess(ctx, c, user, MANAGERS);
    if (access instanceof Response) return access;
    return answering(c, () => c.json({ group: addGroup(db, access.team.id, fields) }, 201));
  });

  app.patch("/api/teams/:team/groups/:id", async (c) => {
    c.header("Cache-Control", "no-store");
    const refused = crossSite(c, hosted.publicUrl);
    if (refused) return refused;
    const user = githubSession(ctx, c);
    if (user instanceof Response) return user;
    const body = await readObject(c);
    if (body instanceof Response) return body;
    const changes = parseFields(body);
    if (typeof changes === "string") return fail(c, REFUSALS[changes].status, REFUSALS[changes].error);
    if (Object.keys(changes).length === 0) return fail(c, 400, "nothing to change");
    // The role is read after the body; nothing is awaited from here to the write.
    const access = teamAccess(ctx, c, user, MANAGERS);
    if (access instanceof Response) return access;
    const groupId = rowId(c.req.param("id"));
    return answering(c, () => {
      const group = groupId === null ? null : changeFields(db, access.team.id, groupId, changes);
      return group === null ? fail(c, 404, GROUP_NOT_FOUND) : c.json({ group });
    });
  });

  app.delete("/api/teams/:team/groups/:id", (c) => {
    c.header("Cache-Control", "no-store");
    const refused = crossSite(c, hosted.publicUrl);
    if (refused) return refused;
    const user = githubSession(ctx, c);
    if (user instanceof Response) return user;
    const access = teamAccess(ctx, c, user, MANAGERS);
    if (access instanceof Response) return access;
    const groupId = rowId(c.req.param("id"));
    const deleted = groupId !== null && deleteGroup(db, access.team.id, groupId);
    return deleted ? c.body(null, 204) : fail(c, 404, GROUP_NOT_FOUND);
  });

  app.patch("/api/teams/:team/members/:id", async (c) => {
    c.header("Cache-Control", "no-store");
    const refused = crossSite(c, hosted.publicUrl);
    if (refused) return refused;
    const user = githubSession(ctx, c);
    if (user instanceof Response) return user;
    const body = await readObject(c);
    if (body instanceof Response) return body;
    const { groupId } = body;
    if (groupId !== null && !isRowId(groupId)) return fail(c, 400, "invalid groupId");
    // The role is read after the body; nothing is awaited from here to the write.
    const access = teamAccess(ctx, c, user, MANAGERS);
    if (access instanceof Response) return access;
    const memberId = rowId(c.req.param("id"));
    return answering(c, () => {
      const moved = memberId !== null && setMemberGroup(db, access.team.id, memberId, groupId);
      return moved ? c.json({ member: { id: memberId, groupId } }) : fail(c, 404, MEMBER_NOT_FOUND);
    });
  });
}
