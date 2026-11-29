import type { Lang } from "../lang.js";
import { pageOf, type Page, type PageSize } from "../site/paging.js";
import type { Sort, SortDir } from "../site/sort-head.js";
import { daysSince, isStale } from "../site/sync-age.js";

/** What the operator page decides about the teams, with no page in it: which are not syncing, the search, the order and the page. */

/** A team as `GET /api/operator/teams` sends it. */
export type ApiTeam = {
  id: string;
  name: string;
  createdAt: string;
  /** The owner's GitHub login, or null. */
  owner: string | null;
  members: number;
  machines: number;
  usageRows: number;
  lastSyncAt: string | null;
};

export type TeamList = { teams: ApiTeam[]; maxTeams: number };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

function isTeam(v: unknown): v is ApiTeam {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    typeof v.name === "string" &&
    typeof v.createdAt === "string" &&
    isTextOrNull(v.owner) &&
    isCount(v.members) &&
    isCount(v.machines) &&
    isCount(v.usageRows) &&
    isTextOrNull(v.lastSyncAt)
  );
}

/** Enough of the answer's shape that a page can draw it without throwing; the values are still drawn as text. */
export const isTeamList = (v: unknown): v is TeamList => isRecord(v) && isCount(v.maxTeams) && Array.isArray(v.teams) && v.teams.every(isTeam);

/** A team and whether it is not syncing: it has machines, and none has synced for a week or ever. */
export type TeamRow = ApiTeam & { stale: boolean };

/** Each team with whether it is not syncing; `today` is a local ISO date. A team with no machine has nothing to sync. */
export function toRows(teams: ApiTeam[], today: string): TeamRow[] {
  return teams.map((team) => ({ ...team, stale: team.machines > 0 && isStale(daysSince(team.lastSyncAt, today)) }));
}

export type TeamSort = Sort<"name" | "owner" | "created" | "members" | "machines" | "rows" | "lastSync">;
export type TeamListView = { query: string; sort: TeamSort; page: number; size: PageSize };

/** The way a column starts when it is pressed: names from A, the rest newest or largest first. */
export const FIRST_DIRECTION: Record<TeamSort["by"], SortDir> = {
  name: "asc",
  owner: "asc",
  created: "desc",
  members: "desc",
  machines: "desc",
  rows: "desc",
  lastSync: "desc",
};

const time = (iso: string | null): number => (iso === null ? 0 : Date.parse(iso));

function compareColumn(by: TeamSort["by"], a: TeamRow, b: TeamRow, names: Intl.Collator): number {
  switch (by) {
    case "name":
      return names.compare(a.name, b.name);
    case "owner":
      return names.compare(a.owner ?? "", b.owner ?? "");
    case "created":
      return time(a.createdAt) - time(b.createdAt);
    case "members":
      return a.members - b.members;
    case "machines":
      return a.machines - b.machines;
    case "rows":
      return a.usageRows - b.usageRows;
    case "lastSync":
      return time(a.lastSyncAt) - time(b.lastSyncAt);
  }
}

const byId = (a: TeamRow, b: TeamRow): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The rows in the order of `sort`, in the language's own order for text; equal values by id, whichever way the column runs. A new array. */
export function sortRows(rows: TeamRow[], sort: TeamSort, lang: Lang): TeamRow[] {
  const names = new Intl.Collator(lang);
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => sign * compareColumn(sort.by, a, b, names) || byId(a, b));
}

/** An owner's login as the table writes it and the search reads it. */
export const ownerHandle = (login: string): string => `@${login}`;

/** The rows whose name, or owner written as `@login`, holds `query` as plain text, in any case; every row for a blank query. A new array. */
export function matchTeams(rows: TeamRow[], query: string): TeamRow[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [...rows];
  return rows.filter((r) => r.name.toLowerCase().includes(q) || (r.owner !== null && ownerHandle(r.owner).toLowerCase().includes(q)));
}

/** The rows the search leaves, in order, and the page of them the view asks for. */
export function visible(rows: TeamRow[], view: TeamListView, lang: Lang): { matching: TeamRow[]; page: Page<TeamRow> } {
  const matching = sortRows(matchTeams(rows, view.query), view.sort, lang);
  return { matching, page: pageOf(matching, view.page, view.size) };
}
