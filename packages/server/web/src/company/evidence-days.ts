import type { EvidenceDay } from "@teamusage/shared";
import { h } from "../dom.js";
import { count, NO_VALUE, shortDate } from "../format.js";
import { locale, type Lang } from "../lang.js";
import { sessionsNoteButton } from "./sessions-note.js";
import { tc, type CompanyKey } from "./strings.js";

/** The 28 days of a person's evidence: a strip of 28 cells with a text alternative, and the same days as a table with its totals. */

type Counted = "sessions" | "fileEdits" | "linesAdded" | "linesAddedExisting" | "linesRemoved";
const COUNTED: readonly { field: Counted; label: CompanyKey }[] = [
  { field: "sessions", label: "colSessions" },
  { field: "fileEdits", label: "colFileEdits" },
  { field: "linesAdded", label: "colLinesAdded" },
  { field: "linesAddedExisting", label: "colLinesExisting" },
  { field: "linesRemoved", label: "colLinesRemoved" },
];

/** The strip: a cell for each day, the active ones marked; the cells are decoration, the label says it in words. */
export function dayStrip(doc: Document, lang: Lang, days: readonly EvidenceDay[]): HTMLElement {
  const [first, last] = [days[0], days.at(-1)];
  const label = tc(lang, "stripLabel", {
    from: shortDate(first?.date ?? "", locale(lang)), to: shortDate(last?.date ?? "", locale(lang)), n: days.filter((d) => d.active).length, total: days.length,
  });
  const cells = days.map((day) => h(doc, "span", { class: day.active ? "day-cell on" : "day-cell", "aria-hidden": "true" }));
  return h(doc, "div", { class: "day-strip", role: "img", "aria-label": label }, ...cells);
}

/** The sum of the days' counts; null while no day holds one (the work counts were never sent). */
function totalOf(days: readonly EvidenceDay[], field: Counted): number | null {
  const sent = days.map((d) => d[field]).filter((n): n is number => n !== null);
  return sent.length === 0 ? null : sent.reduce((a, b) => a + b, 0);
}

/** A count, or a dash for one that was never sent. */
const figure = (lang: Lang, n: number | null): string => (n === null ? NO_VALUE : count(lang, n));

function dayRow(doc: Document, lang: Lang, day: EvidenceDay): HTMLElement {
  const counts = COUNTED.map(({ field }) => h(doc, "td", { class: "num" }, figure(lang, day[field])));
  return h(doc, "tr", {}, h(doc, "th", { scope: "row", class: "l" }, shortDate(day.date, locale(lang))), h(doc, "td", { class: "num" }, count(lang, day.scoreTokens)), h(doc, "td", {}, tc(lang, day.active ? "yes" : "no")), ...counts);
}

export function daysTable(doc: Document, lang: Lang, days: readonly EvidenceDay[]): HTMLElement {
  const headOf = (key: CompanyKey): HTMLElement => {
    const th = h(doc, "th", { scope: "col" }, tc(lang, key));
    if (key === "colSessions") th.append(sessionsNoteButton(doc, lang));
    return th;
  };
  const heads = [h(doc, "th", { scope: "col", class: "l" }, tc(lang, "colDate")), headOf("colTokens"), headOf("colActive"), ...COUNTED.map(({ label }) => headOf(label))];
  const totals = h(
    doc,
    "tr",
    { class: "sum-row" },
    h(doc, "th", { scope: "row", class: "l" }, tc(lang, "totalRow")),
    h(doc, "td", { class: "num" }, count(lang, days.reduce((sum, d) => sum + d.scoreTokens, 0))),
    h(doc, "td", { class: "num" }, String(days.filter((d) => d.active).length)),
    ...COUNTED.map(({ field }) => h(doc, "td", { class: "num" }, figure(lang, totalOf(days, field)))),
  );
  return h(doc, "table", { class: "data-table evidence-days", "aria-label": tc(lang, "daysTitle") }, h(doc, "thead", {}, h(doc, "tr", {}, ...heads)), h(doc, "tbody", {}, ...days.map((d) => dayRow(doc, lang, d))), h(doc, "tfoot", {}, totals));
}
