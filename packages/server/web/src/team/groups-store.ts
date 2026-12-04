import { locale } from "../lang.js";
import type { ApiResult } from "../site/http.js";
import type { TeamContext } from "./card.js";
import { getGroups, isGroup, isMemberGroup, type Group } from "./groups-api.js";

/** What the team page knows of its groups: the list, who is in which, and the last failure to read them. The groups card and the members card share it. */

export type GroupsStore = {
  /** The groups, by name; empty until they are read. */
  groups(): Group[];
  /** The group of a member, or null for none (and for a member the list does not name). */
  groupOf(memberId: number): number | null;
  /** True once a reading has succeeded. */
  loaded(): boolean;
  /** What went wrong with the last reading, or null. */
  problem(): ApiResult<unknown> | null;
  /** Reads the groups. A 401 is the page's, a lost role reloads the page. */
  read(): Promise<void>;
  /** The server's answers to a write, taken in without another reading. */
  put(group: Group): void;
  drop(id: number): void;
  /** Notes a member's new group; nothing is told to the listeners, for the list that made the change already shows it. */
  place(memberId: number, groupId: number | null): void;
  /** Tells the listeners to draw again, for a list that was drawn anew while a change was out and holds the old group. */
  redraw(): void;
  /** Called after every change of what the store holds. */
  onChange(listener: () => void): void;
};

export function groupsStore(ctx: TeamContext): GroupsStore {
  let groups: Group[] = [];
  const placed = new Map<number, number>();
  let loaded = false;
  let problem: ApiResult<unknown> | null = null;
  let reading = 0;
  const listeners: (() => void)[] = [];
  /** The language's own order of names: small letters with capitals, «Ё» after «Е». */
  const byName = (a: Group, b: Group): number => new Intl.Collator(locale(ctx.lang())).compare(a.name, b.name) || a.id - b.id;
  const changed = (): void => listeners.forEach((listener) => listener());

  async function read(): Promise<void> {
    const mine = ++reading;
    const result = await getGroups(ctx.team().id);
    if (mine !== reading) return;
    if (result.kind === "unauthorized") return ctx.signedOut();
    if (result.kind === "refused" && (result.status === 403 || result.status === 404)) return void ctx.reload();
    const answer = result.kind === "ok" ? (result.value as { groups?: unknown; memberGroups?: unknown }) : null;
    if (answer !== null && Array.isArray(answer.groups) && answer.groups.every(isGroup) && Array.isArray(answer.memberGroups) && answer.memberGroups.every(isMemberGroup)) {
      groups = [...answer.groups].sort(byName);
      placed.clear();
      for (const { memberId, groupId } of answer.memberGroups) if (groupId !== null) placed.set(memberId, groupId);
      loaded = true;
      problem = null;
    } else problem = result;
    changed();
  }

  return {
    groups: () => groups,
    groupOf: (memberId) => placed.get(memberId) ?? null,
    loaded: () => loaded,
    problem: () => problem,
    read,
    put(group) {
      groups = [...groups.filter((g) => g.id !== group.id), group].sort(byName);
      changed();
    },
    drop(id) {
      groups = groups.filter((g) => g.id !== id);
      for (const [memberId, groupId] of placed) if (groupId === id) placed.delete(memberId);
      changed();
    },
    place(memberId, groupId) {
      if (groupId === null) placed.delete(memberId);
      else placed.set(memberId, groupId);
    },
    redraw: changed,
    onChange: (listener) => void listeners.push(listener),
  };
}
