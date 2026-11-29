import { h } from "../dom.js";
import { locale, type Lang } from "../lang.js";
import { shortDay } from "../site/day.js";
import { loadPageSize, savePageSize, type PageSize } from "../site/paging.js";
import { refocusStep, renderPager, updatePager } from "../site/pager.js";
import { searchField } from "../site/search-field.js";
import { markSorted, nextSort, pressedColumn, sortHead } from "../site/sort-head.js";
import { FIRST_DIRECTION, ownerHandle, toRows, visible, type ApiTeam, type TeamListView, type TeamRow, type TeamSort } from "./rows.js";
import { t, type OperatorKey } from "./strings.js";

/**
 * The operator's table of teams: searched, sorted and paged in the browser. The list arrives whole; one page of rows is
 * ever in the document. Every value is drawn as text, and nothing in a row can be pressed.
 */

export type TeamsTableOptions = {
  /** A local ISO date: the day "not syncing" is counted to. */
  today(): string;
  lang(): Lang;
  /** The id of the heading that names the table. */
  labelledBy: string;
};

export type TeamsTable = {
  element: HTMLElement;
  /** Draws these teams, from the first page; the search and the order stay as they were. */
  show(teams: ApiTeam[]): void;
  /** Draws the table again in the current language. */
  paint(): void;
  /** Takes every team off the page and the query out of the search box. */
  forget(): void;
};

/** Each sortable column: what it sorts by, the key of its heading, and whether its text is left-aligned (numbers are not). */
const COLUMNS: [TeamSort["by"], OperatorKey, boolean][] = [
  ["name", "colTeam", true],
  ["owner", "colOwner", true],
  ["created", "colCreated", true],
  ["members", "colMembers", false],
  ["machines", "colMachines", false],
  ["rows", "colRows", false],
  ["lastSync", "colLastSync", true],
];

const tableHead = (doc: Document, lang: Lang): HTMLElement =>
  h(doc, "thead", {}, h(doc, "tr", {}, ...COLUMNS.map(([by, label, left]) => sortHead(doc, by, t(lang, label), left))));

function syncCell(doc: Document, row: TeamRow, lang: Lang): HTMLElement {
  const day = h(doc, "span", {}, row.lastSyncAt === null ? t(lang, "never") : shortDay(row.lastSyncAt, lang));
  const cell = h(doc, "td", { class: "sync-cell" }, day);
  if (row.stale) cell.append(" ", h(doc, "span", { class: "badge warn" }, t(lang, "notSyncing")));
  return cell;
}

/** One `<tr>`: the team with its public id under its name, its owner, the day it was created, three counts and its last sync. */
function teamRow(doc: Document, row: TeamRow, lang: Lang, format: (n: number) => string): HTMLElement {
  const who = h(doc, "td", { class: "who" }, h(doc, "div", { class: "team-name" }, row.name), h(doc, "div", { class: "team-id" }, row.id));
  const owner = h(doc, "td", { class: row.owner === null ? "owner muted" : "owner" }, row.owner === null ? t(lang, "noOwner") : ownerHandle(row.owner));
  const count = (n: number) => h(doc, "td", { class: "num" }, format(n));
  return h(doc, "tr", {}, who, owner, h(doc, "td", { class: "created" }, shortDay(row.createdAt, lang)), count(row.members), count(row.machines), count(row.usageRows), syncCell(doc, row, lang));
}

