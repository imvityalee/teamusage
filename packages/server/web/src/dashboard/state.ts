import type { Stats } from "@teamusage/shared";
import type { Metric } from "../chart.js";
import { NO_FILTERS, type FilterKind, type Filters } from "../filters.js";
import { loadLang, pickLang, type Lang, type MessageKey } from "../i18n.js";
import { parseRoute, type Route } from "../route.js";
import type { Chrome } from "./chrome.js";
import type { View } from "./frame.js";
import { newTable, type MembersTable } from "./members-panel.js";
import { sourceOf, type Source } from "./source.js";
import type { Text } from "./strings.js";

/** What the dashboard's page holds between paints. */

export type Preset = 30 | 90 | 180;
/** The menus of the filter bar. */
export type Menu = "period" | "filter";
export type Message = { key: MessageKey; vars?: Record<string, string | number> };
/**
 * What `#stats` shows: the answer for the route and filters it was loaded for, which may lag the URL and the
 * filter bar while loading.
 */
export type Shown =
  | { kind: "team"; stats: Stats; filters: Filters }
  | { kind: "member"; id: number; stats: Stats; filters: Filters }
  | { kind: "notFound" };

export interface DashboardState {
  lang: Lang;
  preset: Preset | null;
  from: string;
  to: string;
  view: View;
  source: Source;
  /** The header; null until the session is read. */
  chrome: Chrome | null;
  route: Route;
  shown: Shown | null;
  /** The member search text. It lives only here and in the input: never sent, stored or put in the URL. */
  query: string;
  /** The members table's order and page; kept here so a repaint of the same statistics gives them back. */
  members: MembersTable;
  /** The agent, model, account and plan filters. Only here: sent as query parameters, never stored or put in the URL. */
  filters: Filters;
  /** The open menu of the filter bar. */
  menu: Menu | null;
  /** The list that is open inside the Filter menu. */
  open: FilterKind | null;
  /** The models search text: a plain substring match on the rows already drawn; never sent or stored. */
  modelQuery: string;
  note: Message | null;
  /** What the chart and the large figure measure. Only here: a reload starts with tokens. */
  metric: Metric;
  /** The team's unfiltered total for the last team period loaded, for "N% of the team's tokens". */
  team: { from: string; to: string; tokens: number } | null;
  request: AbortController | null;
  status: Text | null;
  rangeMsg: Message | null;
}

export const newState = (): DashboardState => ({
  lang: pickLang(loadLang(), navigator.language),
  preset: null,
  from: "",
  to: "",
  view: "waiting",
  source: sourceOf(location),
  chrome: null,
  route: parseRoute(location.hash),
  shown: null,
  query: "",
  members: newTable(),
  filters: NO_FILTERS,
  menu: null,
  open: null,
  modelQuery: "",
  note: null,
  metric: "tokens",
  team: null,
  request: null,
  status: null,
  rangeMsg: null,
});
