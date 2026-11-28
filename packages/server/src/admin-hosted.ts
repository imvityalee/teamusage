import { removeInSlices } from "./admin-removal.js";
import { clean, printMembers, removeMachineCommand, removeMemberCommand } from "./admin-team-commands.js";
import type { Db } from "./db.js";
import { deleteTeam, isPublicId, teamByPublicId, type TeamInfo } from "./hosted-teams.js";
import { allTeams, type OperatorTeam } from "./operator-teams.js";
import { forTeam, isMachineId } from "./team-data.js";

const USAGE = [
  "usage: teamusage-admin <command>",
  "  teams                                    list every team",
  "  members <team-id>                        list a team's members and their machines",
  "  remove-member <team-id> <email>          delete a member and all their data",
  "  remove-machine <team-id> <machine-id>    delete one machine and its data",
  "  remove-team <team-id> [--yes]            delete a team and everything it holds; without --yes, only show what it holds",
];

const CODE_ON_TEAM_PAGE = "a hosted team's code is shown and replaced on its team page";
const YES = "--yes";

type Out = (line: string) => void;

/** One line of `teams`. */
export const teamLine = (t: OperatorTeam): string =>
  [
    t.id,
    clean(t.name),
    `owner ${t.owner === null ? "none" : `@${clean(t.owner)}`}`,
    `created ${t.createdAt.slice(0, 10)}`,
    `${t.members} members`,
    `${t.machines} machines`,
    `${t.usageRows} rows`,
    `last sync ${t.lastSyncAt ?? "never"}`,
  ].join("  ");

/** `teams`: every team, newest first. Exit code 0. */
function printTeams(db: Db, out: Out): number {
  const teams = allTeams(db);
  if (teams.length === 0) out("no teams");
  for (const t of teams) out(teamLine(t));
  return 0;
}

/** Runs `command` on the team whose public id is `id`; otherwise prints `no such team` and returns 1. */
function onTeam(db: Db, id: string, out: Out, command: (team: TeamInfo) => number): number {
  const team = isPublicId(id) ? teamByPublicId(db, id) : null;
  if (team === null) {
    out("no such team");
    return 1;
  }
  return command(team);
}

/** `remove-team` without `--yes`: what the team holds, as `teams` counts it, and that nothing was deleted. Exit code 1. */
function showTeam(db: Db, team: TeamInfo, out: Out): number {
  const held = allTeams(db).find((t) => t.id === team.publicId);
  if (held !== undefined) out(`${clean(held.name)}: ${held.members} members, ${held.machines} machines, ${held.usageRows} rows`);
  out(`nothing was deleted; add ${YES} to delete this team`);
  return 1;
}

/** `remove-team --yes`: the team's usage in slices, then the team with everything else it holds. Exit code 0, or 1 when it is gone already. */
function removeTeam(db: Db, team: TeamInfo, out: Out, pause: () => void): number {
  const data = forTeam(db, team.id);
  removeInSlices((most) => data.removeAnyUsageSlice(most), pause);
  if (!deleteTeam(db, team.id)) {
    out("no such team");
    return 1;
  }
  out("team removed");
  return 0;
}

/**
 * Runs one operator command on a hosted server's database, removing usage in slices with `pause` between full ones. No
 * command creates a team, a code or a setting. Returns the process exit code: 0 done, 1 nothing done, 2 bad usage.
 */
export function runHosted(db: Db, argv: string[], out: Out, pause: () => void): number {
  const usage = (): number => {
    USAGE.forEach(out);
    return 2;
  };
  const [cmd, id, arg, ...rest] = argv;
  switch (cmd) {
    case "teams":
      if (id !== undefined) return usage();
      return printTeams(db, out);
    case "members":
      if (id === undefined || arg !== undefined) return usage();
      return onTeam(db, id, out, (team) => printMembers(forTeam(db, team.id), out));
    case "remove-member":
      if (id === undefined || arg === undefined || rest.length > 0 || !arg.includes("@")) return usage();
      return onTeam(db, id, out, (team) => removeMemberCommand(forTeam(db, team.id), arg, out, pause));
    case "remove-machine":
      if (id === undefined || rest.length > 0 || !isMachineId(arg)) return usage();
      return onTeam(db, id, out, (team) => removeMachineCommand(forTeam(db, team.id), arg, out, pause));
    case "remove-team":
      if (id === undefined || rest.length > 0 || (arg !== undefined && arg !== YES)) return usage();
      return onTeam(db, id, out, (team) => (arg === YES ? removeTeam(db, team, out, pause) : showTeam(db, team, out)));
    case "show-invite":
    case "rotate-invite":
      out(CODE_ON_TEAM_PAGE);
      return 1;
    default:
      return usage();
  }
}