export function teamsTable(doc: Document, options: TeamsTableOptions): TeamsTable {
  let rows: TeamRow[] | null = null;
  let shown: ReturnType<typeof visible> | null = null;
  const view: TeamListView = { query: "", sort: { by: "created", dir: "desc" }, page: 1, size: loadPageSize() };
  /** The language the head and the pager were built in. */
  let builtIn: Lang | null = null;
  let pager: HTMLElement | null = null;

  const search = searchField(doc, { id: "team-search", label: "", placeholder: "", query: "" });
  const input = search.querySelector("input") as HTMLInputElement;
  /** A live region that is always in the document: only its text changes, so a screen reader says what an empty table says. */
  const empty = h(doc, "p", { id: "teams-empty", class: "small", role: "status" });
  const body = h(doc, "tbody");
  let head = tableHead(doc, options.lang());
  const table = h(doc, "table", { id: "teams-table", class: "teams-table", "aria-labelledby": options.labelledBy }, head, body);
  const scroll = h(doc, "div", { class: "scroll", hidden: "" }, table);
  const pagerSlot = h(doc, "div", { class: "pager-slot" });
  const element = h(doc, "div", { class: "teams-list" }, h(doc, "div", { class: "teams-tools" }, search), empty, scroll, pagerSlot);

  /** The head, the search box's words and the pager are built in the language they are read in, and again when it changes. */
  function paintLanguage(lang: Lang): void {
    if (builtIn === lang) return;
    if (builtIn !== null) {
      head = tableHead(doc, lang);
      table.querySelector("thead")?.replaceWith(head);
      pager = null;
    }
    builtIn = lang;
    search.querySelector("label")!.textContent = t(lang, "searchLabel");
    input.placeholder = t(lang, "searchPlaceholder");
  }

  function showPager(lang: Lang): void {
    if (shown === null) return;
    pager ??= renderPager(doc, shown.page, view.size, lang, { page: go, size: resize });
    updatePager(pager, shown.page, view.size, lang);
    if (shown.matching.length === 0) pagerSlot.replaceChildren();
    else if (pager.parentElement !== pagerSlot) pagerSlot.replaceChildren(pager);
  }

  /** The text that stands in for a table with no row: nothing was created, or nothing matches the search. */
  function emptyText(lang: Lang): string {
    if (rows === null || rows.length === 0) return t(lang, "empty");
    return t(lang, "noMatch", { query: view.query.trim() });
  }

  /** The rows of the page, the head's sort marks, the sentence of an empty table and the pager: all that changes with the search, the order and the page. */
  function draw(pressed?: "prev" | "next"): void {
    const lang = options.lang();
    paintLanguage(lang);
    if (rows === null) {
      body.replaceChildren();
      shown = null;
    } else {
      shown = visible(rows, view, lang);
      view.page = shown.page.page;
      const format = new Intl.NumberFormat(locale(lang)).format;
      body.replaceChildren(...shown.page.rows.map((row) => teamRow(doc, row, lang, format)));
      markSorted(table, view.sort, doc);
    }
    const hasRows = shown !== null && shown.matching.length > 0;
    search.hidden = rows === null || rows.length === 0;
    scroll.hidden = !hasRows;
    empty.textContent = rows === null || hasRows ? "" : emptyText(lang);
    if (hasRows) showPager(lang);
    else pagerSlot.replaceChildren();
    if (pressed !== undefined && pager !== null) refocusStep(pager, pressed);
  }

  /** Changes what the table shows and starts again from its first page. */
  function change(changes: Partial<TeamListView>): void {
    Object.assign(view, changes, { page: 1 });
    draw();
  }

  function go(page: number): void {
    const pressed = page > view.page ? "next" : "prev";
    view.page = page;
    draw(pressed);
  }

  function resize(size: PageSize): void {
    savePageSize(size);
    change({ size });
  }

  input.addEventListener("input", () => change({ query: input.value }));
  table.addEventListener("click", (event) => {
    const by = pressedColumn(event) as TeamSort["by"] | undefined;
    if (by !== undefined) change({ sort: nextSort(view.sort, by, FIRST_DIRECTION) });
  });
  draw();

  return {
    element,
    show(teams) {
      rows = toRows(teams, options.today());
      view.page = 1;
      draw();
    },
    paint: () => draw(),
    forget() {
      rows = null;
      view.query = "";
      input.value = "";
      draw();
    },
  };
}
