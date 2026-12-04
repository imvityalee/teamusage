import { h } from "../dom.js";
import { locale, type Lang } from "../lang.js";
import { pluralKey } from "../site/plural-key.js";
import type { Group } from "./groups-api.js";
import { tt } from "./strings.js";

/** One group of the Groups card: its name, its headcount and the buttons "Edit" and "Delete". */

/** "12 people", or "No headcount" for a group without one. */
export const headcountText = (lang: Lang, headcount: number | null): string =>
  headcount === null ? tt(lang, "groupNoHeadcount") : tt(lang, pluralKey(lang, "groupHeadcount", headcount), { n: new Intl.NumberFormat(locale(lang)).format(headcount) });

export function groupRow(doc: Document, lang: Lang, group: Group, on: { onEdit(): void; onDelete(opener: HTMLElement): void }): HTMLElement {
  const edit = h(doc, "button", { type: "button", class: "btn quiet compact", "data-edit": String(group.id), "aria-label": tt(lang, "groupEditAria", { name: group.name }) }, tt(lang, "groupEdit"));
  const remove = h(doc, "button", { type: "button", class: "btn quiet danger compact", "data-delete": String(group.id), "aria-label": tt(lang, "groupDeleteAria", { name: group.name }) }, tt(lang, "groupDelete"));
  edit.addEventListener("click", on.onEdit);
  remove.addEventListener("click", () => on.onDelete(remove));
  const text = h(doc, "div", { class: "role-text" }, h(doc, "div", { class: "role-line" }, group.name), h(doc, "div", { class: "role-sub" }, headcountText(lang, group.headcount)));
  return h(doc, "li", { class: "role-row group-row", "data-group-id": String(group.id) }, h(doc, "div", { class: "role-who" }, text), h(doc, "div", { class: "role-side" }, edit, remove));
}
