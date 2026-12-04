import type { PersonRow } from "@teamusage/shared";
import { locale, type Lang } from "../lang.js";
import { nextSort, type Sort, type SortDir } from "../site/sort-head.js";

/** The order of the people table: which column sorts, which way, and what a press on a head does. Nothing here numbers anyone. */

export type PeopleBy = "name" | "group" | "score" | "activeDays" | "engagedDays" | "fileEdits" | "sessions" | "lastActive";
export type PeopleSort = Sort<PeopleBy>;

export const DEFAULT_SORT: PeopleSort = { by: "name", dir: "asc" };

/** The way a column starts when it is pressed: names from A, the largest or latest first for the rest. */
const FIRST_DIRECTION: Record<PeopleBy, SortDir> = { name: "asc", group: "asc", score: "desc", activeDays: "desc", engagedDays: "desc", fileEdits: "desc", sessions: "desc", lastActive: "desc" };

export const nextPeopleSort = (current: PeopleSort, pressed: PeopleBy): PeopleSort => nextSort(current, pressed, FIRST_DIRECTION);

type Value = string | number | null;

/** The value a column sorts by; null is "none", which is last in both directions. */
function valueOf(by: PeopleBy, person: PersonRow, groupName: string | null): Value {
  switch (by) {
    case "name":
      return person.name;
    case "group":
      return groupName;
    case "score":
      return person.score;
    case "activeDays":
      return person.activeDays;
    case "engagedDays":
      return person.engagedDays;
    case "fileEdits":
      return person.fileEdits;
    case "sessions":
      return person.sessions;
    case "lastActive":
      return person.lastActiveDay;
  }
}

/**
 * The people in this order. Names compare in the language's own order; a person with no value in the column is last in
 * both directions; equal values keep the order of names, then ids. Does not change its argument.
 */
export function sortPeople(people: readonly PersonRow[], sort: PeopleSort, lang: Lang, groupName: (person: PersonRow) => string | null): PersonRow[] {
  const collator = new Intl.Collator(locale(lang));
  const sign = sort.dir === "asc" ? 1 : -1;
  const compare = (a: Value, b: Value): number => (typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b)));
  return [...people].sort((a, b) => {
    const [x, y] = [valueOf(sort.by, a, groupName(a)), valueOf(sort.by, b, groupName(b))];
    if (x === null || y === null) return Number(x === null) - Number(y === null) || collator.compare(a.name, b.name) || a.memberId - b.memberId;
    return sign * compare(x, y) || collator.compare(a.name, b.name) || a.memberId - b.memberId;
  });
}
