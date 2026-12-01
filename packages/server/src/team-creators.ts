import { parseGithubIds } from "./github-id-list.js";

/** Who may create a team besides the operators: every GitHub account, or the listed GitHub user ids. */
export type TeamCreators = "anyone" | ReadonlySet<number>;

const MAX_LISTED = 500;
const CREATORS_MESSAGE = "TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS must be * or GitHub user ids separated by commas, for example 1234567,7654321";

/** `*` alone is every account; otherwise a list of ids, empty when unset or empty. */
export function parseTeamCreators(value: string | undefined): TeamCreators {
  if (value === undefined || value === "") return new Set();
  if (value === "*") return "anyone";
  return new Set(parseGithubIds(value, MAX_LISTED, CREATORS_MESSAGE));
}

/** True for every account when all are allowed, for an operator, and for a listed id. */
export function mayCreateTeam(creators: TeamCreators, operators: ReadonlySet<number>, githubId: number): boolean {
  return creators === "anyone" || operators.has(githubId) || creators.has(githubId);
}

/** Who may create a team: how many ids are listed, never the ids. */
export function creatorsLine(creators: TeamCreators): string {
  if (creators === "anyone") return "team creation: every GitHub account";
  if (creators.size === 0) return "team creation: operators only";
  return `team creation: ${creators.size} listed GitHub ${creators.size === 1 ? "id" : "ids"} and the operators`;
}
