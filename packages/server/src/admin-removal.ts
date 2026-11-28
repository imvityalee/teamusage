import type { TeamData } from "./team-data.js";
import { REMOVAL_SLICE_ROWS, type Removal } from "./team-removal.js";

/** The pause between two slices: 10 ms of this process doing nothing, so that the server's own writes get in. */
export const SLICE_PAUSE_MS = 10;
export const pauseBetweenSlices = (): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, SLICE_PAUSE_MS);
};

/** Calls `slice(REMOVAL_SLICE_ROWS)` until it removes fewer rows than a full slice, pausing after each full one; returns the rows removed. */
export function removeInSlices(slice: (most: number) => number, pause: () => void): number {
  let removed = 0;
  for (;;) {
    const rows = slice(REMOVAL_SLICE_ROWS);
    removed += rows;
    if (rows < REMOVAL_SLICE_ROWS) return removed;
    pause();
  }
}

/** Removes the usage `what` holds in slices, then the members and machines it names; returns how many of those it removed. */
function removeWithUsage(team: TeamData, what: Removal, pause: () => void): { members: number; machines: number } {
  removeInSlices((most) => team.removeUsageSlice(what, most), pause);
  return team.remove(what);
}

/** Removes the team's member of `email` (any case, any surrounding space) with everything they hold; false when there is none. */
export function removeMemberInSlices(team: TeamData, email: string, pause: () => void): boolean {
  const wanted = email.trim().toLowerCase();
  const member = team.listMembers().find((m) => m.email === wanted);
  if (member === undefined) return false;
  return removeWithUsage(team, { members: [member.id], machines: [] }, pause).members > 0;
}

/** Removes the team's machine with its usage; false when the team has no such machine. */
export function removeMachineInSlices(team: TeamData, machineId: string, pause: () => void): boolean {
  return removeWithUsage(team, { members: [], machines: [machineId] }, pause).machines > 0;
}
