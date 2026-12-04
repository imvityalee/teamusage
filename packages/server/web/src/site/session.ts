import { request } from "./http.js";

/**
 * `mayCreateTeam` and `betaContact` are absent from an older server's answer, which is read as "may create" (see `mayCreate`).
 * `betaContact` comes only with `mayCreateTeam: false`: where to write to ask for approval, or null when the server names no one.
 */
export type GithubUser = {
  kind: "user";
  githubId: number;
  login: string;
  teams: UserTeam[];
  mayCreateTeam?: boolean;
  betaContact?: string | null;
};

export type Me = GithubUser | { kind: "member"; team: { id: string; name: string }; memberId: number };

/** Whether the account may create a team: only an answer that says `false` says no. */
export const mayCreate = (user: GithubUser): boolean => user.mayCreateTeam !== false;

/** `refused`: the server answered with a status the page has no meaning for (see `sessionRefusedText`); `failed`: it could not be reached or its answer could not be read. */
export type MeAnswer = { kind: "me"; me: Me } | { kind: "none" } | { kind: "noAccounts" } | { kind: "refused"; status: number } | { kind: "failed" };

export const SIGN_IN_PATH = "/auth/github/start";

/** True when the address carries `?error=signin`: the server's answer to a GitHub sign-in that did not finish. */
export const signInDidNotFinish = (search: string): boolean => new URLSearchParams(search).get("error") === "signin";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const ROLES: readonly unknown[] = ["owner", "admin", "viewer"];
const ACCESS: readonly unknown[] = ["members", "admins"];

/** A team of a GitHub user, as `/api/me` and `/api/teams/:team` name it. */
export type UserTeam = {
  id: string;
  name: string;
  role: "owner" | "admin" | "viewer";
  dashboardAccess: "members" | "admins";
  /** Who sees stages by name besides the owner, admins and viewers; the hosted server always sends it, an older answer leaves it out. */
  stageNames?: "admins" | "members";
  /** Which accounts count for the usage score; sent like `stageNames`. */
  scoreAccounts?: "all" | "company";
};

/** Enough of a team's shape to draw it; its id is still checked before an address is built from it. */
export const isTeam = (t: unknown): t is UserTeam =>
  isRecord(t) &&
  typeof t.id === "string" &&
  typeof t.name === "string" &&
  ROLES.includes(t.role) &&
  ACCESS.includes(t.dashboardAccess) &&
  (t.stageNames === undefined || ACCESS.includes(t.stageNames)) &&
  (t.scoreAccounts === undefined || t.scoreAccounts === "all" || t.scoreAccounts === "company");

/** Enough of the shape that a page can draw it without throwing; the values are still drawn as text. */
function isMe(v: unknown): v is Me {
  if (!isRecord(v)) return false;
  if (v.kind === "user") {
    return (
      typeof v.githubId === "number" &&
      typeof v.login === "string" &&
      Array.isArray(v.teams) &&
      v.teams.every(isTeam) &&
      (v.mayCreateTeam === undefined || typeof v.mayCreateTeam === "boolean") &&
      (v.betaContact === undefined || v.betaContact === null || typeof v.betaContact === "string")
    );
  }
  return v.kind === "member" && isRecord(v.team) && typeof v.team.id === "string" && typeof v.team.name === "string" && typeof v.memberId === "number";
}

/** Who this browser is signed in as. `none`: nobody. `noAccounts`: the server has no `/api/me` (404), which is a self-hosted server. */
export async function me(): Promise<MeAnswer> {
  const answer = await request<unknown>("GET", "/api/me");
  if (answer.kind === "ok") return isMe(answer.value) ? { kind: "me", me: answer.value } : { kind: "failed" };
  if (answer.kind === "unauthorized") return { kind: "none" };
  if (answer.kind === "refused") return answer.status === 404 ? { kind: "noAccounts" } : { kind: "refused", status: answer.status };
  return { kind: "failed" };
}

/** Ends this browser's session: POST /api/logout. True when the session is over (a 401 means it already was); false when it may still be there. */
export async function signOut(): Promise<boolean> {
  const answer = await request("POST", "/api/logout");
  return answer.kind === "ok" || answer.kind === "unauthorized";
}
