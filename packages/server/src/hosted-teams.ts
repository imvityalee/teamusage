import { randomBytes } from "node:crypto";
import { isDisplayName, MAX_TEAM_NAME_CHARS } from "@teamusage/shared";
import { codeHash, isTeamCode, newTeamCode, sealCode } from "./codes.js";
import { countOf, now, writing, type Db } from "./db.js";
import { dropUsersWithoutRole, ensureUser } from "./users.js";

export type Role = "owner" | "admin" | "viewer";
export type DashboardAccess = "members" | "admins";
/** Whether the names of the five stages are shown to admins only or to members too. */
export type StageNames = "admins" | "members";
/** Whether the usage score counts every account or company accounts only. */
export type ScoreAccounts = "all" | "company";
export type TeamInfo = {
  id: number;
  publicId: string;
  name: string;
  dashboardAccess: DashboardAccess;
  stageNames: StageNames;
  scoreAccounts: ScoreAccounts;
};
/** A team as its user sees it in a list: `id` is the public id. */
export type UserTeam = {
  id: string;
  name: string;
  role: Role;
  dashboardAccess: DashboardAccess;
  stageNames: StageNames;
  scoreAccounts: ScoreAccounts;
};

/** Most teams one GitHub user may own. */
export const MAX_TEAMS_PER_USER = 5;

/** A team was not created because the server, or its owner, already holds the most teams allowed. */
export class TeamLimitError extends Error {
  readonly limit: "user" | "server";
  constructor(limit: "user" | "server") {
    super(limit === "server" ? "the server holds the most teams it allows" : "the user owns the most teams allowed");
    this.name = "TeamLimitError";
    this.limit = limit;
  }
}

const TEAM_COLUMNS = "id, public_id as publicId, name, dashboard_access as dashboardAccess, stage_names as stageNames, score_accounts as scoreAccounts";
const PUBLIC_ID = /^[a-f0-9]{16}$/;

/** A new public id: 16 lowercase hex characters, the id a team is known by outside the server. */
export const newPublicId = (): string => randomBytes(8).toString("hex");

/** True for a string in the format of newPublicId. */
export const isPublicId = (v: unknown): v is string => typeof v === "string" && PUBLIC_ID.test(v);

/** True for a team name: a display name that stays within MAX_TEAM_NAME_CHARS once trimmed. */
export const isTeamName = (v: unknown): v is string => isDisplayName(v) && v.trim().length <= MAX_TEAM_NAME_CHARS;

/** True for a value of DashboardAccess. */
export const isDashboardAccess = (v: unknown): v is DashboardAccess => v === "members" || v === "admins";

/** True for a value of StageNames. */
export const isStageNames = (v: unknown): v is StageNames => v === "admins" || v === "members";

/** True for a value of ScoreAccounts. */
export const isScoreAccounts = (v: unknown): v is ScoreAccounts => v === "all" || v === "company";

/** Inserts the team with its code hashed and sealed; returns its id. */
function insertTeam(db: Db, team: Pick<TeamInfo, "publicId" | "name" | "dashboardAccess">, code: string, codeKey: Buffer): number {
  const { lastInsertRowid } = db
    .prepare(
      `insert into teams (public_id, name, dashboard_access, code_hash, code_sealed, created_at)
       values (?, ?, ?, ?, ?, ?)`,
    )
    .run(team.publicId, team.name, team.dashboardAccess, codeHash(code), sealCode(code, codeKey), now());
  return Number(lastInsertRowid);
}

/** Creates the team and makes `owner` its owner in one step; the code is returned only here. */
export function createHostedTeam(
  db: Db,
  a: {
    name: string;
    dashboardAccess: DashboardAccess;
    owner: { githubId: number; login: string };
    codeKey: Buffer;
    maxTeams: number;
  },
): { team: TeamInfo; code: string } {
  // Taking the write lock first, so that two requests cannot both pass a limit before either inserts; a throw rolls every row back.
  return writing(db, () => {
    if (countOf(db, "select count(*) as n from teams") >= a.maxTeams) throw new TeamLimitError("server");
    const user = ensureUser(db, a.owner);
    const owned = countOf(db, "select count(*) as n from team_roles where user_id = ? and role = 'owner'", user.id);
    if (owned >= MAX_TEAMS_PER_USER) throw new TeamLimitError("user");
    const code = newTeamCode();
    const fields = { publicId: newPublicId(), name: a.name, dashboardAccess: a.dashboardAccess };
    const id = insertTeam(db, fields, code, a.codeKey);
    db.prepare("insert into team_roles (team_id, user_id, role, created_at) values (?, ?, 'owner', ?)").run(id, user.id, now());
    const team = teamById(db, id) as TeamInfo;
    return { team, code };
  });
}

/** The team a code opens: a 24-character lowercase hex string whose hash is a team's; otherwise null. */
export function hostedTeamCodes(db: Db): (code: unknown) => number | null {
  const byHash = db.prepare("select id from teams where code_hash = ?");
  return (code) => {
    if (!isTeamCode(code)) return null;
    return (byHash.get(codeHash(code)) as { id: number } | undefined)?.id ?? null;
  };
}

export function teamByPublicId(db: Db, publicId: string): TeamInfo | null {
  return (db.prepare(`select ${TEAM_COLUMNS} from teams where public_id = ?`).get(publicId) as TeamInfo | undefined) ?? null;
}

export function teamById(db: Db, teamId: number): TeamInfo | null {
  return (db.prepare(`select ${TEAM_COLUMNS} from teams where id = ?`).get(teamId) as TeamInfo | undefined) ?? null;
}

/** True exactly when the team exists and its members may see the team's numbers; an admins-only or missing team is false. */
export function membersSeeTeam(db: Db, teamId: number): boolean {
  return teamById(db, teamId)?.dashboardAccess === "members";
}

export function roleIn(db: Db, teamId: number, githubId: number): Role | null {
  const row = db
    .prepare("select r.role from team_roles r join users u on u.id = r.user_id where r.team_id = ? and u.github_id = ?")
    .get(teamId, githubId) as { role: Role } | undefined;
  return row?.role ?? null;
}

/**
 * Deletes the team and everything that carries its id: members, machines, usage and its count, sessions, sign-in links,
 * roles and invites; then the users left without a role. One transaction. False when there is no such team.
 */
export function deleteTeam(db: Db, teamId: number): boolean {
  // The database's cascades take every row that refers to the team.
  return writing(db, () => {
    const deleted = db.prepare("delete from teams where id = ?").run(teamId).changes > 0;
    if (deleted) dropUsersWithoutRole(db);
    return deleted;
  });
}

/** The teams the GitHub user has a role in, by name, then public id. */
export function teamsOf(db: Db, githubId: number): UserTeam[] {
  return db
    .prepare(
      `select t.public_id as id, t.name, r.role, t.dashboard_access as dashboardAccess, t.stage_names as stageNames,
              t.score_accounts as scoreAccounts
       from team_roles r join users u on u.id = r.user_id join teams t on t.id = r.team_id
       where u.github_id = ?
       order by t.name, t.public_id`,
    )
    .all(githubId) as UserTeam[];
}
