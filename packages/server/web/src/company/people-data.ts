import type { CompanyView, MachineClient, PersonRow } from "@teamusage/shared";
import { planName } from "../accounts.js";
import type { Lang } from "../lang.js";

/** What the people table, the lists and the report read from the answer about a person: the group's name, the plans' names and the machine's client. */

/** The names of the groups the answer holds, by id. */
export function groupNames(view: CompanyView): Map<number, string> {
  const names = new Map<number, string>();
  for (const group of view.groups ?? []) if (group.groupId !== null && group.name !== null) names.set(group.groupId, group.name);
  return names;
}

/** The person's group's name, or null without a group. */
export const groupOf = (person: PersonRow, names: ReadonlyMap<number, string>): string | null => (person.groupId === null ? null : (names.get(person.groupId) ?? null));

/** The plans' names, most tokens first, as the page names them. */
export const plansText = (lang: Lang, person: PersonRow): string => person.plans.map((key) => planName(key, lang)).join(", ");

/** The client the person's latest sync came from, or null. The answer lists the latest first. */
export const clientOf = (clients: readonly MachineClient[] | undefined, memberId: number): MachineClient | null => clients?.find((c) => c.memberId === memberId) ?? null;

/** The whole days of an ISO time (its UTC date), as `YYYY-MM-DD`. */
export const dayOfTime = (iso: string): string => iso.slice(0, 10);
