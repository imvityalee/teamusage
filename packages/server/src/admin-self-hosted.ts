import { printMembers, removeMachineCommand, removeMemberCommand } from "./admin-team-commands.js";
import { getSetting, getStoredInviteCode, type Db } from "./db.js";
import { forTeam, isMachineId } from "./team-data.js";
import { ensureSingleTeam, rotateInviteCode } from "./teams.js";

const USAGE = [
  "usage: teamusage-admin <command>",
  "  members                  list members and their machines",
  "  remove-member <email>    delete a member and all their data",
  "  remove-machine <id>      delete one machine and its data",
  "  show-invite              print the stored invite code",
  "  rotate-invite            generate a new invite code and end all dashboard sessions",
];

const PINNED_SHOW =
  "The invite code is pinned by the TEAMUSAGE_INVITE_CODE environment variable. It is not stored in the database; read it from where the variable is set.";

/**
 * Runs one operator command on a self-hosted server's database, removing usage in slices with `pause` between full ones.
 * Returns the process exit code: 0 done, 1 nothing done, 2 bad usage.
 */
export function runSelfHosted(
  db: Db,
  argv: string[],
  out: (line: string) => void,
  env: Record<string, string | undefined>,
  pause: () => void,
): number {
  const usage = (): number => {
    USAGE.forEach(out);
    return 2;
  };
  const [cmd, arg, ...rest] = argv;
  // Resolved inside the commands that use it, after their arguments are checked, so show-invite and bad usage never create a team.
  const team = () => forTeam(db, ensureSingleTeam(db));
  switch (cmd) {
    case "members": {
      if (arg !== undefined) return usage();
      return printMembers(team(), out);
    }
    case "remove-member": {
      if (arg === undefined || rest.length > 0 || !arg.includes("@")) return usage();
      return removeMemberCommand(team(), arg, out, pause);
    }
    case "remove-machine": {
      if (arg === undefined || rest.length > 0 || !isMachineId(arg)) return usage();
      return removeMachineCommand(team(), arg, out, pause);
    }
    case "show-invite": {
      if (arg !== undefined) return usage();
      if (env.TEAMUSAGE_INVITE_CODE || getSetting(db, "invite_pinned") === "1") {
        out(PINNED_SHOW);
        return 1;
      }
      const code = getStoredInviteCode(db);
      if (code === undefined) {
        out("The server has not generated an invite code yet. Start the server once, then run this again.");
        return 1;
      }
      out(code);
      return 0;
    }
    case "rotate-invite": {
      if (arg !== undefined) return usage();
      if (env.TEAMUSAGE_INVITE_CODE || getSetting(db, "invite_pinned") === "1") {
        out("The invite code is pinned by the TEAMUSAGE_INVITE_CODE environment variable. Change it there and restart the server; nothing was rotated.");
        return 1;
      }
      out(`new invite code: ${rotateInviteCode(db, ensureSingleTeam(db))}`);
      out("all dashboard sessions have ended");
      return 0;
    }
    default:
      return usage();
  }
}
