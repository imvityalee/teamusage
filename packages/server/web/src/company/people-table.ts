import type { CompanyView, PersonRow } from "@teamusage/shared";
import { h } from "../dom.js";
import { count, longDate, NO_VALUE } from "../format.js";
import { locale, type Lang } from "../lang.js";
import { markSorted, plainHead, pressedColumn, sortHead } from "../site/sort-head.js";
import { clientOf, dayOfTime, groupNames, groupOf, plansText } from "./people-data.js";
import { nextPeopleSort, sortPeople, type PeopleBy, type PeopleSort } from "./people-sort.js";
import { sessionsNoteButton } from "./sessions-note.js";
import { stageLabel } from "./stages.js";
import { tc, type CompanyKey } from "./strings.js";
import { scrollRegion } from "./scroll-region.js";

/**
 * People (name viewers): one row for each person the answer names, by name at first; a column head sorts by it. There is
 * no rank column and nothing is numbered. A row opens that person's evidence. Lines changed are never part of it.
 */

export type PeopleState = { sort: PeopleSort };
export type PeopleHandlers = { open(person: PersonRow, opener: HTMLElement): void };


const COLUMNS: readonly { by: PeopleBy; label: CompanyKey; left: boolean }[] = [
  { by: "name", label: "colName", left: true },
  { by: "group", label: "colGroup", left: true },
  { by: "score", label: "colStageScore", left: true },
  { by: "activeDays", label: "colActiveDays", left: false },
  { by: "engagedDays", label: "colEngagedDays", left: false },
  { by: "fileEdits", label: "colFileEdits", left: false },
  { by: "sessions", label: "colSessions", left: false },
  { by: "lastActive", label: "colLastActive", left: false },
];

function head(doc: Document, lang: Lang): HTMLElement {
  const heads = COLUMNS.map(({ by, label, left }) => {
    const th = sortHead(doc, by, tc(lang, label), left);
    if (by === "sessions") th.append(sessionsNoteButton(doc, lang));
    return th;
  });
  return h(doc, "thead", {}, h(doc, "tr", {}, ...heads, plainHead(doc, tc(lang, "colData"))));
}

/** A count, or a dash for one that was never sent. */
const figure = (lang: Lang, n: number | null): string => (n === null ? NO_VALUE : count(lang, n));

function nameCell(doc: Document, lang: Lang, person: PersonRow): HTMLElement {
  const cell = h(doc, "th", { scope: "row", class: "l" }, h(doc, "button", { type: "button", class: "person-name", dir: "auto", "aria-haspopup": "dialog" }, person.name));
  if (person.isNew) cell.append(h(doc, "span", { class: "badge new-mark" }, tc(lang, "newMark")));
  return cell;
}

function stageCell(doc: Document, lang: Lang, person: PersonRow): HTMLElement {
  const cell = h(doc, "td", { class: "l" }, h(doc, "span", { class: "stage-score" }, tc(lang, "stageScore", { stage: stageLabel(lang, person.stage), score: person.score })));
  if (person.plans.length > 0) {
    const plans = plansText(lang, person);
    cell.append(h(doc, "span", { class: "plan-names", title: plans }, plans));
  }
  return cell;
}

/** The completeness mark: the last sync, whether work counts come, and the plugin's version when the sync named one. */
function dataCell(doc: Document, lang: Lang, view: CompanyView, person: PersonRow): HTMLElement {
  const { lastSyncAt, sentWorkCounts } = person.completeness;
  const synced = lastSyncAt === null ? tc(lang, "neverSynced") : tc(lang, "syncedOn", { date: longDate(dayOfTime(lastSyncAt), locale(lang)) });
  const lines = [synced, tc(lang, sentWorkCounts ? "workSent" : "workNotSent")];
  const version = clientOf(view.clients, person.memberId)?.version ?? null;
  if (version !== null) lines.push(tc(lang, "pluginVersion", { version }));
  return h(doc, "td", { class: "l data-cell" }, ...lines.map((line) => h(doc, "span", {}, line)));
}

function row(doc: Document, lang: Lang, view: CompanyView, names: ReadonlyMap<number, string>, person: PersonRow): HTMLElement {
  const num = (n: number | null): HTMLElement => h(doc, "td", { class: "num" }, figure(lang, n));
  const lastActive = person.lastActiveDay === null ? NO_VALUE : longDate(person.lastActiveDay, locale(lang));
  return h(
    doc,
    "tr",
    { "data-member": String(person.memberId) },
    nameCell(doc, lang, person),
    h(doc, "td", { class: "l" }, groupOf(person, names) ?? tc(lang, "noGroup")),
    stageCell(doc, lang, person),
    num(person.activeDays),
    num(person.engagedDays),
    num(person.fileEdits),
    num(person.sessions),
    h(doc, "td", { class: "num" }, lastActive),
    dataCell(doc, lang, view, person),
  );
}

/** The section of the people the answer holds; null when it holds none. `state` keeps the sort across redraws. */
export function peopleSection(doc: Document, lang: Lang, view: CompanyView, handlers: PeopleHandlers, state: PeopleState): HTMLElement | null {
  const { people } = view;
  if (people === undefined || people.length === 0) return null;
  const names = groupNames(view);
  const body = h(doc, "tbody");
  const table = h(doc, "table", { class: "data-table people-table", "aria-label": tc(lang, "peopleTitle") }, head(doc, lang), body);

  const draw = (): void => {
    body.replaceChildren(...sortPeople(people, state.sort, lang, (p) => groupOf(p, names)).map((p) => row(doc, lang, view, names, p)));
    markSorted(table, state.sort, doc);
  };
  table.addEventListener("click", (event) => {
    const by = pressedColumn(event) as PeopleBy | undefined;
    if (by !== undefined) {
      state.sort = nextPeopleSort(state.sort, by);
      return draw();
    }
    const tr = (event.target as Element).closest<HTMLElement>("tbody tr[data-member]");
    const person = people.find((p) => String(p.memberId) === tr?.dataset.member);
    const opener = tr?.querySelector<HTMLElement>(".person-name");
    if (person !== undefined && opener) handlers.open(person, opener);
  });
  draw();
  return h(doc, "section", { class: "block people" }, h(doc, "h2", {}, tc(lang, "peopleTitle")), h(doc, "p", { class: "block-note" }, tc(lang, "peopleNote")), scrollRegion(doc, tc(lang, "peopleTitle"), table));
}
