import { Window } from "happy-dom";
import type { Lang } from "../lang.js";
import { chooseSize } from "../site/pager.fixture.js";
import type { ApiTeam } from "./rows.js";
import { teamsTable, type TeamsTable } from "./teams-table.js";
import { TODAY } from "./teams.fixture.js";

/** The teams table on its own in happy-dom, with a person's hands on it (tests only). */

/** U+00A0 NO-BREAK SPACE, which this runtime's Russian number format puts between thousands. */
export const NBSP = " ";

export type Mounted = {
  win: Window;
  table: TeamsTable;
  setLang(lang: Lang): void;
  /** The element with the first match of `sel` in the table's own element, queried afresh. */
  $<E extends HTMLElement = HTMLElement>(sel: string): E;
  all<E extends HTMLElement = HTMLElement>(sel: string): E[];
  /** The team names drawn now, in order. */
  names(): string[];
  type(value: string): void;
  sortBy(column: string): void;
  step(which: "prev" | "next"): void;
  rowsPerPage(size: number): void;
};

export function mountTable(teams: ApiTeam[], lang: Lang = "en"): Mounted {
  const win = new Window();
  const doc = win.document as unknown as Document;
  let current = lang;
  const table = teamsTable(doc, { today: () => TODAY, lang: () => current, labelledBy: "teams-title" });
  doc.body.append(table.element);
  table.show(teams);
  const $ = <E extends HTMLElement = HTMLElement>(sel: string) => table.element.querySelector(sel) as E;
  const all = <E extends HTMLElement = HTMLElement>(sel: string) => [...table.element.querySelectorAll<E>(sel)];
  return {
    win,
    table,
    setLang(next) {
      current = next;
      table.paint();
    },
    $,
    all,
    names: () => all(".team-name").map((el) => el.textContent ?? ""),
    type(value) {
      const input = $<HTMLInputElement>("input[type=search]");
      input.value = value;
      input.dispatchEvent(new win.Event("input", { bubbles: true }) as unknown as Event);
    },
    sortBy: (column) => $(`button[data-sort="${column}"]`).click(),
    step: (which) => $(`button[data-step="${which}"]`).click(),
    rowsPerPage: (size) => chooseSize($<HTMLSelectElement>(".pager select"), String(size)),
  };
}
