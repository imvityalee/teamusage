import { removeMachineInSlices, removeMemberInSlices } from "./admin-removal.js";
import type { TeamData } from "./team-data.js";

const CONTROL = /[\x00-\x1f\x7f]/g;

/** `s` with each control character replaced by `?`, so that a stored name cannot steer the operator's terminal. */
export const clean = (s: string): string => s.replace(CONTROL, "?");

/** `members`: the team's members, each with its machines. Exit code 0. */
export function printMembers(team: TeamData, out: (line: string) => void): number {
  const members = team.listMembers();
  if (members.length === 0) out("no members");
  for (const m of members) {
    out(`${clean(m.name)} <${clean(m.email)}>`);
    for (const x of m.machines) out(`  ${x.id}  ${clean(x.label)}  last sync ${x.lastSyncAt ?? "never"}`);
  }
  return 0;
}

/** `remove-member`: removes the member of `email` in slices. Exit code 0, or 1 when the team has no such member. */
export function removeMemberCommand(team: TeamData, email: string, out: (line: string) => void, pause: () => void): number {
  if (!removeMemberInSlices(team, email, pause)) {
    out("no such member");
    return 1;
  }
  out("member removed");
  return 0;
}

/** `remove-machine`: removes the machine in slices. Exit code 0, or 1 when the team has no such machine. */
export function removeMachineCommand(team: TeamData, machineId: string, out: (line: string) => void, pause: () => void): number {
  if (!removeMachineInSlices(team, machineId, pause)) {
    out("no such machine");
    return 1;
  }
  out("machine removed");
  return 0;
}
